import { describe, expect, it } from "vitest";
import { bindAuthorityRecordsV2, evaluateConfirmationAuthorityV2, evaluateContextQualificationV2, filterOwnerPropositionsV2 } from "../../src/server/scoring-v2/authority";
import { ASSESSMENT_INPUT_VERSION, assessmentSnapshotHash, bindAssessmentV2, requalifyAssessmentInputV1 } from "../../src/server/scoring-v2/binder";
import { captureInputData } from "../../src/server/scoring-v2/input-data";
import { evaluateAxisPairV2, evaluateScoringRulesV2, evaluateV2 } from "../../src/server/scoring-v2/rule-engine";
import { archiveSnapshotV2, planAuthorityInvalidationV2, replaySnapshotV2 } from "../../src/server/scoring-v2/snapshot-runtime";
import { sha256 } from "../../src/server/scoring-v2/loader";
import { validateConfigV2 } from "../../src/server/scoring-v2/validator";
import { decimal as parseDecimal, encodeDecimal } from "../../src/server/scoring-v2/numeric";
import { frozenCandidate } from "./mutations";
import { fixture as feasibilityFixture } from "./f1-fixtures";

const compilation = validateConfigV2(frozenCandidate());
if (!compilation.ok) throw new Error("Expected the frozen B2 package to compile.");
const config = compilation.config;

const ref = <T extends string>(record_type: T, id: string, version = "1") => ({ record_type, id, version });
const now = "2026-11-23T12:00:00+03:00";
const before = "2026-01-01T00:00:00Z";
const after = "2026-12-01T00:00:00Z";
const period = { from: before, until: after };
const domain = "data_existence_coverage_availability_quality";
const authorization = { process_ids: ["p"], system_ids: [], organization_ids: [] };
const assessment = ref("AssessmentContext", "a");
const evidence = { ref: ref("Evidence", "e"), content: "Captured source material." };
const value = { kind: "decimal", token: "25" };
const descriptor = "#/criteria/V3/inputs/manual_work_share_percent";
const proposition = {
  ref: ref("Proposition", "fact"), context_ref: assessment, domain, period,
  fact_binding: { descriptor_ref: descriptor, unit: "percent" },
  scope: { process_id: "p", system_ids: [], organization_ids: [] }, value_sha256: captureInputData(value).sha256,
};
const human = "HUMAN_CONFIRMATION", source = "AUTHORITATIVE_SOURCE_ATTESTATION";
const policy = {
  ref: ref("ConfirmationPolicy", "policy"), mode: "AUTHORITATIVE_SOURCE_OR_ROLE", domain, scope: authorization,
  allowed_basis: [human, source], role_groups: [["data_owner"], ["system_owner"]], distinct_actor_required: false,
  source_authority_requirements: { source_types: ["interview"], issuer_ids: ["records-office"] },
};
const confirmation = {
  ref: ref("ConfirmationRecord", "c"), decision: "CONFIRMED", proposition_ref: proposition.ref,
  context_ref: assessment, policy_ref: policy.ref, timestamp: now, evidence_refs: [evidence.ref],
};
function humanRecords(index: string, actor: string, role: string) {
  const capability = {
    ref: ref("CapabilityGrant", index), actor_id: actor, capability: "CONFIRM", period, scope: authorization,
    status: "VERIFIED_ACTIVE", verified_at: before, revoked_at: null as string | null, evidence_refs: [evidence.ref],
  };
  const grant = {
    ref: ref("AuthorityGrant", index), actor_id: actor, issuer_id: "HR", domain, domain_role: role,
    authorization_scope: authorization, period, verified_at: before, status: "VERIFIED_ACTIVE",
    revoked_at: null as string | null, delegated_from_ref: null, evidence_refs: [evidence.ref],
  };
  const binding = {
    ref: ref("ActorRoleBinding", index), actor_id: actor, domain, domain_role: role, authorization_scope: authorization,
    authority_basis_ref: grant.ref, binding_status: "VERIFIED_ACTIVE", period, verified_at: before, revoked_at: null as string | null,
  };
  return { capability, grant, binding, approval: { actor_id: actor, role_binding_ref: binding.ref,
    capability_ref: capability.ref, timestamp: now, evidence_refs: [evidence.ref] } };
}
const first = humanRecords("r1", "person", "data_owner");
const second = humanRecords("r2", "person", "system_owner");
const third = humanRecords("r3", "other-person", "system_owner");
const allRecords = (...members: ReturnType<typeof humanRecords>[]) => members.flatMap(member => [member.capability, member.grant, member.binding]);

const authoritativeSource = {
  ref: ref("AuthoritativeSource", "office"), source_type: "interview", authority_domain: domain, issuer_id: "records-office",
  effective_period: period, status: "CURRENT", scope_of_authority: authorization, source_ref: evidence.ref,
};
const attestation = {
  ref: ref("ExactAttestation", "at"), source_ref: authoritativeSource.ref, proposition_ref: proposition.ref,
  value_sha256: proposition.value_sha256, content_ref: evidence.ref, extraction_kind: "VERIFIED_EXACT",
};
const sourceConfirmation = { ...confirmation, basis: source, source_ref: authoritativeSource.ref, attestation_ref: attestation.ref };
const qualify = {
  ref: ref("EvidenceQualification", "q"), proposition_ref: proposition.ref, context_ref: assessment, period,
  population: "cases", case_unit: "case", scope: authorization, evidence_refs: [evidence.ref],
  applicability: "APPLIES", validity: "VALID_FOR_CONTEXT", subject_type: "FACT",
  policy_ref: policy.ref, qualifiers: [first.approval, second.approval], timestamp: now,
};
const context = { ref: assessment, process_id: "p", primary_analysis_unit_id: "p-1", period, population: "cases", case_unit: "case",
  baseline_ref: ref("ProcessValueBaseline", "baseline"), fact_snapshot_ref: ref("FactSnapshot", "f"), origin: "MANUAL",
  system_ids: [], organization_ids: [] };
const versions = {
  methodology_version: "2.0", config_version: "2.0.0", config_schema_version: "1.0.0", evidence_policy_version: "2.0.0",
  confirmation_policy_version: "2.0.0", engine_version: "e", input_contract_version: ASSESSMENT_INPUT_VERSION,
  result_contract_version: "r", numeric_profile_version: "numeric-profile-v1", binding_catalog_version: config.profile.version,
  canonicalization_version: "registry.scoring-v2.input-c14n.v1",
};
const fact = {
  ref: ref("Fact", "f"), descriptor_ref: descriptor, context_ref: assessment, unit: "percent", period, population: "cases", case_unit: "case",
  source_type: "interview", source_ref: evidence.ref, proposition_ref: proposition.ref, evidence_refs: [evidence.ref],
  qualification_ref: qualify.ref, registry: null, value, status: "Confirmed", currentness_basis: evidence.ref,
  confirmation_ref: confirmation.ref, derivation_provenance: null,
};
function request(inputRecords: readonly unknown[], facts: readonly unknown[] = [fact]) {
  const input_snapshot = { ref: ref("InputSnapshot", "s"), mode: "VALUE", process_id: "p", primary_analysis_unit_id: "p-1",
    versions, config_sha256: config.packageIdentity.configSha256, context, captured_at: now, authority_records: inputRecords, facts, conflict_disposition_refs: [], atomic_cause_refs: [] };
  return { request_id: "r", mode: "VALUE", context_ref: assessment, input_snapshot_ref: input_snapshot.ref,
    input_snapshot_sha256: assessmentSnapshotHash(input_snapshot), expected_versions: versions, assessment_time: now,
    calculation_time: now, proposed_snapshot_identity: ref("AxisSnapshot", "result"), reuse_candidate_refs: [], input_snapshot };
}

