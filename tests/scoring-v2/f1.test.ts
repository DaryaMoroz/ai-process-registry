import { assessmentSnapshotHash, bindAssessmentV2, requalifyAssessmentInputV1 } from "../../src/server/scoring-v2/binder";
import { describe, expect, it } from "vitest";
import { F1_DESCRIPTORS, groupCoverageValue, type F1Group } from "../../src/server/scoring-v2/f1-inputs";
import { fixture, config, context, type Options } from "./f1-fixtures";
import { anyRef, captureInputData, sameRef } from "../../src/server/scoring-v2/input-data";
const ref = <K extends string>(record_type: K, id: string, version = "1") => ({ record_type, id, version });
function run(options: Options = {}) { return fixture(options).bind().evaluateF1Inputs("INTERVIEW_SCORE"); }
const output = (result: ReturnType<typeof run>, rule: string) => result.producers.find(item => item.ruleId === rule)?.value;

describe("C1 F1 through bindAssessmentV2", () => {
  it("binds all three descriptors and computes the declared components", () => {
    const f = fixture();
    const bound = f.bind();
    for (const descriptor of Object.values(F1_DESCRIPTORS)) expect(bound.evaluateFactInput(descriptor, "INTERVIEW_SCORE").value).not.toBeNull();
    const result = bound.evaluateF1Inputs("INTERVIEW_SCORE");
    expect(output(result, "F1_REQUIREMENT_GROUP_COVERAGE_v2.0")).toEqual({ kind: "rational", numerator: "100", denominator: "1" });
    expect(output(result, "DERIVE_F1_READINESS_v2.0")).toEqual({ score: 5, level: "READY" });
    expect(result.consumer_bindings).toMatchObject({ access_score: 5, readiness_score: 5, critical_predicate: "FALSE",
      critical_analysis_complete: true, critical_analysis_unknown_can_change_result: false,
      mandatory_component_unknowns: [false, false, false, false] });
    expect(Object.isFrozen(result.trace)).toBe(true);
    expect(result.dependency_closure.some(pointer => pointer.record_type === "ActorRoleBinding")).toBe(true);
  });

  it.each([0, 20, 40, 70, 90, 100])("preserves exact coverage %i percent", percent => {
    expect(output(run({ percent }), "F1_REQUIREMENT_GROUP_COVERAGE_v2.0")).toEqual({ kind: "rational", numerator: String(percent), denominator: "1" });
  });
  it("uses the minimum of separate groups, preserving joint resources", () => {
    const result = run({ groupCount: 2, percent: 90, secondPercent: 30, joint: true });
    expect(output(result, "F1_SOURCING_PLAN_v2.0")).toHaveLength(2);
    expect(output(result, "F1_REQUIREMENT_GROUP_COVERAGE_v2.0")).toMatchObject({ numerator: "30" });
  });
  it.each([{ unknownUnit: true }, { zeroDenominator: true }, { emptyGroups: true }, { complete: false }])(
    "keeps incomplete or inconsistent coverage null %j", options => {
      expect(output(run(options), "F1_REQUIREMENT_GROUP_COVERAGE_v2.0")).toBeNull();
    });
  it.each([{ allExcluded: true }, { missingDimension: true }, { unknownApplicability: true }, { freshness: "UNKNOWN" }])(
    "does not synthesize readiness for %j", options => {
      expect(output(run(options), "DERIVE_F1_READINESS_v2.0")).toBeNull();
    });
  it("qualifies preparation separately from freshness fitness", () => {
    expect(output(run({ readiness: "MINOR_PREPARATION", freshness: "NOT_FIT" }), "DERIVE_F1_READINESS_v2.0"))
      .toEqual({ score: 4, level: "MINOR_PREPARATION" });
  });
});

describe("approved C1-05 decision table as consumer bindings", () => {
  it("preserves known component minimum 1 with an incomplete critical review", () => {
    const result = run({ critical: true, access: "CONFIRMED_UNAVAILABLE", reviewComplete: false });
    expect(result.consumer_bindings).toMatchObject({ access_score: 1,
      mandatory_component_unknowns: [false, false, false, true], critical_analysis_complete: null,
      critical_analysis_unknown_can_change_result: true, required_review_pending: true });
    expect(result.reasons).toContain("INCOMPLETE_CRITICAL_REVIEW");
  });
  it("preserves mandatory Unknown alongside an independently proven critical predicate", () => {
    const result = run({ critical: true, unknownUnit: true });
    expect(result.consumer_bindings).toMatchObject({ critical_predicate: "TRUE", mandatory_component_unknowns: [true, false, false, false] });
    expect(result.reasons).toContain("MANDATORY_COMPONENT_UNKNOWN");
  });
  it("derives a critical deficit only from the full qualified review", () => {
    expect(run({ critical: true }).consumer_bindings).toMatchObject({
      critical_predicate: "TRUE", critical_analysis_complete: true, critical_analysis_unknown_can_change_result: false,
    });
  });
  it("uses a proven viable substitute to refute the no-substitute predicate", () => {
    expect(run({ critical: true, viable: "TRUE" }).consumer_bindings).toMatchObject({
      critical_predicate: "FALSE", critical_analysis_complete: true, critical_analysis_unknown_can_change_result: false,
    });
  });
  it("does not waive review when relevance is UNKNOWN", () => {
    const result = run({ critical: true, relevance: "UNKNOWN" });
    expect(result.consumer_bindings).toMatchObject({ "context.critical_analysis_can_affect_result": null,
      critical_analysis_complete: null, critical_analysis_unknown_can_change_result: null, required_review_pending: true });
  });
  it.each(["UNKNOWN", "F4"] as const)("preserves %s ownership without inventing an F1 override", owner => {
    const result = run({ critical: true, owner });
    expect(result.consumer_bindings.critical_predicate).toBe(owner === "F4" ? "FALSE" : "UNKNOWN");
  });
});

