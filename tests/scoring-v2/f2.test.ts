import { describe, expect, it } from "vitest";
import { evaluateV2 } from "../../src/server/scoring-v2/rule-engine";
import { assessmentSnapshotHash, bindAssessmentV2, requalifyAssessmentInputV1 } from "../../src/server/scoring-v2/binder";
import { f2Descriptors } from "../../src/server/scoring-v2/f2-inputs";
import { captureInputData } from "../../src/server/scoring-v2/input-data";
import { config, context, fixture } from "./f1-fixtures";

const ref = <K extends string>(record_type: K, id: string, version = "1") => ({ record_type, id, version });
const domain = "integration_interface_system";
const business = "business_requirement_scope_criticality";

type Options = {
  criticality?: string; degraded?: boolean; cause?: "F2" | "F4" | "UNKNOWN"; missingComponent?: boolean;
  badComponent?: boolean; unresolvedPath?: boolean; secondInteraction?: boolean; missingPath?: boolean; duplicate?: boolean; noPathReview?: boolean; joint?: boolean;
  topology?: Partial<Record<"architecture_viable" | "unmanageable_in_scope_confirmed" | "transactional_consistency"
    | "bounded_coordination_driver" | "cycle", string>>;
};
function make(options: Options = {}) {
  const f = fixture({}, true);
  f.facts.length = 0;
  const evidence = ref("Evidence", "source");
  const i = f.sign("IntegrationRequirement", "interaction", { source_system: "source", target_system: "target",
    purpose: "exchange", criticality: options.criticality ?? "MATERIAL" }, business);
  function cause(owner: "F2" | "F4" | "UNKNOWN") {
    const value = { statement: "Qualified cause", atomicity_status: "ATOMIC", primary_scoring_owner: owner,
      candidate_scoring_owners: ["F2"], confirmed_atomic_piece_refs: [], unresolved_residual_refs: [],
      affected_propositions: [{ criterion_id: "F2", proposition_ref: i.proof.proposition_ref,
        relation: owner === "F4" ? "LINKED_CONSEQUENCE" : "PRIMARY_SCORING_EFFECT", input_descriptor_ref: f2Descriptors.required }] };
    const result = f.sign("AtomicRootCause", "cause", value, owner === "F4" ? "legal_regulatory_mandatory" : domain,
      "APPLIES", "FACT", captureInputData(value).sha256);
    f.records.push({ ref: result.ref, context_ref: context.ref, details: value,
      proposition_ref: result.proof.proposition_ref, confirmation_ref: result.proof.confirmation_ref,
      qualification_ref: result.proof.qualification_ref, evidence_refs: [evidence] });
    return result.ref;
  }
  const ownCause = options.degraded || options.noPathReview ? cause(options.cause ?? "F2") : null;
  const member = ref("IntegrationPath", "joint-resource");
  const pathValue = {
    interaction_ref: i.ref, role: options.degraded ? "DEGRADED_PATH" : "PRIMARY_PATH", selection: true,
    service: options.degraded ? "DEGRADED" : "FULL", technical_mechanism_status: "AVAILABLE", viability: options.unresolvedPath ? "UNKNOWN" : "TRUE",
    degradation_cause_ref: options.degraded ? ownCause : null,
    joint_required_member_refs: options.joint ? [member] : [],
    interface_standardization_level: f.sign("F2Interface", "interface", "STANDARD_DOCUMENTED", domain),
    format_compatibility_level: f.sign("F2Format", "format", "COMPATIBLE", domain),
    adapter_complexity_level: options.missingComponent ? null : f.sign("F2Adapter", "adapter", options.badComponent ? "NO_VIABLE_ADAPTER" : "NONE", domain),
    exchange_reliability_level: f.sign("F2Reliability", "reliability", "PROVEN_FOR_REQUIRED_MODE", domain),
  };
  const primary = f.sign("IntegrationPath", "effective", pathValue, domain);
  const paths = options.missingPath ? [] : [primary];
  if (options.duplicate) paths.push(f.sign("IntegrationPath", "duplicate", pathValue, domain));
  if (options.joint) paths.push(f.sign("IntegrationPath", member.id,
    { ...pathValue, role: "ALTERNATIVE_FULL_PATH", selection: false, joint_required_member_refs: [] }, domain));
    const second = options.secondInteraction ? f.sign("IntegrationRequirement", "second",
    { ...i.value, source_system: "other", target_system: "other-target" }, business) : null;
  if (second) paths.push(f.sign("IntegrationPath", "second-path", { ...pathValue, interaction_ref: second.ref }, domain));
  const included = options.criticality === "OPTIONAL" ? [] : [i.ref, ...(second ? [second.ref] : [])];
  const topology = f.sign("F2TopologyDrivers", "topology", {
    unmanageable_in_scope_confirmed: "FALSE", architecture_viable: "TRUE", transactional_consistency: "FALSE",
    cross_failure_coordination: "FALSE", central_orchestration: "FALSE", cycle: "FALSE",
    bounded_coordination_driver: "FALSE", independent_interaction_refs: included, ...options.topology,
  }, domain);
  const reviews = options.noPathReview ? [f.sign("F2AlternativeReview", "review", {
    interaction_ref: i.ref, scope_ref: context.scope_ref, search_boundaries: "current scope",
    reviewed_classes: ["full", "substitute"], admissible_options: options.degraded && !options.missingPath ? [{
      path_ref: primary.ref, service: "DEGRADED", viability: "TRUE", preserves_scope: "TRUE", rationale: "Partial service only",
    }] : [],
    inclusion_exclusion_rationales: ["All eligible options ruled out by technical evidence"],
    evidence_dispositions: [{ evidence_ref: evidence, rationale: "Captured negative result" }],
    completeness: "COMPLETE", preserves_current_hypothesis_scope: "TRUE",
    no_viable_full_path: f.sign("F2NoViableFullPath", "full", "TRUE", domain),
    no_viable_degraded_path: f.sign("F2NoViableDegradedPath", "degraded", "TRUE", domain),
    no_viable_substitute: f.sign("F2NoViableSubstitute", "substitute", "TRUE", domain), own_cause_ref: ownCause,
  }, domain)] : [];
  const arch = f.sign("F2Architecture", "architecture", { hypothesis_ref: context.hypothesis_ref,
    scope_ref: context.scope_ref, interaction_refs: included, effective_path_refs: paths.filter(p => p.value.selection).map(p => p.ref),
    topology, reviews }, domain);
  const inputs = [
    [f2Descriptors.required, f.sign("F2Requirements", "requirements", { items: second ? [i, second] : [i], completeness: "COMPLETE", completeness_evidence_refs: [evidence] }, business)],
    [f2Descriptors.paths, f.sign("F2Paths", "paths", { items: paths, completeness: "COMPLETE", completeness_evidence_refs: [evidence] }, domain)],
    [f2Descriptors.architecture, f.sign("F2SelectedArchitecture", "architecture-set", { items: [arch], completeness: "COMPLETE", completeness_evidence_refs: [evidence] }, domain)],
  ] as const;
  function bind(descriptor?: string) {
    f.facts.length = 0;
    f.facts.push(f.wrap("REQUIRED", "#/criteria/F2/inputs/integration_requirement_status"));
    for (const [pointer, value] of inputs) f.facts.push(f.wrap(pointer === descriptor ? { ...value, extra: true } : value, pointer));
    const request = f.request();
    const input = request.input_snapshot;
    const bound = bindAssessmentV2({ ...request, input_snapshot_sha256: assessmentSnapshotHash(input) }, config);
    if (!bound.ok) throw new Error(bound.code);
    return bound.bound;
  }
  return { bind, pathCollection: inputs[1][1] };
}
const run = (options?: Options) => make(options).bind().evaluateF2Inputs("INTERVIEW_SCORE");
const output = (result: ReturnType<typeof run>, id: string) => result.producers.find(item => item.rule_id === id)?.value;
describe("C1 F2 from captured facts through the binder", () => {
  it.each(["proof", "value"])("rejects a rewritten nested interface missing %s during requalification", missing => {
    const f = make();
    const request = f.bind().request;
    const original = request.input_snapshot;
    const versions = { ...original.versions, input_contract_version: "registry.scoring-v2.input.v1" };
    const legacy = { ...original, versions };
    const source = { ...request, expected_versions: versions, input_snapshot: legacy, input_snapshot_sha256: assessmentSnapshotHash(legacy) };
    const collection = structuredClone(f.pathCollection);
    const path = collection.value.items[0];
    collection.ref.version = path.ref.version = "2";
    Reflect.deleteProperty(path.value.interface_standardization_level, missing);
    const fact = original.facts.find(entry => typeof entry === "object" && entry !== null
      && "descriptor_ref" in entry && entry.descriptor_ref === f2Descriptors.paths);
    if (!fact || typeof fact !== "object") throw new Error("Missing path fixture");
    const target = { ...original, ref: ref("InputSnapshot", "input", "2"),
      facts: [{ ...fact, ref: ref("Fact", f2Descriptors.paths, "2"), value: collection }] };
    expect(requalifyAssessmentInputV1(source, { ...request, request_id: "new", input_snapshot_ref: target.ref,
      proposed_snapshot_identity: ref("AxisSnapshot", "result", "2"), input_snapshot: target,
      input_snapshot_sha256: assessmentSnapshotHash(target) }, config)).toEqual({ ok: false, code: "REQUALIFICATION_IDENTITY_MISMATCH" });
  });
  it.each(Object.values(f2Descriptors))("accepts and rejects the closed shape at %s", pointer => {
    expect(make().bind().evaluateFactInput(pointer, "INTERVIEW_SCORE").value).not.toBeNull();
    expect(make().bind(pointer).evaluateFactInput(pointer, "INTERVIEW_SCORE").value).toBeNull();
  });
  it("computes a full path with all four components and wires topology", () => {
    const result = run();
    expect(output(result, "F2_INTERACTIONS_MIN_v2.0")).toBe(5);
    expect(result.consumer_bindings.interactions[0].component_scores).toEqual([5, 5, 5, 5]);
    expect(result.consumer_manifest.find(item => item.selector === "integration_topology_complexity")?.producer_refs)
      .toEqual(["#/derivations/rules/DERIVE_F2_TOPOLOGY_v2.0"]);
  });
  it("treats an explicit joint path as one selected path", () => expect(output(run({ joint: true }), "F2_INTERACTIONS_MIN_v2.0")).toBe(5));
  it.each([["F2", 2], ["F4", 5], ["UNKNOWN", null]] as const)("limits a degraded path owned by %s to %s", (cause, rating) => {
    expect(output(run({ degraded: true, cause }), "F2_INTERACTIONS_MIN_v2.0")).toBe(rating);
  });
  it.each([{ missingComponent: true }, { badComponent: true }, { duplicate: true }, { missingPath: true },
    { criticality: "UNKNOWN" }, { criticality: "OPTIONAL" }])("leaves unresolved or inconsistent input unscored %j", option => {
    expect(output(run(option), "F2_INTERACTIONS_MIN_v2.0")).toBeNull();
  });
  it("allows a confirmed CRITICAL no-path branch without fictional components", () => {
    const result = run({ missingPath: true, noPathReview: true, criticality: "CRITICAL" });
    expect(output(result, "F2_CRITICAL_NO_MECHANISM_v2.0")).toEqual([1]);
    expect(output(result, "F2_INTERACTIONS_MIN_v2.0")).toBe(1);
    expect(run({ missingPath: true, noPathReview: true }).reasons).toContain("INCONSISTENT_INTERACTION_CRITICALITY");
  });
  it.each([
    [{ unmanageable_in_scope_confirmed: "TRUE", cycle: "UNKNOWN" }, "UNMANAGEABLE_IN_CURRENT_SCOPE", 1],
    [{ transactional_consistency: "TRUE" }, "COMPLEX_ORCHESTRATION", 2],
    [{ cycle: "TRUE" }, "COMPLEX_ORCHESTRATION", 2],
    [{ bounded_coordination_driver: "TRUE" }, "COORDINATED_MULTI_SYSTEM", 3],
    [{}, "SIMPLE", 5],
    [{ cycle: "UNKNOWN" }, null, null],
  ] as const)("matches ordered topology %j", (topology, level, score) => {
    const result = run({ topology });
    expect(output(result, "DERIVE_F2_TOPOLOGY_v2.0")).toBe(level);
    expect(output(result, "F2_INTERACTIONS_MIN_v2.0")).toBe(score);
  });
  it("verifies exact producer output and dependency closure against the captured snapshot", () => {
    const result = run();
    const candidate = { rule_id: "DERIVE_F2_TOPOLOGY_v2.0", rule_version: "2.0", value: "SIMPLE",
      input_snapshot_ref: result.input_snapshot_ref, input_snapshot_sha256: result.input_snapshot_sha256,
      config_sha256: result.config_sha256, context_ref: result.context_ref, dependency_closure: result.dependency_closure };
    expect(result.verifyDerived(candidate)).toBe(true);
    expect(result.verifyDerived({ ...candidate, value: "COMPLEX_ORCHESTRATION" })).toBe(false);
    expect(result.verifyDerived({ ...candidate, dependency_closure: [] })).toBe(false);
    expect(result.verifyDerived({ ...candidate, dependency_closure: [...candidate.dependency_closure, candidate.dependency_closure[0]] })).toBe(false);
    expect(result.verifyDerived({ ...candidate, input_snapshot_sha256: "0".repeat(64) })).toBe(false);
    expect(result.dependency_closure.map(ref => ref.record_type)).toEqual(expect.arrayContaining(["Fact", "AuthorityGrant", "ConfirmationRecord", "EvidenceQualification", "IntegrationPath"]));
  });
});