describe("C1 human authority", () => {
  function assess(member: ReturnType<typeof humanRecords>, distinct_actor_required: boolean, approvals = [first.approval, member.approval]) {
    const store = bindAuthorityRecordsV2([evidence, proposition, { ...policy, distinct_actor_required },
      { ...confirmation, basis: human, approvals }, ...allRecords(first, member)]);
    return evaluateConfirmationAuthorityV2(config, store, confirmation.ref);
  }
  it("requires all explicitly declared groups when human is selected", () => {
    const result = assess(second, false, [first.approval]);
    expect(result.eligible).toBe(false);
    expect(result.trace?.predicates.find(predicate => predicate.name === "policy_satisfied")).toMatchObject({ truth: "UNKNOWN" });
  });
  it("lets one actor cover two groups using distinct verified bindings only when policy permits", () => {
    expect(assess(second, false).eligible).toBe(true);
    expect(assess(second, true).eligible).toBe(false);
    expect(assess(third, true).eligible).toBe(true);
  });
  it("requires CONFIRM and rejects invalidated authority", () => {
    expect(assess({ ...second, capability: { ...second.capability, capability: "MANAGE_ROLE_BINDINGS" } }, false).eligible).toBe(false);
    expect(assess({ ...second, binding: { ...second.binding, binding_status: "INVALIDATED" } }, false).eligible).toBe(false);
  });
  it("honours historical approvals before revocation and rejects approvals after it", () => {
    const revoked = { ...second, binding: { ...second.binding, binding_status: "REVOKED", revoked_at: after } };
    expect(assess(revoked, false).eligible).toBe(true);
    expect(assess({ ...revoked, binding: { ...revoked.binding, revoked_at: now } }, false).eligible).toBe(false);
  });
  it("rejects a previously signed approval when authority expires before confirmation", () => {
    const signedAt = "2026-11-22T12:00:00+03:00";
    const revokedAt = "2026-11-23T11:00:00+03:00";
    const approvals = [first.approval, { ...second.approval, timestamp: signedAt }];
    const withoutAuthority = [
      { ...second, binding: { ...second.binding, binding_status: "REVOKED", revoked_at: revokedAt } },
      { ...second, capability: { ...second.capability, status: "REVOKED", revoked_at: revokedAt } },
      { ...second, grant: { ...second.grant, status: "REVOKED", revoked_at: revokedAt } },
    ];
    expect(assess(second, false, approvals).eligible).toBe(true);
    for (const member of withoutAuthority) expect(assess(member, false, approvals).eligible).toBe(false);
  });
  it("rejects a forged lookup and duplicate active record identities", () => {
    const store = bindAuthorityRecordsV2([evidence]);
    expect(() => evaluateConfirmationAuthorityV2(config, { ...store }, confirmation.ref)).toThrow(TypeError);
    expect(() => bindAuthorityRecordsV2([evidence, { ...evidence, content: "different" }])).toThrow(TypeError);
  });
});

describe("C1 source authority and qualification", () => {
  const sourceRecords = [evidence, proposition, policy, sourceConfirmation, authoritativeSource, attestation];
  it("accepts exact attested source content without a human confirmation binding", () => {
    const result = evaluateConfirmationAuthorityV2(config, bindAuthorityRecordsV2(sourceRecords), confirmation.ref);
    expect(result.eligible).toBe(true);
    expect(result.trace?.basis).toBe(source);
  });
  it("rejects uploads, unverified extraction, and missing source version", () => {
    for (const record of [
      { ...attestation, extraction_kind: "UPLOAD_ONLY" }, { ...attestation, extraction_kind: "LLM_CANDIDATE" },
      { ...attestation, source_ref: { ...authoritativeSource.ref, version: "2" } },
    ]) {
      expect(evaluateConfirmationAuthorityV2(config, bindAuthorityRecordsV2([...sourceRecords.slice(0, -1), record]),
        confirmation.ref).eligible).toBe(false);
    }
  });
  it("requires separate competent qualification before a source proposition can score", () => {
    const qualified = (store: ReturnType<typeof bindAuthorityRecordsV2>) =>
      evaluateContextQualificationV2(config, store, proposition.ref, qualify.ref, context, { kind: "NORMAL" }, now);
    expect(qualified(bindAuthorityRecordsV2(sourceRecords)).outcome).toBe("INELIGIBLE");
    const store = bindAuthorityRecordsV2([...sourceRecords, qualify, ...allRecords(first, second)]);
    expect(qualified(store).outcome).toBe("NORMAL_ELIGIBLE");
  });
  it("permits exclusion only in the rule and subject named by the allowlist", () => {
    const store = bindAuthorityRecordsV2([...sourceRecords, { ...qualify, subject_type: "F4_DOMAIN",
      applicability: "CONFIRMED_NOT_APPLICABLE" }, ...allRecords(first, second)]);
    const run = (rule_ref: string) => evaluateContextQualificationV2(config, store, proposition.ref, qualify.ref, context,
      { kind: "EXCLUSION", subject_type: "F4_DOMAIN", rule_ref }, now);
    expect(run("#/criteria/F4/rules/F4_DOMAIN_REVIEW_v2.0").outcome).toBe("EXCLUSION_ELIGIBLE");
    expect(run("#/criteria/F4/rules/F4_CONSTRAINT_EFFECT_v2.0").outcome).toBe("INELIGIBLE");
  });
});