describe("F1 qualification, closure and isolation", () => {
  it("rejects bare Confirmed and missing captured evidence", () => {
    const f = fixture();
    f.records.splice(f.records.findIndex(item => (item.ref as { record_type: string }).record_type === "AuthoritativeSource"), 2);
    const result = f.bind().evaluateF1Inputs("INTERVIEW_SCORE");
    expect(output(result, "F1_SOURCING_PLAN_v2.0")).toBeNull();
  });
  it("rejects an invalidated qualifier binding", () => {
    const f = fixture();
    const binding = f.records.find(item => (item.ref as { record_type: string; id: string }).record_type === "ActorRoleBinding"
      && (item.ref as { id: string }).id === "data_owner")!;
    binding.binding_status = "INVALIDATED";
    expect(output(f.bind().evaluateF1Inputs("INTERVIEW_SCORE"), "DERIVE_F1_READINESS_v2.0")).toBeNull();
  });
  it("keeps PRE evidence restrictions through the normal entry point", () => {
    const result = fixture().bind().evaluateF1Inputs("PRE_SCORE");
    expect(output(result, "F1_SOURCING_PLAN_v2.0")).toBeNull();
    expect(result.reasons).toContain("INELIGIBLE_EVIDENCE");
  });
  it("verifies producer identity, exact output and all dependency refs", () => {
    const result = run();
    const candidate = { rule_id: "F1_REQUIREMENT_GROUP_COVERAGE_v2.0", rule_version: "2.0",
      context_ref: context.ref, config_sha256: config.packageIdentity.configSha256,
      value: output(result, "F1_REQUIREMENT_GROUP_COVERAGE_v2.0"), dependency_closure: result.dependency_closure,
      input_snapshot_ref: result.input_snapshot_ref, input_snapshot_sha256: result.input_snapshot_sha256 };
    expect(result.verifyDerived(candidate)).toBe(true);
    expect(result.verifyDerived({ ...candidate, value: { kind: "rational", numerator: "99", denominator: "1" } })).toBe(false);
    expect(result.verifyDerived({ ...candidate, dependency_closure: [] })).toBe(false);
    expect(result.verifyDerived({ ...candidate, context_ref: ref("AssessmentContext", "other") })).toBe(false);
    expect(result.verifyDerived({ ...candidate, rule_id: "DERIVE_F2_TOPOLOGY_v2.0" })).toBe(false);
  });
  it("preserves immutable input and independent authority-record permutation", () => {
    const f = fixture(), bound = f.bind();
    const first = bound.evaluateF1Inputs("INTERVIEW_SCORE");
    f.records.reverse();
    expect(JSON.stringify(f.bind().evaluateF1Inputs("INTERVIEW_SCORE"))).toBe(JSON.stringify(first));
    f.facts.length = 0;
    expect(JSON.stringify(bound.evaluateF1Inputs("INTERVIEW_SCORE"))).toBe(JSON.stringify(first));
  });
});

function replaceInput(f: ReturnType<typeof fixture>, descriptor: string, value: unknown) {
  const index = f.facts.findIndex(item => item.descriptor_ref === descriptor);
  f.facts[index] = f.wrap(value, descriptor);
}