it("recognizes several qualified independent interactions without coordination", () => {
  const result = run({ secondInteraction: true });
  expect(output(result, "DERIVE_F2_TOPOLOGY_v2.0")).toBe("LIMITED_MULTI_SYSTEM");
  expect(output(result, "F2_INTERACTIONS_MIN_v2.0")).toBe(4);
});
it("keeps UNKNOWN selected-path viability from triggering the adverse critical branch", () => {
  const result = run({ criticality: "CRITICAL", unresolvedPath: true, noPathReview: true });
  expect(output(result, "F2_CRITICAL_NO_MECHANISM_v2.0")).toEqual([null]);
  expect(output(result, "F2_INTERACTIONS_MIN_v2.0")).toBeNull();
});

it("does not count partial service as a full CRITICAL substitute", () => {
  expect(output(run({ criticality: "CRITICAL", degraded: true, noPathReview: true }), "F2_CRITICAL_NO_MECHANISM_v2.0")).toEqual([1]);
});

it("C2 V2I-B01 F2 confirms the reviewed own technical failure", () => {
  const result = evaluateV2(make({ criticality: "CRITICAL", missingPath: true, noPathReview: true }).bind().request, config);
  if (!result.ok || result.mode !== "FEASIBILITY") throw new Error("Expected a FEASIBILITY result");
  expect(result.blockers).toMatchObject([{ type: "CRITICAL_INTEGRATION_UNAVAILABLE", status: "CONFIRMED" }]);
});