describe("C1 assessment and exact fact binding", () => {
  const records = [evidence, proposition, policy, sourceConfirmation, authoritativeSource, attestation, qualify, ...allRecords(first, second)];
  it("binds immutable snapshots and preserves canonical record order invariance", () => {
    const input = request(records);
    expect(request([...records].reverse()).input_snapshot_sha256).toBe(input.input_snapshot_sha256);
    const run = bindAssessmentV2(input, config);
    expect(run.ok).toBe(true);
    if (!run.ok) return;
    expect(Object.isFrozen(run.bound.snapshot)).toBe(true);
    expect(run.bound.evaluateFactInput(descriptor, "INTERVIEW_SCORE").value).toEqual(value);
    expect(run.bound.evaluateFactInput(descriptor, "PRE_SCORE").reasons).toContain("INELIGIBLE_EVIDENCE");
  });
  it("rejects corrupted envelope and version identity before fact evaluation", () => {
    const input = request(records);
    expect(bindAssessmentV2({ ...input, input_snapshot_sha256: "0".repeat(64) }, config))
      .toMatchObject({ ok: false, code: "SNAPSHOT_INTEGRITY_FAILURE" });
    expect(bindAssessmentV2({ ...input, expected_versions: { ...versions, methodology_version: "1.1" } }, config))
      .toMatchObject({ ok: false, code: "INPUT_VERSION_MISMATCH" });
  });
  it("requalifies input.v1 through a fresh input.v2 capture and preserves the original", () => {
    const { ref: propositionRef, domain, context_ref, scope, period, value_sha256 } = proposition;
    const unbound = { ref: propositionRef, domain, context_ref, scope, period, value_sha256 };
    const legacyRecords = records.map(entry => entry === proposition ? unbound : entry);
    const original = request(legacyRecords);
    const legacyVersions = { ...versions, input_contract_version: "registry.scoring-v2.input.v1" };
    const legacySnapshot = { ...original.input_snapshot, versions: legacyVersions };
    const source = { ...original, expected_versions: legacyVersions, input_snapshot: legacySnapshot,
      input_snapshot_sha256: assessmentSnapshotHash(legacySnapshot) };
    expect(bindAssessmentV2(source, config)).toEqual({ ok: false, code: "INPUT_VERSION_MISMATCH" });

    const assertion = { ...proposition, ref: ref("Proposition", proposition.ref.id, "2") };
    const extraction = { ...attestation, ref: ref("ExactAttestation", attestation.ref.id, "2"), proposition_ref: assertion.ref };
    const signed = { ...sourceConfirmation, ref: ref("ConfirmationRecord", confirmation.ref.id, "2"),
      proposition_ref: assertion.ref, attestation_ref: extraction.ref };
    const qualified = { ...qualify, ref: ref("EvidenceQualification", qualify.ref.id, "2"), proposition_ref: assertion.ref };
    const freshFact = { ...fact, ref: ref("Fact", fact.ref.id, "2"), proposition_ref: assertion.ref, confirmation_ref: signed.ref,
      qualification_ref: qualified.ref };
    function target(authorityRecords: readonly unknown[], facts: readonly unknown[]) {
      const capture = request(authorityRecords, facts);
      const input_snapshot = { ...capture.input_snapshot, ref: ref("InputSnapshot", capture.input_snapshot.ref.id, "2") };
      return { ...capture, request_id: "requalification", input_snapshot, input_snapshot_ref: input_snapshot.ref,
        input_snapshot_sha256: assessmentSnapshotHash(input_snapshot), proposed_snapshot_identity: ref("AxisSnapshot", "result", "2") };
    }
    const fresh = target([...legacyRecords, assertion, extraction, signed, qualified], [freshFact]);
    const result = requalifyAssessmentInputV1(source, fresh, config);
    if (!result.ok) throw new Error(result.code);
    expect(result.source).toEqual({ input_contract_version: legacyVersions.input_contract_version,
      input_snapshot_ref: legacySnapshot.ref, input_snapshot_sha256: source.input_snapshot_sha256 });
    expect(result.bound.evaluateFactInput(descriptor, "INTERVIEW_SCORE").value).toEqual(value);
    expect(assessmentSnapshotHash(legacySnapshot)).toBe(source.input_snapshot_sha256);
    expect(unbound).not.toHaveProperty("fact_binding");

    const unrequalified = requalifyAssessmentInputV1(source, target(legacyRecords, [fact]), config);
    if (!unrequalified.ok) throw new Error(unrequalified.code);
    expect(unrequalified.bound.evaluateFactInput(descriptor, "INTERVIEW_SCORE"))
      .toMatchObject({ value: null, reasons: ["UNCONFIRMED_INPUT"] });
    expect(requalifyAssessmentInputV1(source, target(records, [fact]), config))
      .toEqual({ ok: false, code: "REQUALIFICATION_IDENTITY_MISMATCH" });
    expect(requalifyAssessmentInputV1({ ...source, input_snapshot_sha256: "0".repeat(64) }, fresh, config))
      .toEqual({ ok: false, code: "SNAPSHOT_INTEGRITY_FAILURE" });
  });
  it("never treats bare Confirmed, an untyped scalar or an inferred input as scoring evidence", () => {
    for (const entry of [
      { ...fact, confirmation_ref: null }, { ...fact, value: "25" }, { ...fact, status: "Inferred" },
    ]) {
      const run = bindAssessmentV2(request(records, [entry]), config);
      expect(run.ok).toBe(true);
      if (run.ok) expect(run.bound.evaluateFactInput(descriptor, "INTERVIEW_SCORE").value).toBeNull();
    }
  });
  it("never runs input getters during capture", () => {
    let called = false;
    expect(bindAssessmentV2({ get mode() { called = true; return "VALUE"; } }, config)).toMatchObject({ ok: false });
    expect(called).toBe(false);
  });
});


it("keeps conflicting qualified facts unresolved until a scoped actor explicitly resolves them", () => {
  const variantValue = { kind: "decimal", token: "3e1" };
  const variantProposition = { ...proposition, ref: ref("Proposition", proposition.ref.id, "2"),
    value_sha256: captureInputData(variantValue).sha256 };
  const variantAttestation = { ...attestation, ref: ref("ExactAttestation", "at2"),
    proposition_ref: variantProposition.ref, value_sha256: variantProposition.value_sha256 };
  const variantConfirmation = { ...sourceConfirmation, ref: ref("ConfirmationRecord", "c2"),
    proposition_ref: variantProposition.ref, attestation_ref: variantAttestation.ref };
  const variantQualification = { ...qualify, ref: ref("EvidenceQualification", "q2"), proposition_ref: variantProposition.ref };
  const variantFact = { ...fact, ref: ref("Fact", "f2"), value: variantValue, proposition_ref: variantProposition.ref,
    confirmation_ref: variantConfirmation.ref, qualification_ref: variantQualification.ref };
  const resolveCapability = { ...first.capability, ref: ref("CapabilityGrant", "resolve"), capability: "RESOLVE_CONFLICT" };
  const disposition = { ref: ref("ConflictDisposition", "d"), context_ref: assessment, proposition_ref: variantProposition.ref,
    kind: "ONE_VALUE_CONFIRMED_APPLICABLE", reviewed_fact_refs: [variantFact.ref, fact.ref], applicable_fact_refs: [variantFact.ref],
    resolver: { ...first.approval, capability_ref: resolveCapability.ref }, evidence_refs: [evidence.ref] };
  const common = [evidence, proposition, policy, sourceConfirmation, authoritativeSource, attestation, qualify,
    ...allRecords(first, second), variantProposition, variantAttestation, variantConfirmation, variantQualification];
  const result = (records: unknown[], resolve: boolean) => {
    const input = request(records, [fact, variantFact]);
    const updated = { ...input.input_snapshot, conflict_disposition_refs: resolve ? [disposition.ref] : [] };
    const run = bindAssessmentV2({ ...input, input_snapshot: updated, input_snapshot_sha256: assessmentSnapshotHash(updated) }, config);
    if (!run.ok) throw new Error(run.code);
    return run.bound.evaluateFactInput(descriptor, "INTERVIEW_SCORE");
  };
  expect(result(common, false)).toMatchObject({ value: null, reasons: ["UNRESOLVED_SCORING_CONFLICT"] });
  expect(result([...common, disposition], true).value).toBeNull();
  const resolved = result([...common, disposition, resolveCapability], true);
  expect(resolved.value).toEqual(variantValue);
  expect(resolved.outcomes).toHaveLength(2);
  expect(resolved.conflict?.dispositions[0].valid).toBe(true);
});