describe("F1 structural and evidence negative paths", () => {
  it.each(Object.values(F1_DESCRIPTORS))("rejects a malformed %s through the binder", descriptor => {
    const f = fixture();
    const original = f.facts.find(item => item.descriptor_ref === descriptor)!.value as object;
    replaceInput(f, descriptor, { ...original, arbitrary_score: 5 });
    expect(f.bind().evaluateFactInput(descriptor, "INTERVIEW_SCORE").value).toBeNull();
  });
  it.each(Object.values(F1_DESCRIPTORS))("requires qualified proof for %s", descriptor => {
    const f = fixture();
    const original = f.facts.find(item => item.descriptor_ref === descriptor)!.value as object;
    replaceInput(f, descriptor, { ...original, proof: null });
    const result = f.bind().evaluateF1Inputs("INTERVIEW_SCORE");
    expect(result.reasons).toContain("UNCONFIRMED_INPUT");
    if (descriptor === F1_DESCRIPTORS.critical) expect(result.consumer_bindings.critical_analysis_complete).toBeNull();
    else expect(output(result, "F1_SOURCING_PLAN_v2.0")).toBeNull();
  });
  it("retains an incomplete critical review and affecting conflict at known component minimum 1", () => {
    const f = fixture({ critical: true, access: "CONFIRMED_UNAVAILABLE", reviewComplete: false });
    const alternateRelevance = f.sign("F1RelevanceQualification", "relevance-v2",
      { ...f.analysis.value.relevance.value, can_affect_result: "UNKNOWN" }, "business_requirement_scope_criticality");
    const alternate = f.sign("F1CriticalAnalysis", "critical-v2",
      { ...f.analysis.value, relevance: alternateRelevance }, "business_requirement_scope_criticality");
    f.facts.push(f.wrap(alternate, F1_DESCRIPTORS.critical));
    // Different Fact identities are required for two independently captured candidates.
    f.facts[f.facts.length - 1].ref = ref("Fact", "critical-v2");
    const result = f.bind().evaluateF1Inputs("INTERVIEW_SCORE");
    expect(result.reasons).toContain("UNRESOLVED_SCORING_CONFLICT");
    expect(result.consumer_bindings).toMatchObject({ access_score: 1, critical_analysis_complete: null, required_review_pending: true });
  });
  it("does not prove the critical predicate without an eligible REQUIRED gate", () => {
    const f = fixture({ critical: true });
    f.facts.splice(f.facts.findIndex(item => item.descriptor_ref.endsWith("/data_requirement_status")), 1);
    const result = f.bind().evaluateF1Inputs("INTERVIEW_SCORE");
    expect(result.consumer_bindings).toMatchObject({ gate_required: "UNKNOWN", critical_predicate: "UNKNOWN" });
    expect(result.reasons).toContain("REQUIREMENT_GATE_UNKNOWN");
  });
  it("uses evidence of a non-required gate as a refuting term without manufacturing absence scoring", () => {
    const f = fixture({ critical: true });
    replaceInput(f, "#/criteria/F1/inputs/data_requirement_status", "CONFIRMED_NOT_REQUIRED");
    expect(f.bind().evaluateF1Inputs("INTERVIEW_SCORE").consumer_bindings).toMatchObject({ gate_required: "FALSE", critical_predicate: "FALSE" });
  });
  it("preserves the exact count denominator and rejects inconsistent counts", () => {
    const f = fixture();
    const value = { ...f.groups[0].value, covered_required_units: 99 };
    const changed = f.sign("DataRequirementGroup", "g0", value, "business_requirement_scope_criticality");
    replaceInput(f, F1_DESCRIPTORS.groups, f.sign("F1RequirementGroups", "groups",
      { ...f.groupCollection.value, items: [changed] }, "business_requirement_scope_criticality"));
    expect(output(f.bind().evaluateF1Inputs("INTERVIEW_SCORE"), "F1_REQUIREMENT_GROUP_COVERAGE_v2.0")).toBeNull();
  });
  it("rejects a plan whose selected group reference cannot resolve", () => {
    const f = fixture();
    const changed = f.sign("SourcingPlan", "plan0", { ...f.plans[0].value,
      resulting_required_group_refs: [ref("DataRequirementGroup", "missing")] }, "business_requirement_scope_criticality");
    replaceInput(f, F1_DESCRIPTORS.plans, f.sign("F1SourcingPlans", "plans",
      { ...f.planCollection.value, items: [changed] }, "business_requirement_scope_criticality"));
    expect(output(f.bind().evaluateF1Inputs("INTERVIEW_SCORE"), "F1_SOURCING_PLAN_v2.0")).toBeNull();
  });
  it("keeps an unselected alternative out of components while preserving trace", () => {
    const f = fixture();
    const alternative = f.sign("SourcingPlan", "alternative", { ...f.plans[0].value, selected: false }, "business_requirement_scope_criticality");
    replaceInput(f, F1_DESCRIPTORS.plans, f.sign("F1SourcingPlans", "plans",
      { ...f.planCollection.value, items: [...f.plans, { ...alternative, proof: null }] }, "business_requirement_scope_criticality"));
    const result = f.bind().evaluateF1Inputs("INTERVIEW_SCORE");
    expect(output(result, "DERIVE_F1_READINESS_v2.0")).toMatchObject({ score: 5 });
    expect(result.trace.plans).toContainEqual({ ref: alternative.ref, included: false, reason: "UNSELECTED_ALTERNATIVE" });
  });
  it("does not invoke a getter supplied as Derived provenance", () => {
    const result = run();
    let invoked = false;
    expect(result.verifyDerived({ get rule_id() { invoked = true; return "F1_REQUIREMENT_GROUP_COVERAGE_v2.0"; } })).toBe(false);
    expect(invoked).toBe(false);
  });
  it("includes originating facts, policy, authority and qualification in the replay closure", () => {
    const result = run();
    for (const kind of ["Fact", "ConfirmationRecord", "ConfirmationPolicy", "AuthoritativeSource",
      "ExactAttestation", "ActorRoleBinding", "CapabilityGrant", "AuthorityGrant", "EvidenceQualification", "Evidence",
      "DataRequirementGroup", "F1RelevanceQualification", "AssessmentContext", "AssessmentScope", "Hypothesis"]) {
      expect(result.dependency_closure.some(pointer => pointer.record_type === kind), kind).toBe(true);
    }
  });
});

describe("F1 exact mappings and qualified context", () => {
  it.each([
    ["ROUTINELY_AVAILABLE", 5], ["AVAILABLE_WITH_STANDARD_RETRIEVAL", 4], ["MATERIALLY_CONSTRAINED_ACCESS", 3],
    ["EXCEPTIONAL_OR_LIMITED_ACCESS", 2], ["CONFIRMED_UNAVAILABLE", 1], ["UNKNOWN", null],
  ] as const)("maps access %s to %s from pinned YAML", (access, expected) => {
    expect(output(run({ access }), "F1_GROUP_ACCESS_MIN_v2.0")).toBe(expected);
  });
  it.each([
    ["AS_IS_FIT", 5, "READY"], ["MINOR_PREPARATION", 4, "MINOR_PREPARATION"],
    ["MODERATE_PREPARATION", 3, "MODERATE_PREPARATION"], ["MAJOR_PREPARATION", 2, "MAJOR_PREPARATION"],
    ["NOT_REMEDIABLE", 1, "UNUSABLE"], ["UNKNOWN", null, null],
  ] as const)("maps readiness %s with all dimensions present", (readiness, score, level) => {
    expect(output(run({ readiness }), "DERIVE_F1_READINESS_v2.0")).toEqual(score === null ? null : { score, level });
  });
  it("uses exact rational coverage before mapping and preserves ties", () => {
    const f = fixture();
    const value = { ...f.groups[0].value, total_required_units: 3, covered_required_units: 1,
      units: f.groups[0].value.units.slice(0, 3).map((item, index) => ({ ...item, status: index === 0 ? "PRESENT" : "CONFIRMED_ABSENT" })),
    };
    value.coverage_proof = f.sign("CoverageQualification", "coverage-v2", groupCoverageValue({
      ...f.groups[0], value,
    } as unknown as F1Group)).proof;
    const changed = f.sign("DataRequirementGroup", "g0", value, "business_requirement_scope_criticality");
    replaceInput(f, F1_DESCRIPTORS.groups, f.sign("F1RequirementGroups", "groups",
      { ...f.groupCollection.value, items: [changed] }, "business_requirement_scope_criticality"));
    const result = f.bind().evaluateF1Inputs("INTERVIEW_SCORE");
    expect(output(result, "F1_REQUIREMENT_GROUP_COVERAGE_v2.0")).toEqual({ kind: "rational", numerator: "100", denominator: "3" });
    expect(output(result, "F1_COVERAGE_v2.0")).toBe(2);
    expect(result.trace.readiness_minimum.ties).toEqual([0]);
  });
  it("keeps all group-minimum ties", () => {
    const result = run({ groupCount: 2, percent: 30, secondPercent: 30 });
    expect(result.trace.coverage_minimum?.ties).toEqual([0, 1]);
    expect(result.trace.access_minimum.ties).toEqual([0, 1]);
    expect(result.trace.readiness_minimum.ties).toEqual([0, 1]);
  });
  it("does not admit a group qualified for another assessment scope", () => {
    const f = fixture();
    const group = f.sign("DataRequirementGroup", "g0", { ...f.groups[0].value, scope: ref("AssessmentScope", "foreign") },
      "business_requirement_scope_criticality");
    replaceInput(f, F1_DESCRIPTORS.groups, f.sign("F1RequirementGroups", "groups",
      { ...f.groupCollection.value, items: [group] }, "business_requirement_scope_criticality"));
    expect(output(f.bind().evaluateF1Inputs("INTERVIEW_SCORE"), "F1_REQUIREMENT_GROUP_COVERAGE_v2.0")).toBeNull();
  });
  it("supports HUMAN_CONFIRMATION content with its own applicable capabilities and bindings", () => {
    const f = fixture();
    for (const record of f.records) {
      if ((record.ref as { record_type: string }).record_type !== "ConfirmationRecord") continue;
      const policy = record.policy_ref as { id: string };
      const role = policy.id === "business_requirement_scope_criticality" ? "process_owner"
        : policy.id === "legal_regulatory_mandatory" ? "legal_expert" : "data_owner";
      delete record.source_ref;
      delete record.attestation_ref;
      record.basis = "HUMAN_CONFIRMATION";
      record.approvals = [{ actor_id: "actor-" + role, role_binding_ref: ref("ActorRoleBinding", role),
        capability_ref: ref("CapabilityGrant", role), timestamp: "2026-11-26T12:00:00+03:00",
        evidence_refs: [ref("Evidence", "source")] }];
    }
    expect(output(f.bind().evaluateF1Inputs("INTERVIEW_SCORE"), "DERIVE_F1_READINESS_v2.0")).toMatchObject({ score: 5 });
  });
  it("requires competence for the data qualification independently of content confirmation", () => {
    const f = fixture();
    const q = f.records.find(record => JSON.stringify(record.ref) === JSON.stringify(f.groups[0].value.access.proof.qualification_ref))!;
    q.qualifiers = [];
    expect(output(f.bind().evaluateF1Inputs("INTERVIEW_SCORE"), "F1_GROUP_ACCESS_MIN_v2.0")).toBeNull();
  });
  it("binds Derived to the captured snapshot in addition to numeric output and ref versions", () => {
    const result = run();
    const candidate = { rule_id: "DERIVE_F1_READINESS_v2.0", rule_version: "2.0",
      context_ref: context.ref, config_sha256: config.packageIdentity.configSha256,
      value: output(result, "DERIVE_F1_READINESS_v2.0"), dependency_closure: result.dependency_closure,
      input_snapshot_ref: result.input_snapshot_ref, input_snapshot_sha256: result.input_snapshot_sha256 };
    expect(result.verifyDerived(candidate)).toBe(true);
    expect(result.verifyDerived({ ...candidate, input_snapshot_sha256: "0".repeat(64) })).toBe(false);
    expect(result.verifyDerived({ ...candidate, input_snapshot_ref: ref("InputSnapshot", "other") })).toBe(false);
  });
});

it("keeps a proven substitute local to its own need while another mandatory need is unresolved", () => {
  const f = fixture({ critical: true, groupCount: 2, viable: "TRUE" });
  const changed = f.sign("F1CriticalNeed", "g1-need", {
    ...f.analysis.value.needs[1].value, viable_substitute: "UNKNOWN",
  }, "data_existence_coverage_availability_quality");
  replaceInput(f, F1_DESCRIPTORS.critical, f.sign("F1CriticalAnalysis", "critical", {
    ...f.analysis.value, needs: [f.analysis.value.needs[0], changed],
  }, "business_requirement_scope_criticality"));
  const result = f.bind().evaluateF1Inputs("INTERVIEW_SCORE");
  expect(result.consumer_bindings).toMatchObject({ critical_predicate: "UNKNOWN",
    critical_analysis_complete: null, critical_analysis_unknown_can_change_result: true, required_review_pending: true });
});
it("rejects a duplicate immutable F1 identity with different content at capture", () => {
  const f = fixture();
  const other = { ...f.groups[0], value: { ...f.groups[0].value, purpose: "different" } };
  replaceInput(f, F1_DESCRIPTORS.groups, f.sign("F1RequirementGroups", "groups", {
    ...f.groupCollection.value, items: [f.groups[0], other],
  }, "business_requirement_scope_criticality"));
  expect(bindAssessmentV2(f.request(), config)).toMatchObject({ ok: false, code: "INPUT_ENVELOPE_INVALID" });
});
function legacyCapture(request: ReturnType<ReturnType<typeof fixture>["request"]>) {
  const versions = { ...request.expected_versions, input_contract_version: "registry.scoring-v2.input.v1" };
  const input_snapshot = { ...request.input_snapshot, versions };
  return { ...request, expected_versions: versions, input_snapshot, input_snapshot_sha256: assessmentSnapshotHash(input_snapshot) };
}