it("keeps linked consequences without duplicate penalties and does not guess an unknown owner", () => {
  function run(owner: "F1" | "UNKNOWN", criterion: "F1" | "F2") {
    const input = "#required";
    const details = { statement: "Independent data constraint", atomicity_status: "ATOMIC", primary_scoring_owner: owner,
      candidate_scoring_owners: ["F1"],
      affected_propositions: [
        { criterion_id: "F1", proposition_ref: proposition.ref, relation: "PRIMARY_SCORING_EFFECT", input_descriptor_ref: input },
        { criterion_id: "F2", proposition_ref: proposition.ref, relation: "LINKED_CONSEQUENCE", input_descriptor_ref: input },
      ],
      confirmed_atomic_piece_refs: [], unresolved_residual_refs: [] };
    const root = { ...proposition, value_sha256: captureInputData(details).sha256 };
    const target = { ref: ref("AtomicRootCause", "cause"), context_ref: assessment, details, proposition_ref: root.ref,
      confirmation_ref: confirmation.ref, qualification_ref: qualify.ref, evidence_refs: [evidence.ref] };
    const store = bindAuthorityRecordsV2([evidence, root, policy, sourceConfirmation, authoritativeSource,
      { ...attestation, value_sha256: root.value_sha256 }, qualify, ...allRecords(first, second), target]);
    return filterOwnerPropositionsV2(config, store, context, criterion, [target.ref], new Set([input]), now);
  }
  expect(run("F1", "F1").included).toEqual([proposition.ref]);
  expect(run("F1", "F2").included).toEqual([]);
  expect(run("F1", "F2").trace[0]).toMatchObject({ effects: [{ relation: "LINKED_CONSEQUENCE" }] });
  expect(run("UNKNOWN", "F1").unresolvedMandatoryInputs).toEqual(["#required"]);
  expect(run("UNKNOWN", "F2").unresolvedMandatoryInputs).toEqual([]);
});

function numericOperand(descriptor_ref: string, unit: string, factId: string) {
  const assertion = { ...proposition, ref: ref("Proposition", factId), fact_binding: { descriptor_ref, unit } };
  const proof = { ...attestation, ref: ref("ExactAttestation", factId), proposition_ref: assertion.ref };
  const signed = { ...sourceConfirmation, ref: ref("ConfirmationRecord", factId), proposition_ref: assertion.ref, attestation_ref: proof.ref };
  const qualification = { ...qualify, ref: ref("EvidenceQualification", factId), proposition_ref: assertion.ref };
  return {
    records: [assertion, proof, signed, qualification],
    entry: { ...fact, ref: ref("Fact", factId), descriptor_ref, unit, proposition_ref: assertion.ref,
      confirmation_ref: signed.ref, qualification_ref: qualification.ref },
  };
}

const numericRecords = [evidence, policy, authoritativeSource, ...allRecords(first, second)];
const operand = numericOperand;
describe("numeric producers use qualified immutable operands", () => {
  const annual = operand("#/criteria/V2/inputs/annual_instances", "instances_per_year", "annual");
  const hours = operand("#/criteria/V2/inputs/hours_per_instance", "person_hours_per_instance", "hours");
  const rate = operand("#/criteria/V5/inputs/return_rate", "percent", "return");
  function bound(operands: ReturnType<typeof numericOperand>[]) {
    const result = bindAssessmentV2(request([...numericRecords, ...operands.flatMap(item => item.records)], operands.map(item => item.entry)), config);
    if (!result.ok) throw new Error(result.code);
    return result.bound;
  }
  it("computes V2 exactly from both confirmed operands and preserves provenance", () => {
    const result = bound([annual, hours]).evaluateNumericProducer("DERIVE_ANNUAL_LABOR_HOURS_v2.0", "INTERVIEW_SCORE");
    expect(result.value).toEqual({ kind: "rational", numerator: "625", denominator: "1" });
    expect(result.inputs.map(item => item.descriptorRef)).toEqual([annual.entry.descriptor_ref, hours.entry.descriptor_ref]);
    expect(result.inputs.every(item => item.outcomes[0].accepted)).toBe(true);
    expect(result.configSha256).toBe(config.packageIdentity.configSha256);
  });
  it("does not calculate V2 with a missing or ineligible operand", () => {
    expect(bound([annual]).evaluateNumericProducer("DERIVE_ANNUAL_LABOR_HOURS_v2.0", "INTERVIEW_SCORE").value).toBeNull();
    expect(bound([annual, hours]).evaluateNumericProducer("DERIVE_ANNUAL_LABOR_HOURS_v2.0", "PRE_SCORE").value).toBeNull();
  });
  it("uses available eligible V5 rates and retains missing alternatives", () => {
    const result = bound([rate]).evaluateNumericProducer("DERIVE_PROBLEM_PROXY_v2.0", "INTERVIEW_SCORE");
    expect(result.value).toEqual({ kind: "rational", numerator: "25", denominator: "1" });
    expect(result.inputs).toHaveLength(5);
    expect(result.inputs[1].reasons).toContain("MISSING_REQUIRED_INPUT");
    expect(bound([]).evaluateNumericProducer("DERIVE_PROBLEM_PROXY_v2.0", "INTERVIEW_SCORE").value).toBeNull();
  });
});

it("verifies a V2 Derived value against its producer and complete dependency closure", () => {
  const a = numericOperand("#/criteria/V2/inputs/annual_instances", "instances_per_year", "annual");
  const h = numericOperand("#/criteria/V2/inputs/hours_per_instance", "person_hours_per_instance", "hours");
  const annual = a.entry, hours = h.entry;
  const records = [...numericRecords, ...a.records, ...h.records];
  const firstRun = bindAssessmentV2(request(records, [annual, hours]), config);
  if (!firstRun.ok) throw new Error(firstRun.code);
  const proof = firstRun.bound.evaluateNumericProducer("DERIVE_ANNUAL_LABOR_HOURS_v2.0", "INTERVIEW_SCORE");
  const closure = proof.dependencies.refs;
  expect(closure).toEqual(expect.arrayContaining([context.baseline_ref, context.fact_snapshot_ref,
    annual.currentness_basis, annual.qualification_ref, first.grant.ref]));
  const derived = {
    ...fact, ref: ref("Fact", "derived"), descriptor_ref: "#/criteria/V2/inputs/annual_labor_hours",
    unit: "person_hours_per_year", value: { kind: "decimal", token: "625" }, status: "Derived",
    source_type: "calculated", confirmation_ref: null,
    derivation_provenance: { rule_ref: "#/derivations/rules/DERIVE_ANNUAL_LABOR_HOURS_v2.0", rule_version: "2.0",
      input_fact_refs: [annual.ref, hours.ref], input_evidence_refs: closure.filter(item => item.record_type === "Evidence"),
      dependency_closure: closure },
  };
  function run(entry: unknown) {
    const result = bindAssessmentV2(request(records, [annual, hours, entry]), config);
    if (!result.ok) throw new Error(result.code);
    return result.bound.evaluateFactInput(derived.descriptor_ref, "INTERVIEW_SCORE");
  }
  expect(run(derived).value).toEqual(derived.value);
  if (!proof.provenance) throw new Error("Expected producer provenance.");
  expect(run({ ...derived, derivation_provenance: proof.provenance }).value).toEqual(derived.value);
  expect(run({ ...derived, value: proof.value, derivation_provenance: proof.provenance }).value).toEqual(proof.value);
  expect(run({ ...derived, value: { kind: "rational", numerator: "1250", denominator: "2" } }).value).toBeNull();
  expect(run({ ...derived, value: { kind: "decimal", token: "626" } }).value).toBeNull();
  expect(run({ ...derived, derivation_provenance: { ...derived.derivation_provenance, dependency_closure: [] } }).value).toBeNull();
  expect(run({ ...derived, derivation_provenance: { ...derived.derivation_provenance, rule_version: "1.1" } }).value).toBeNull();
});