it("checks nested record versions across requalification, even beneath new parents", () => {
  const f = fixture();
  const source = legacyCapture(structuredClone(f.request()));
  function target(accessVersion: string) {
    const group = f.groups[0];
    const changedAccess = f.sign("F1ResourceAccess", group.value.access.ref.id, {
      ...group.value.access.value, level: "EXCEPTIONAL_OR_LIMITED_ACCESS",
    }, "data_existence_coverage_availability_quality");
    const access = { ...changedAccess, ref: { ...changedAccess.ref, version: accessVersion } };
    const changedGroup = f.sign("DataRequirementGroup", group.ref.id, { ...group.value, access }, "business_requirement_scope_criticality");
    const collection = f.sign("F1RequirementGroups", f.groupCollection.ref.id, {
      ...f.groupCollection.value, items: [{ ...changedGroup, ref: { ...changedGroup.ref, version: "2" } }],
    }, "business_requirement_scope_criticality");
    replaceInput(f, F1_DESCRIPTORS.groups, { ...collection, ref: { ...collection.ref, version: "2" } });
    const entry = f.facts.find(item => item.descriptor_ref === F1_DESCRIPTORS.groups)!;
    entry.ref = { ...entry.ref, version: "2" };
    const request = f.request();
    const input_snapshot = { ...request.input_snapshot, ref: ref("InputSnapshot", "input", "2") };
    return { ...request, request_id: "requalified", input_snapshot, input_snapshot_ref: input_snapshot.ref,
      input_snapshot_sha256: assessmentSnapshotHash(input_snapshot), proposed_snapshot_identity: ref("AxisSnapshot", "result", "2") };
  }
  expect(requalifyAssessmentInputV1(source, target("1"), config))
    .toEqual({ ok: false, code: "REQUALIFICATION_IDENTITY_MISMATCH" });
  const fresh = target("2");
  const qualified = requalifyAssessmentInputV1(source, fresh, config);
  if (!qualified.ok) throw new Error(qualified.code);
  expect(qualified.source.input_snapshot_sha256).toBe(source.input_snapshot_sha256);
  expect(qualified.bound.evaluateFactInput(F1_DESCRIPTORS.groups, "INTERVIEW_SCORE").value).not.toBeNull();

  const oldGroups = source.input_snapshot.facts.find(item => item.descriptor_ref === F1_DESCRIPTORS.groups)!;
  oldGroups.value = { ...f.groupCollection, value: { ...f.groupCollection.value,
    items: [f.groups[0], { ...f.groups[0], value: { ...f.groups[0].value, purpose: "rewritten" } }] } };
  expect(requalifyAssessmentInputV1(legacyCapture(source), fresh, config))
    .toEqual({ ok: false, code: "INPUT_ENVELOPE_INVALID" });
});

it("preserves F1 set permutation identity while retaining the raw immutable snapshot", () => {
  const f = fixture({ groupCount: 2, joint: true });
  const first = f.bind().evaluateF1Inputs("INTERVIEW_SCORE");
  const raw = f.request();
  function reverseCollections(value: unknown) {
    if (Array.isArray(value)) { value.reverse(); value.forEach(reverseCollections); return; }
    if (value && typeof value === "object") Object.values(value).forEach(reverseCollections);
  }
  // Fixtures deliberately share some references. Reverse each independently captured JSON tree once.
  const changed = JSON.parse(JSON.stringify(raw));
  for (const fact of changed.input_snapshot.facts) {
    if (fact.descriptor_ref !== "#/criteria/F1/inputs/data_requirement_status") reverseCollections(fact.value);
  }
  changed.input_snapshot_sha256 = assessmentSnapshotHash(changed.input_snapshot);
  const bound = bindAssessmentV2(changed, config);
  if (!bound.ok) throw new Error(bound.code);
  expect(JSON.stringify(bound.bound.evaluateF1Inputs("INTERVIEW_SCORE"))).toBe(JSON.stringify(first));
});

it("does not require substitute evidence after positively qualified objective availability", () => {
  const f = fixture({ critical: true, unavailable: "FALSE", reviewComplete: false, viable: "UNKNOWN" });
  const available = f.sign("F1CriticalNeed", "g0-need", { ...f.analysis.value.needs[0].value,
    cause_ref: null, substitute_remediation_review_ref: null }, "data_existence_coverage_availability_quality");
  replaceInput(f, F1_DESCRIPTORS.critical, f.sign("F1CriticalAnalysis", "critical", {
    ...f.analysis.value, completeness: "COMPLETE", needs: [available],
  }, "business_requirement_scope_criticality"));
  const result = f.bind().evaluateF1Inputs("INTERVIEW_SCORE");
  expect(result.consumer_bindings).toMatchObject({ critical_predicate: "FALSE",
    critical_analysis_complete: true, critical_analysis_unknown_can_change_result: false, required_review_pending: false });
});
it("connects every F1 consumer contract to a validated B2 source pointer", () => {
  const result = run();
  expect(result.consumer_manifest).toHaveLength(13);
  expect(result.consumer_manifest.every(binding => binding.source_pointer.startsWith("/criteria/F1/"))).toBe(true);
  expect(result.consumer_manifest.find(binding => binding.selector === "required_data_coverage_percent"))
    .toMatchObject({ producer_ref: "/criteria/F1/rules/F1_REQUIREMENT_GROUP_COVERAGE_v2.0" });
  expect(result.relevance_condition_binding.source_pointer).toContain("/critical_analysis/required_when/");
  expect(result.trace.critical_analysis_projection_truth).toEqual({ relevance: "FALSE", unknown_changes: "FALSE", complete: "TRUE" });
});
it("preserves UNKNOWN truth and prevents the original root mandatory row from being bypassed", () => {
  const result = run({ critical: true, relevance: "UNKNOWN", access: "CONFIRMED_UNAVAILABLE" });
  expect(output(result, "F1_COMPONENT_MIN_v2.0")).toBe(1);
  expect(result.trace.critical_analysis_projection_truth.relevance).toBe("UNKNOWN");
  expect(result.consumer_bindings.mandatory_component_unknowns).toEqual([false, false, false, true]);
  expect(result.trace.mandatory_input_names.at(-1)).toBe("critical_analysis_relevance_or_required_review");
});
it("validates OTHER_DEFINED basis explicitly and retains its count semantics", () => {
  for (const supplied of [null, { unit: "field", population: "cases", counting_rule: "one field per required unit" }]) {
    const f = fixture();
    const value = { ...f.groups[0].value, coverage_basis: "OTHER_DEFINED", other_defined: supplied };
    value.coverage_proof = f.sign("CoverageQualification", "other-defined", groupCoverageValue({
      ...f.groups[0], value,
    } as unknown as F1Group)).proof;
    replaceInput(f, F1_DESCRIPTORS.groups, f.sign("F1RequirementGroups", "groups",
      { ...f.groupCollection.value, items: [f.sign("DataRequirementGroup", "g0", value, "business_requirement_scope_criticality")] },
      "business_requirement_scope_criticality"));
    const result = f.bind().evaluateF1Inputs("INTERVIEW_SCORE");
    expect(output(result, "F1_REQUIREMENT_GROUP_COVERAGE_v2.0")).toEqual(
      supplied === null ? null : { kind: "rational", numerator: "100", denominator: "1" });
  }
});
it("rejects a scope that includes and excludes the same case", () => {
  const f = fixture();
  const request = f.request();
  const invalid = { ...request.input_snapshot, context: { ...request.input_snapshot.context, excluded_cases: ["case"] } };
  expect(bindAssessmentV2({ ...request, input_snapshot: invalid, input_snapshot_sha256: assessmentSnapshotHash(invalid) }, config))
    .toMatchObject({ ok: false, code: "INPUT_ENVELOPE_INVALID" });
});

it("uses an allowed qualified exclusion directly without requiring APPLIES", () => {
  const result = run({ excludeDimension: "STRUCTURE" });
  expect(output(result, "DERIVE_F1_READINESS_v2.0")).toMatchObject({ score: 5, level: "READY" });
  expect(result.reasons).not.toContain("INELIGIBLE_EVIDENCE");
  expect(result.trace.groups[0]).toMatchObject({
    dimensions: expect.arrayContaining([expect.objectContaining({ dimension: "STRUCTURE", excluded: true, score: null })]),
  });
});

it("uses one owner decision across criteria for competing versions of the same atomic cause", () => {
  const f = fixture({}, true);
  const subject = f.facts[0].proposition_ref;
  const makeCause = (owner: "F1" | "F2", version: string) => {
    const domain = owner === "F1" ? "data_existence_coverage_availability_quality" : "integration_interface_system";
    const details = { statement: "One underlying cause", atomicity_status: "ATOMIC", primary_scoring_owner: owner,
      candidate_scoring_owners: ["F1", "F2"], confirmed_atomic_piece_refs: [], unresolved_residual_refs: [],
      affected_propositions: [{ criterion_id: owner, proposition_ref: subject,
        relation: "PRIMARY_SCORING_EFFECT", input_descriptor_ref: "#required" }] };
    const signed = f.sign("AtomicRootCause", "same-cause", details, domain, "APPLIES", "FACT", captureInputData(details).sha256);
    const pointer = ref("AtomicRootCause", "same-cause", version);
    f.records.push({ ref: pointer, context_ref: context.ref, details, ...signed.proof });
    return pointer;
  };
  const atomic_cause_refs = [makeCause("F1", "1"), makeCause("F2", "2")];
  const request = f.request();
  function bind(active: typeof atomic_cause_refs) {
    const input_snapshot = { ...request.input_snapshot, atomic_cause_refs: active };
    const result = bindAssessmentV2({ ...request, input_snapshot, input_snapshot_sha256: assessmentSnapshotHash(input_snapshot) }, config);
    if (!result.ok) throw new Error(result.code);
    return result.bound;
  }
  const both = bind(atomic_cause_refs);
  for (const criterion of ["F1", "F2"] as const) {
    expect(both.evaluateOwnerInputs(criterion, new Set(["#required"])))
      .toMatchObject({ included: [], unresolvedMandatoryInputs: ["#required"] });
  }
  const onlyCurrent = bind([atomic_cause_refs[1]]);
  expect(onlyCurrent.authority.lookup(atomic_cause_refs[0])).toBeDefined();
  expect(onlyCurrent.evaluateOwnerInputs("F2", new Set(["#required"])))
    .toMatchObject({ included: [subject], unresolvedMandatoryInputs: [] });
  expect(onlyCurrent.evaluateOwnerInputs("F1", new Set(["#required"])))
    .toMatchObject({ included: [], unresolvedMandatoryInputs: [] });
});

it("applies the stage gate to explicit causes and confirmed decomposition pieces", () => {
  const f = fixture({ critical: true });
  const child = f.analysis.value.needs[0].value.cause_ref!;
  const subject = f.groups[0].proof.proposition_ref;
  const details = { statement: "Partial decomposition", atomicity_status: "PARTIALLY_DECOMPOSED", primary_scoring_owner: "UNKNOWN",
    candidate_scoring_owners: ["F1"], affected_propositions: [], confirmed_atomic_piece_refs: [child], unresolved_residual_refs: [] };
  const parent = f.sign("AtomicRootCause", "parent", details, "business_requirement_scope_criticality", "APPLIES", "FACT", captureInputData(details).sha256);
  f.records.push({ ref: parent.ref, context_ref: context.ref, details, ...parent.proof });
  const request = f.request();
  for (const root of [child, parent.ref]) {
    const input_snapshot = { ...request.input_snapshot, facts: [], atomic_cause_refs: [root] };
    const result = bindAssessmentV2({ ...request, input_snapshot, input_snapshot_sha256: assessmentSnapshotHash(input_snapshot) }, config);
    if (!result.ok) throw new Error(result.code);
    const evaluate = (stage: "INTERVIEW_SCORE" | "PRE_SCORE") =>
      result.bound.evaluateOwnerInputs("F1", new Set([F1_DESCRIPTORS.critical]), undefined, stage);
    expect(evaluate("INTERVIEW_SCORE").included).toContainEqual(subject);
    expect(evaluate("PRE_SCORE").included).toEqual([]);
    expect(evaluate("PRE_SCORE").trace[0].reasons).toContain("INELIGIBLE_EVIDENCE");
  }
});