describe("C1 VALUE consumer bindings", () => {
  const decimal = (token: string) => encodeDecimal(parseDecimal(token));
  const pointer = (criterion: string, name: string) => "#/criteria/" + criterion + "/inputs/" + name;
  function confirmed(name: string, descriptor_ref: string, unit: string, value: string | boolean | ReturnType<typeof decimal>,
    propositionId = name, registryInput = false) {
    const row = { ref: ref("SourceRow", name), registry_version_ref: ref("RegistryVersion", name),
      analysis_unit_id: context.primary_analysis_unit_id, row_type: "PROCESS", sheet: "Registry", address: "1" };
    const cell = { ref: ref("SourceCell", name), row_ref: row.ref, address: "A1" };
    const original = { ref: row.registry_version_ref, original_file_sha256: "a".repeat(64),
      mapping_version: "1", fingerprint_version: "1", evidence_ref: evidence.ref };
    const statement = { ...proposition, ref: ref("Proposition", propositionId, name), value_sha256: captureInputData(value).sha256,
      fact_binding: { descriptor_ref, unit } };
    const signed = { ...confirmation, ref: ref("ConfirmationRecord", name), proposition_ref: statement.ref,
      basis: human, approvals: [first.approval, second.approval] };
    const qualification = { ...qualify, ref: ref("EvidenceQualification", name), proposition_ref: statement.ref };
    return {
      records: [statement, signed, qualification, ...(registryInput ? [row, cell, original] : [])],
      entry: { ...fact, ref: ref("Fact", name), descriptor_ref, value, unit,
        confirmation_ref: signed.ref, proposition_ref: statement.ref, qualification_ref: qualification.ref,
        source_type: registryInput ? "registry" : "interview", source_ref: registryInput ? cell.ref : evidence.ref,
        registry: registryInput ? { registry_version: original.ref, source_row: row.ref, source_cell: cell.ref,
          original_file_sha256: original.original_file_sha256, mapping_version: original.mapping_version,
          fingerprint_version: original.fingerprint_version } : null },
    };
  }
  function bind(entries: ReturnType<typeof confirmed>[], mode: "VALUE" | "SCREENING" = "VALUE") {
    const base = request([evidence, policy, ...allRecords(first, second), ...entries.flatMap(item => item.records)],
      entries.map(item => item.entry));
    const input_snapshot = { ...base.input_snapshot, mode, context: { ...context, origin: mode === "SCREENING" ? "PROCESS" : "MANUAL" } };
    const result = bindAssessmentV2({ ...base, mode, input_snapshot, input_snapshot_sha256: assessmentSnapshotHash(input_snapshot) }, config);
    if (!result.ok) throw new Error(result.code);
    return result.bound;
  }
  const runtimeBuild = { engine_version: versions.engine_version, build_sha256: sha256("c3 fixture build") };
  function archive(input: unknown, sources: Parameters<typeof archiveSnapshotV2>[3] = []) {
    const result = archiveSnapshotV2(input, config, runtimeBuild, sources);
    if (!result.ok) throw new Error(result.code + ": " + result.reason);
    return result;
  }
  it("C3 replays canonical bytes with mixed origins and invalidates an unselected fallback when a primary appears", () => {
    const manual = confirmed("manual", pointer("V3", "manual_work_share_percent"), "percent", decimal("35"));
    const fallback = confirmed("rare", pointer("V5", "problematicity_level"), "not_applicable", "rare");
    const primary = confirmed("primary", pointer("V5", "problem_case_share_percent"), "percent", decimal("30"));
    const beforeRequest = bind([manual, fallback]).request;
    const before = archive(beforeRequest);
    const initialReplay = replaySnapshotV2(before.archive, config.packageIdentity, runtimeBuild);
    if (!initialReplay.ok) throw new Error(initialReplay.reason);
    const changed = bind([manual, fallback, primary]).request;
    const updatedInput = { ...changed.input_snapshot, ref: ref("InputSnapshot", "next-input") };
    const current = { ...changed, proposed_snapshot_identity: ref("AxisSnapshot", "next"), input_snapshot: updatedInput,
      input_snapshot_ref: updatedInput.ref, input_snapshot_sha256: assessmentSnapshotHash(updatedInput),
      reuse_candidate_refs: [before.result.snapshot_ref] };
    const next = archive(current, [before.archive]);
    expect(next.result.criteria[2]).toMatchObject({ criterion_id: "V3", result_origin: "REUSED", score: 3,
      reused_from_snapshot_ref: before.result.snapshot_ref, reused_from_criterion_result_ref: { record_type: "CriterionResult" } });
    expect(next.result.criteria[4]).toMatchObject({ criterion_id: "V5", result_origin: "RECALCULATED", score: 4 });
    expect(before.result.criteria[4]).toMatchObject({ result_origin: "RECALCULATED", score: 2 });
    const restarted = replaySnapshotV2(JSON.parse(JSON.stringify(next.archive)), config.packageIdentity, runtimeBuild,
      [JSON.parse(JSON.stringify(before.archive))]);
    expect(restarted).toEqual(next);
    expect(replaySnapshotV2(next.archive, config.packageIdentity, runtimeBuild)).toMatchObject({ ok: false, code: "NOT_REPRODUCIBLE" });
    expect(archive(current, [before.archive, next.archive])).toEqual(next);
    expect(archiveSnapshotV2({ ...current, request_id: "different-invocation" }, config, runtimeBuild, [next.archive]))
      .toMatchObject({ ok: false, code: "SNAPSHOT_IDENTITY_CONFLICT" });
    for (const reuse_candidate_refs of [[], [before.result.snapshot_ref]]) {
      expect(archiveSnapshotV2({ ...changed, proposed_snapshot_identity: ref("AxisSnapshot", "bad-input"),
        reuse_candidate_refs }, config, runtimeBuild, [before.archive]))
        .toMatchObject({ ok: false, code: "SNAPSHOT_IDENTITY_CONFLICT" });
    }
  });
  it("C3 refuses archived artifacts with missing bytes, result tampering or mismatched builds", () => {
    const saved = archive(bind([]).request);
    const altered = JSON.parse(saved.archive.payload);
    altered.result = altered.result.replace('"known_count":0', '"known_count":5');
    const payload = JSON.stringify(altered);
    expect(replaySnapshotV2({ payload, sha256: sha256(payload) }, config.packageIdentity, runtimeBuild))
      .toMatchObject({ ok: false, code: "NOT_REPRODUCIBLE" });
    altered.artifact.sources.pop();
    const missing = JSON.stringify(altered);
    expect(replaySnapshotV2({ payload: missing, sha256: sha256(missing) }, config.packageIdentity, runtimeBuild))
      .toMatchObject({ ok: false, code: "NOT_REPRODUCIBLE" });
    expect(replaySnapshotV2(saved.archive, config.packageIdentity, { ...runtimeBuild, build_sha256: "0".repeat(64) }))
      .toMatchObject({ ok: false, code: "NOT_REPRODUCIBLE" });
  });
  it.each(["new-conflict", "new-fact-version", "new-context", "new-assessment-time"] as const)(
    "C3 refuses reuse on %s even when the previous result is available", trigger => {
      const initial = confirmed("manual", pointer("V3", "manual_work_share_percent"), "percent", decimal("35"));
      const additional = confirmed("manual-conflict", pointer("V3", "manual_work_share_percent"), "percent", decimal("70"), "manual");
      const prior = bind([initial]).request;
      const saved = archive(prior);
      const next = trigger === "new-conflict" ? bind([initial, additional]).request : prior;
      const oldInput = next.input_snapshot;
      const changedContext = trigger === "new-context" && "baseline_ref" in oldInput.context
        ? { ...oldInput.context, ref: { ...oldInput.context.ref, version: "2" },
          baseline_ref: { ...oldInput.context.baseline_ref, version: "2" } } : oldInput.context;
      const input_snapshot = { ...oldInput, ref: ref("InputSnapshot", "trigger-" + trigger), context: changedContext,
        facts: trigger === "new-fact-version" ? [{ ...initial.entry, ref: { ...initial.entry.ref, version: "2" } }] : oldInput.facts };
      const candidate = archive({ ...next, context_ref: changedContext.ref, input_snapshot, input_snapshot_ref: input_snapshot.ref,
        input_snapshot_sha256: assessmentSnapshotHash(input_snapshot), proposed_snapshot_identity: ref("AxisSnapshot", "trigger-" + trigger),
        assessment_time: trigger === "new-assessment-time" ? "2026-11-23T11:59:59+03:00" : next.assessment_time,
        reuse_candidate_refs: [saved.result.snapshot_ref] }, [saved.archive]);
      expect(candidate.result.criteria[2]).toMatchObject({ result_origin: "RECALCULATED",
        score: trigger === "new-fact-version" ? 3 : null });
    });
  it.each(["REVOKED", "INVALIDATED"] as const)("C3 %s plans a separate evaluation and preserves the archived history", state => {
    const share = confirmed("manual", pointer("V3", "manual_work_share_percent"), "percent", decimal("35"));
    const start = bind([share]).request;
    const saved = archive(start);
    const replacement = { ...first.binding, ref: { ...first.binding.ref, version: "2" }, binding_status: state,
      revoked_at: state === "REVOKED" ? after : null };
    const records = start.input_snapshot.authority_records.map(record => {
      const item = record as { ref: typeof first.binding.ref; approvals?: typeof first.approval[]; qualifiers?: typeof first.approval[] };
      if (item.ref.record_type === first.binding.ref.record_type && item.ref.id === first.binding.ref.id) return replacement;
      const relocate = (approval: typeof first.approval) => approval.role_binding_ref.id === first.binding.ref.id
        ? { ...approval, role_binding_ref: replacement.ref } : approval;
      if (item.approvals) return { ...item, ref: { ...item.ref, version: "2" }, approvals: item.approvals.map(relocate) };
      if (item.qualifiers) return { ...item, ref: { ...item.ref, version: "2" }, qualifiers: item.qualifiers.map(relocate) };
      return record;
    });
    const update = { ...share.entry, ref: { ...share.entry.ref, version: "2" },
      confirmation_ref: { ...share.entry.confirmation_ref, version: "2" }, qualification_ref: { ...share.entry.qualification_ref, version: "2" } };
    const input_snapshot = { ...start.input_snapshot, ref: ref("InputSnapshot", "follow-up"), authority_records: records, facts: [update] };
    const next = { ...start, input_snapshot, input_snapshot_ref: input_snapshot.ref, input_snapshot_sha256: assessmentSnapshotHash(input_snapshot),
      proposed_snapshot_identity: ref("AxisSnapshot", "follow-up"), reuse_candidate_refs: [saved.result.snapshot_ref] };
    const plan = planAuthorityInvalidationV2(saved.archive, next, config, runtimeBuild);
    if (!plan.ok) throw new Error(plan.reason);
    expect(plan).toMatchObject({ ok: true, changes: [{ state, affected_criteria: ["V3"],
      history: state === "REVOKED" ? "AUDIT_VALID_IF_AUTHORITY_VALID_AT_CONFIRMATION" : "IMMUTABLE",
      action: state === "REVOKED" ? "FORBIDDEN" : "REVALIDATE_TRANSITIVE_CLOSURE" }] });
    const updated = archive(next, [saved.archive]);
    expect(updated.result.criteria[2]).toMatchObject({ result_origin: "RECALCULATED", score: state === "REVOKED" ? 3 : null });
    expect(replaySnapshotV2(saved.archive, config.packageIdentity, runtimeBuild)).toEqual(saved);
  });
  it.each([
    ["V2I-V01", "V1", "annual_instances", "instances_per_year",
      ["1", "11", "12", "51", "52", "249", "250", "999", "1000"], [1, 1, 2, 2, 3, 3, 4, 4, 5]],
    ["V2I-V02", "V2", "annual_instances", "instances_per_year",
      ["99.9", "100", "499.9", "500", "1999.9", "2000", "9999.9", "10000"], [1, 2, 2, 3, 3, 4, 4, 5]],
    ["V2I-V05", "V3", "manual_work_share_percent", "percent",
      ["0", "10", "10.1", "30", "30.1", "60", "60.1", "85", "85.1", "100"], [1, 1, 2, 2, 3, 3, 4, 4, 5, 5]],
    ["V2I-V08", "V4", "standard_scenario_share_percent", "percent",
      ["19.9", "20", "39.9", "40", "69.9", "70", "89.9", "90", "100"], [1, 2, 2, 3, 3, 4, 4, 5, 5]],
    ["V2I-V10", "V5", "problem_case_share_percent", "percent",
      ["0", "1", "1.1", "5", "5.1", "15", "15.1", "30", "30.1", "100"], [1, 1, 2, 2, 3, 3, 4, 4, 5, 5]],
  ] as const)("D-04 %s maps the remaining frozen numeric boundaries through the engine", (_, criterion, name, unit, values, expected) => {
    const observed = values.map(token => {
      const facts = [confirmed("boundary", pointer(criterion, name), unit, decimal(token))];
      if (criterion === "V2") facts.push(confirmed("hours", pointer("V2", "hours_per_instance"), "person_hours_per_instance", decimal("1")));
      const result = evaluateScoringRulesV2(bind(facts).request, config, "INTERVIEW_SCORE");
      if (!result.ok || result.mode !== "VALUE") throw new Error("Expected a VALUE result");
      return result.criteria.find(item => item.criterion_id === criterion)?.score;
    });
    expect(observed).toEqual(expected);
  });

  it("V2I-V11 and V2I-V12 map the registered proxy, then the confirmed enum, with no missing-rate substitution", () => {
    const v5 = (name: string, value: ReturnType<typeof decimal> | string) =>
      confirmed(name, pointer("V5", name), typeof value === "string" ? "not_applicable" : "percent", value);
    const cases = [[v5("return_rate", decimal("2")), v5("delay_rate", decimal("18"))], [v5("problematicity_level", "frequent")], []];
    const observed = cases.map(entries => {
      const result = evaluateV2(bind(entries).request, config);
      if (!result.ok || result.mode !== "VALUE") throw new Error("Expected VALUE");
      return result.criteria[4];
    });
    expect(observed.map(row => row.score)).toEqual([4, 4, null]);
    expect(observed[0].trace.inputs.producer).toMatchObject({
      value: { numerator: "18", denominator: "1" }, provenance: { rule_id: "DERIVE_PROBLEM_PROXY_v2.0" },
    });
  });

  it("C2: maps exact VALUE thresholds without rounding and aggregates known scores", () => {
    const share = confirmed("share", pointer("V3", "manual_work_share_percent"), "percent", decimal("10.000000000000000000000000001"));
    const total = confirmed("total", pointer("V5", "problem_case_share_percent"), "percent", decimal("30"));
    const result = evaluateScoringRulesV2(bind([share, total]).request, config, "INTERVIEW_SCORE");
    if (!result.ok || result.mode !== "VALUE") throw new Error("Expected a VALUE result");
    expect(result.criteria.map(criterion => criterion.score)).toEqual([null, null, 2, null, 4]);
    expect(result.aggregate).toEqual({ known_count: 2, unknown_count: 3, known_sum: 6, coverage: 0.4,
      range_min: 9, range_max: 21, full_score: null });
  });
  it("V2I-V03 requires compatible units and scores 2.5 instances times 4 active hours", () => {
    const v1 = confirmed("frequency", pointer("V1", "annual_instances"), "instances_per_year", decimal("2.5"));
    const annual = confirmed("annual", pointer("V2", "annual_instances"), "instances_per_year", decimal("2.5"));
    const good = confirmed("hours", pointer("V2", "hours_per_instance"), "person_hours_per_instance", decimal("4"));
    const bad = confirmed("wrong-unit", good.entry.descriptor_ref, "hours_per_year", decimal("4"));
    for (const hours of [bad, good]) {
      const result = evaluateV2(bind([v1, annual, hours]).request, config);
      if (!result.ok || result.mode !== "VALUE") throw new Error("Expected VALUE");
      expect(result.criteria[0].score).toBeNull();
      expect(result.criteria[1].score).toBe(hours === good ? 1 : null);
      if (hours === good) expect(result.criteria[1].trace.inputs.producer?.value).toMatchObject({ numerator: "10", denominator: "1" });
    }
  });

  it("V2I-V13 and V2I-V14 screen V1/V2 without constructing a VALUE aggregate", () => {
    const v1 = confirmed("frequency", pointer("V1", "annual_instances"), "instances_per_year", decimal("1000"), "v1", true);
    const annual = confirmed("annual", pointer("V2", "annual_instances"), "instances_per_year", decimal("250"), "annual", true);
    const hours = confirmed("hours", pointer("V2", "hours_per_instance"), "person_hours_per_instance", decimal("2.5"), "hours", true);
    const high = confirmed("annual-high", annual.entry.descriptor_ref, "instances_per_year", decimal("4000"), "annual-high", true);
    const partial = evaluateScoringRulesV2(bind([high, hours], "SCREENING").request, config, "INTERVIEW_SCORE");
    expect(partial).toMatchObject({ ok: true, mode: "SCREENING", triage: "Insufficient Data",
      criteria: [{ criterion_id: "V1", score: null }, { criterion_id: "V2", score: 5 }] });
    const complete = evaluateScoringRulesV2(bind([v1, annual, hours], "SCREENING").request, config, "INTERVIEW_SCORE");
    expect(complete).toMatchObject({ ok: true, mode: "SCREENING", triage: "Priority B",
      criteria: [{ criterion_id: "V1", score: 5 }, { criterion_id: "V2", score: 3 }] });
    expect(complete).not.toHaveProperty("aggregate");
    const captured = bind([v1, annual, hours], "SCREENING").request;
    expect(evaluateV2(captured, config)).toMatchObject({ ok: false, code: "INPUT_ENVELOPE_INVALID" });
    expect(evaluateV2({ ...captured, proposed_snapshot_identity: ref("ScreeningResult", "screen") }, config))
      .toMatchObject({ ok: true, mode: "SCREENING", triage: "Priority B", snapshot_ref: ref("ScreeningResult", "screen") });
  });
  it("C2: derives VERIFIED, PRE and no-basis stages from actual VALUE evidence", () => {
    const measure = (criterion: string, name: string, unit: string, token: string) =>
      confirmed(criterion + "-" + name, pointer(criterion, name), unit, decimal(token), name, true);
    const entries = [
      measure("V1", "annual_instances", "instances_per_year", "250"),
      measure("V2", "annual_instances", "instances_per_year", "250"),
      measure("V2", "hours_per_instance", "person_hours_per_instance", "2.5"),
      measure("V3", "manual_work_share_percent", "percent", "10"),
      measure("V4", "standard_scenario_share_percent", "percent", "95"),
      measure("V5", "problem_case_share_percent", "percent", "3"),
    ];
    const active = confirmed("active", pointer("V2", "active_person_hours_confirmed"), "not_applicable", true);
    const unused = confirmed("unused", pointer("V5", "problematicity_level"), "not_applicable", "systemic");
    const pre = evaluateV2(bind([...entries, unused]).request, config);
    expect(pre).toMatchObject({ ok: true, evidence_stage: "PRE_SCORE", aggregate: { known_count: 5 } });
    const verified = evaluateV2(bind([...entries, active]).request, config);
    expect(verified).toMatchObject({ ok: true, evidence_stage: "VERIFIED_SCORE",
      criteria: expect.arrayContaining([expect.objectContaining({ criterion_id: "V2",
        used_fact_refs: expect.arrayContaining([active.entry.ref]) })]) });
    expect(evaluateV2(bind([]).request, config)).toMatchObject({ ok: true, evidence_stage: null });
  });
  it.each([
    ["UNKNOWN", null], ["COMPATIBLE", "qualified"], ["REVALIDATION_REQUIRED", "changed"], ["INCOMPATIBLE", "different-unit"],
  ] as const)("C2: evaluates an explicit cross-axis pair as %s", (status, relation) => {
    const v = bind([]).request;
    const f = feasibilityFixture();
    const feasibilityRef = ref("AxisSnapshot", "feasibility");
    const qualifications = relation === "qualified" || relation === "changed" ? [f.sign("AxisPairQualification", "pair", {
      value_snapshot_ref: v.proposed_snapshot_identity, feasibility_snapshot_ref: feasibilityRef,
      value_context_ref: context.ref, value_baseline_ref: context.baseline_ref, process_context_ref: f.context.process_context_ref,
      hypothesis_ref: f.context.hypothesis_ref, scope_ref: f.context.scope_ref, proved_context_mismatch: "FALSE",
      previous_compatibility_lost_after_relevant_change: relation === "changed" ? "TRUE" : "FALSE",
      compatible_process_baseline_context: "TRUE", hypothesis_assumptions_apply: "TRUE",
    }, "business_requirement_scope_criticality")] : [];
    const request = f.request();
    const unit = relation === "different-unit" ? "different" : context.primary_analysis_unit_id;
    const input_snapshot = { ...request.input_snapshot, primary_analysis_unit_id: unit,
      context: { ...request.input_snapshot.context, primary_analysis_unit_id: unit }, pair_qualifications: qualifications };
    const pair = evaluateAxisPairV2(v, { ...request, proposed_snapshot_identity: feasibilityRef, input_snapshot,
      input_snapshot_sha256: assessmentSnapshotHash(input_snapshot) }, config);
    expect(pair).toMatchObject({ ok: true, status, value_snapshot_ref: v.proposed_snapshot_identity, feasibility_snapshot_ref: feasibilityRef });
  });
  it("preserves V1 zero as null, V2 zero with a PRE warning, and the separate VERIFIED gate", () => {
    const frequency = confirmed("v1", pointer("V1", "annual_instances"), "instances_per_year", decimal("0"), "v1", true);
    const annual = confirmed("annual", pointer("V2", "annual_instances"), "instances_per_year", decimal("0"), "annual", true);
    const hours = confirmed("hours", pointer("V2", "hours_per_instance"), "person_hours_per_instance", decimal("2.5"), "hours", true);
    const warning = confirmed("warning", pointer("V2", "hours_per_instance_semantic_verification_required"), "not_applicable", true, "warning", true);
    const active = confirmed("active", pointer("V2", "active_person_hours_confirmed"), "not_applicable", true);
    const bound = bind([frequency, annual, hours, warning], "SCREENING");
    expect(bound.evaluateValueInputs("V1", "PRE_SCORE")).toMatchObject({ value: null, reasons: ["ZERO_OR_INACTIVE_PROCESS"] });
    expect(bound.evaluateValueInputs("V2", "PRE_SCORE")).toMatchObject({
      value: { numerator: "0", denominator: "1" }, hours_per_instance_semantic_verification_required: true, verified_gate: null,
    });
    expect(bound.evaluateValueInputs("V2", "VERIFIED_SCORE")).toMatchObject({ value: { numerator: "0" }, verified_gate: null });
    expect(bind([annual, hours, active]).evaluateValueInputs("V2", "VERIFIED_SCORE").verified_gate).toBe(true);
    expect(bound.evaluateValueInputs("V2", "PRE_SCORE").producer?.dependencies.refs).toContainEqual(hours.entry.registry?.source_cell);
    expect(() => bound.evaluateValueInputs("V3", "PRE_SCORE")).toThrow();
    const fractionalV1 = confirmed("f1", pointer("V1", "annual_instances"), "instances_per_year", decimal("2.5"));
    const fractionalV2 = confirmed("f2", pointer("V2", "annual_instances"), "instances_per_year", decimal("2.5"));
    const fractional = bind([fractionalV1, fractionalV2, hours]);
    expect(fractional.evaluateValueInputs("V1", "INTERVIEW_SCORE")).toMatchObject({ value: null, reasons: ["INVALID_INPUT"] });
    expect(fractional.evaluateValueInputs("V2", "INTERVIEW_SCORE").value).toMatchObject({ numerator: "25", denominator: "4" });
  });
  it("rejects a confirmed V5 rate relabelled as a V3 share", () => {
    const rate = confirmed("rate", pointer("V5", "return_rate"), "percent", decimal("25"));
    const relabelled = { ...rate, entry: { ...rate.entry, descriptor_ref: descriptor } };
    expect(bind([rate]).evaluateFactInput(rate.entry.descriptor_ref, "INTERVIEW_SCORE").value).toEqual(decimal("25"));
    expect(bind([relabelled]).evaluateValueInputs("V3", "INTERVIEW_SCORE"))
      .toMatchObject({ value: null, reasons: ["UNCONFIRMED_INPUT"], missing_facts: ["manual_work_share_percent"] });
  });
  it("binds only Confirmed V3 percent and keeps the missing fact and exclusion reason", () => {
    const share = confirmed("share", pointer("V3", "manual_work_share_percent"), "percent", decimal("100"));
    const proxy = confirmed("proxy", pointer("V3", "manual_work_proxy"), "percent", decimal("15"));
    expect(bind([share]).evaluateValueInputs("V3", "INTERVIEW_SCORE").value).toEqual(decimal("100"));
    expect(bind([proxy, { ...share, entry: { ...share.entry, status: "Derived" } }]).evaluateValueInputs("V3", "INTERVIEW_SCORE"))
      .toMatchObject({ value: null, missing_facts: ["manual_work_share_percent"], reasons: ["INVALID_INPUT"] });
  });
  it("requires qualified V4 impossibility for fallback and checks linked contradictions before priority", () => {
    const level = confirmed("enum", pointer("V4", "repeatability_level"), "not_applicable", "mixed");
    const share = confirmed("share", pointer("V4", "standard_scenario_share_percent"), "percent", decimal("95"));
    const linkedShare = confirmed("other-share", share.entry.descriptor_ref, "percent", decimal("95"), "enum");
    const impossible = confirmed("proof",
      "#/criteria/V4/rules/V4_REPEATABILITY_v2.0/definition/local_input_types/facts/fields/percent_cannot_be_determined",
      "not_applicable", true);
    expect(bind([level]).evaluateValueInputs("V4", "INTERVIEW_SCORE").value).toBeNull();
    expect(bind([level, impossible]).evaluateValueInputs("V4", "INTERVIEW_SCORE").value).toBe("mixed");
    expect(bind([level, share]).evaluateValueInputs("V4", "INTERVIEW_SCORE").value).toEqual(decimal("95"));
    expect(bind([level, linkedShare]).evaluateValueInputs("V4", "INTERVIEW_SCORE")).toMatchObject({ value: null, affectingConflict: true });
  });
  it("selects V5 direct, max eligible rates, or enum in order and blocks fallback across conflicts", () => {
    const direct = confirmed("total", pointer("V5", "problem_case_share_percent"), "percent", decimal("3"));
    const conflicting = confirmed("conflict", direct.entry.descriptor_ref, "percent", decimal("4"), "total");
    const level = confirmed("level", pointer("V5", "problematicity_level"), "not_applicable", "rare");
    const low = confirmed("low", pointer("V5", "return_rate"), "percent", decimal("0"));
    const high = confirmed("high", pointer("V5", "delay_rate"), "percent", decimal("25.5"));
    const invalid = confirmed("invalid", pointer("V5", "complaint_rate"), "percent", decimal("101"));
    const stale = confirmed("stale", pointer("V5", "error_rate"), "percent", decimal("99"));
    const rates = [low, high, invalid, { ...stale, entry: { ...stale.entry, context_ref: ref("AssessmentContext", "a", "older") } }];
    expect(bind([direct, level, ...rates]).evaluateValueInputs("V5", "INTERVIEW_SCORE").value).toEqual(decimal("3"));
    const proxy = bind([level, ...rates]).evaluateValueInputs("V5", "INTERVIEW_SCORE");
    expect(proxy).toMatchObject({ value: { numerator: "51", denominator: "2" },
      producer: { provenance: { rule_id: "DERIVE_PROBLEM_PROXY_v2.0", input_fact_versions: [low.entry.ref, high.entry.ref] } } });
    expect(proxy.reasons).toEqual(expect.arrayContaining(["MISSING_REQUIRED_INPUT", "INVALID_INPUT", "CONTEXT_MISMATCH"]));
    expect(proxy.dependencies.refs).toEqual(expect.arrayContaining([invalid.entry.ref, stale.entry.ref]));
    expect(bind([level, invalid]).evaluateValueInputs("V5", "INTERVIEW_SCORE").value).toBe("rare");
    const conflictingRate = confirmed("other-delay", high.entry.descriptor_ref, "percent", decimal("26"), "high");
    expect(bind([level, high, conflictingRate]).evaluateValueInputs("V5", "INTERVIEW_SCORE"))
      .toMatchObject({ value: null, affectingConflict: true, producer: { value: null } });
    expect(bind([direct, high, conflictingRate]).evaluateValueInputs("V5", "INTERVIEW_SCORE"))
      .toMatchObject({ value: decimal("3"), affectingConflict: false, producer: { value: null } });
    expect(bind([direct, conflicting, level, ...rates]).evaluateValueInputs("V5", "INTERVIEW_SCORE"))
      .toMatchObject({ value: null, affectingConflict: true });
  });
});