it.each(["data_existence_coverage_availability_quality", "legal_regulatory_mandatory"] as const)(
  "uses the same cause proof for nested, explicit and decomposed versions confirmed in %s", domain => {
    const f = fixture({ critical: true, groupCount: 2 });
    const current = f.analysis.value.needs[0].value.cause_ref!;
    const subject = f.groups[1].proof.proposition_ref;
    const details = { statement: "Constraint", atomicity_status: "ATOMIC", primary_scoring_owner: "F4",
      candidate_scoring_owners: ["F4"], confirmed_atomic_piece_refs: [], unresolved_residual_refs: [],
      affected_propositions: [
        { criterion_id: "F4", proposition_ref: subject, relation: "PRIMARY_SCORING_EFFECT", input_descriptor_ref: "#/criteria/F4/inputs/mandatory_constraints" },
        { criterion_id: "F1", proposition_ref: subject, relation: "LINKED_CONSEQUENCE", input_descriptor_ref: F1_DESCRIPTORS.critical },
      ] };
    const signed = f.sign("AtomicRootCause", current.id, details, domain, "APPLIES", "FACT", captureInputData(details).sha256);
    const alternate = { ...signed.ref, version: "2" };
    f.records.push({ ref: alternate, context_ref: context.ref, details, ...signed.proof });
    const partial = { ...details, atomicity_status: "PARTIALLY_DECOMPOSED", primary_scoring_owner: "UNKNOWN",
      affected_propositions: [], confirmed_atomic_piece_refs: [alternate] };
    const parent = f.sign("AtomicRootCause", "parent", partial, "business_requirement_scope_criticality", "APPLIES", "FACT", captureInputData(partial).sha256);
    f.records.push({ ref: parent.ref, context_ref: context.ref, details: partial, ...parent.proof });
    const conflict = domain === "legal_regulatory_mandatory";
    function check(roots: typeof alternate[]) {
      const request = f.request();
      const input_snapshot = { ...request.input_snapshot, atomic_cause_refs: roots };
      const result = bindAssessmentV2({ ...request, input_snapshot, input_snapshot_sha256: assessmentSnapshotHash(input_snapshot) }, config);
      if (!result.ok) throw new Error(result.code);
      expect(result.bound.evaluateF1Inputs("INTERVIEW_SCORE").consumer_bindings).toMatchObject({
        affecting_conflict: conflict, ...(conflict ? {} : { critical_predicate: "TRUE" }),
      });
    }
    check([alternate]);
    check([parent.ref]);
    const need = f.sign("F1CriticalNeed", "g1-need", { ...f.analysis.value.needs[1].value, cause_ref: alternate });
    replaceInput(f, F1_DESCRIPTORS.critical, f.sign("F1CriticalAnalysis", "critical",
      { ...f.analysis.value, needs: [f.analysis.value.needs[0], need] }, "business_requirement_scope_criticality"));
    check([]);
  });

it("isolates archived causes from nested criterion checks and detects conflicts with an active version", () => {
  const f = fixture({ critical: true, groupCount: 2 });
  const current = f.analysis.value.needs[0].value.cause_ref!;
  const details = { statement: "One dependency", atomicity_status: "ATOMIC", primary_scoring_owner: "F4",
    candidate_scoring_owners: ["F1", "F4"], confirmed_atomic_piece_refs: [], unresolved_residual_refs: [],
    affected_propositions: [{ criterion_id: "F4", proposition_ref: f.groups[0].proof.proposition_ref,
      relation: "PRIMARY_SCORING_EFFECT", input_descriptor_ref: "#/criteria/F4/inputs/mandatory_constraints" }] };
  const old = f.sign("AtomicRootCause", current.id, details, "legal_regulatory_mandatory", "APPLIES", "FACT", captureInputData(details).sha256);
  const alternate = { ...old.ref, version: "2" };
  f.records.push({ ref: alternate, context_ref: context.ref, details, ...old.proof });
  expect(f.bind().evaluateF1Inputs("INTERVIEW_SCORE").consumer_bindings.critical_predicate).toBe("TRUE");
  function secondNeed(availability: "FALSE" | "UNKNOWN") {
    const extra = f.sign("F1CriticalNeed", "g1-need", {
      ...f.analysis.value.needs[1].value, cause_ref: alternate, objective_resource_unavailable: availability,
      viable_substitute: "UNKNOWN", substitute_remediation_review_ref: null,
    }, "data_existence_coverage_availability_quality");
    replaceInput(f, F1_DESCRIPTORS.critical, f.sign("F1CriticalAnalysis", "critical", {
      ...f.analysis.value, needs: [f.analysis.value.needs[0], extra],
    }, "business_requirement_scope_criticality"));
    return f.bind().evaluateF1Inputs("INTERVIEW_SCORE");
  }
  expect(secondNeed("FALSE").consumer_bindings).toMatchObject({
    critical_predicate: "TRUE", critical_analysis_complete: true, affecting_conflict: false,
  });
  const unresolved = secondNeed("UNKNOWN");
  expect(unresolved.consumer_bindings).toMatchObject({ critical_analysis_complete: null, affecting_conflict: false });
  expect(unresolved.reasons).toContain("INCOMPLETE_CRITICAL_REVIEW");

  const request = f.request();
  const input_snapshot = { ...request.input_snapshot, atomic_cause_refs: [alternate] };
  const bound = bindAssessmentV2({ ...request, input_snapshot, input_snapshot_sha256: assessmentSnapshotHash(input_snapshot) }, config);
  if (!bound.ok) throw new Error(bound.code);
  expect(bound.bound.evaluateF1Inputs("INTERVIEW_SCORE").consumer_bindings.affecting_conflict).toBe(true);
});

it("rejects nested F1 access when the proposition covers only part of the assessment period", () => {
  const f = fixture();
  const access = f.groups[0].value.access;
  const proposition = f.records.find(record => anyRef(record.ref) && sameRef(record.ref, access.proof.proposition_ref))!;
  proposition.period = { ...context.period, until: "2026-01-31T00:00:00Z" };
  const result = f.bind().evaluateF1Inputs("INTERVIEW_SCORE");
  expect(result.consumer_bindings.access_score).toBeNull();
  expect(result.reasons).toContain("CONTEXT_MISMATCH");
});

it("resolves nested contenders for one proposition under distinct record IDs with a scoped disposition", () => {
  const f = fixture();
  const group = f.groups[0];
  const original = group.value.readiness_dimensions[0];
  const contender = f.sign("ReadinessDimension", "different-record-id", { ...original.value, state: "NOT_REMEDIABLE" },
    "data_existence_coverage_availability_quality", "APPLIES", "F1_READINESS_DIMENSION");
  const newProposition = { ...original.proof.proposition_ref, version: "2" };
  for (const record of f.records) {
    if (anyRef(record.ref) && sameRef(record.ref, contender.proof.proposition_ref)) record.ref = newProposition;
    if (anyRef(record.proposition_ref) && sameRef(record.proposition_ref, contender.proof.proposition_ref)) {
      record.proposition_ref = newProposition;
    }
  }
  const alternative = { ...contender, proof: { ...contender.proof, proposition_ref: newProposition } };
  const replaced = f.sign("DataRequirementGroup", group.ref.id,
    { ...group.value, readiness_dimensions: [...group.value.readiness_dimensions, alternative] }, "business_requirement_scope_criticality");
  replaceInput(f, F1_DESCRIPTORS.groups, f.sign("F1RequirementGroups", "groups",
    { ...f.groupCollection.value, items: [replaced] }, "business_requirement_scope_criticality"));
  const unresolved = f.bind().evaluateF1Inputs("INTERVIEW_SCORE");
  expect(unresolved.consumer_bindings).toMatchObject({ readiness_score: null, affecting_conflict: true });

  const resolver = ref("CapabilityGrant", "resolve-nested");
  const capability = f.records.find(record => anyRef(record.ref) && sameRef(record.ref, ref("CapabilityGrant", "data_owner")))!;
  f.records.push({ ...capability, ref: resolver, capability: "RESOLVE_CONFLICT" });
  const evidence = ref("Evidence", "source");
  const disposition = ref("ConflictDisposition", "choose-readiness-version");
  const request = f.request();
  f.records.push({ ref: disposition, kind: "ONE_VALUE_CONFIRMED_APPLICABLE", context_ref: context.ref,
    proposition_ref: newProposition, reviewed_fact_refs: [original.ref, alternative.ref], applicable_fact_refs: [original.ref],
    resolver: { actor_id: "actor-data_owner", role_binding_ref: ref("ActorRoleBinding", "data_owner"),
      capability_ref: resolver, timestamp: request.assessment_time, evidence_refs: [evidence] }, evidence_refs: [evidence] });
  const input_snapshot = { ...request.input_snapshot, conflict_disposition_refs: [disposition] };
  const bound = bindAssessmentV2({ ...request, input_snapshot, input_snapshot_sha256: assessmentSnapshotHash(input_snapshot) }, config);
  if (!bound.ok) throw new Error(bound.code);
  const result = bound.bound.evaluateF1Inputs("INTERVIEW_SCORE");
  expect(result.consumer_bindings).toMatchObject({ readiness_score: 5, affecting_conflict: false });
  expect(result.dependency_closure).toEqual(expect.arrayContaining([alternative.ref, disposition, resolver]));
});

it.each([
  ["F1", "data_existence_coverage_availability_quality", "data_requirement_status"],
  ["F2", "integration_interface_system", "integration_requirement_status"],
  ["F3", "technical_maturity_validation", "technical_solution_requirement_status"],
] as const)("binds separate qualified absence predicates for %s", (criterion, profileDomain, requirement) => {
  const f = fixture({}, true, true);
  const descriptor = "#/criteria/" + criterion + "/inputs/" + requirement;
  if (criterion === "F1") replaceInput(f, descriptor, "CONFIRMED_NOT_REQUIRED");
  else f.facts.push(f.wrap("CONFIRMED_NOT_REQUIRED", descriptor));
  const evaluate = () => f.bind().evaluateAbsenceInputs(criterion, "INTERVIEW_SCORE");
  expect(Object.values(evaluate().predicates)).toEqual(Array(criterion === "F3" ? 4 : 3).fill("UNKNOWN"));
  for (const { binding } of evaluate().inputs) {
    const domain = binding.name === "absence_profile_dependency_confirmed" || binding.name === "absence_technical_uncertainty_confirmed"
      ? profileDomain : "business_requirement_scope_criticality";
    f.facts.push(f.wrap(binding.name !== "absence_technical_uncertainty_confirmed", "#" + binding.sourcePath, "not_applicable", domain));
  }
  const expected = {
    absence_business_scope_confirmed: "TRUE", absence_profile_dependency_confirmed: "TRUE", sufficient_scope_context: "TRUE",
    ...(criterion === "F3" ? { absence_technical_uncertainty_confirmed: "FALSE" } : {}),
  };
  expect(evaluate().predicates).toEqual(expected);
  const bound = f.bind();
  const consumer = { F1: bound.evaluateF1Inputs, F2: bound.evaluateF2Inputs, F3: bound.evaluateF3Inputs }[criterion];
  expect(consumer("INTERVIEW_SCORE").absence_bindings?.predicates).toEqual(expected);
});

it("includes the exact currentness evidence for the used F1 requirement fact", () => {
  const f = fixture();
  const currentness = ref("Evidence", "currentness", "2");
  f.records.push({ ref: currentness, content: "Independent currentness evidence." });
  f.facts[0].currentness_basis = currentness;
  const result = f.bind().evaluateF1Inputs("INTERVIEW_SCORE");
  expect(result.consumer_bindings.access_score).toBe(5);
  expect(result.dependency_closure).toContainEqual(currentness);
  expect(result.used_dependency_closure).toContainEqual(currentness);
});
