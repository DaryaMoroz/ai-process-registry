import { describe, expect, it } from "vitest";
import { assessmentSnapshotHash, bindAssessmentV2 } from "../../src/server/scoring-v2/binder";
import { dimensions, f3Descriptors, type F3Component } from "../../src/server/scoring-v2/f3-inputs";
import { captureInputData } from "../../src/server/scoring-v2/input-data";
import { evaluateV2 } from "../../src/server/scoring-v2/rule-engine";
import { config, context, fixture } from "./f1-fixtures";

const ref = <K extends string>(record_type: K, id: string, version = "1") => ({ record_type, id, version });
const domain = "technical_maturity_validation";
const business = "business_requirement_scope_criticality";
const validation = "DERIVE_F3_TARGET_VALIDATION_v2.0";
const requirement = "DERIVE_F3_VALIDATION_REQUIREMENT_v2.0";
const solution = "F3_SOLUTION_MIN_v2.0";
type Options = {
  states?: string[]; maturity?: string; incomplete?: boolean; noCoverage?: boolean; noCriteria?: boolean;
  approach?: boolean; defined?: boolean; comparability?: string; excluded?: boolean; wrongExclusion?: boolean;
  remediation?: string; foreign?: boolean; invalidTest?: boolean; uncertainty?: string[];
  noProofOfNone?: boolean; contradiction?: boolean; revisionMismatch?: boolean; bounded?: boolean;
  incompleteUncertainty?: boolean; bothNoneAndUncertainty?: boolean; supporting?: "TRUE" | "FALSE" | "UNKNOWN";
  alternative?: "complete" | "viable" | "wrong-scope";
};
function make(options: Options = {}) {
  const f = fixture({}, false, true);
  f.facts.length = 0;
  const evidence = ref("Evidence", "source");
  const caps = [f.sign("TechnicalCapability", "required", { purpose: "perform capability",
    success_condition: "passes test", criticality: "CRITICAL", scope_ref: context.scope_ref,
    hypothesis_ref: options.revisionMismatch ? ref("Hypothesis", context.hypothesis_ref.id, "2") : context.hypothesis_ref }, business)];
  const cap = caps[0];
  const compRef = ref("TechnicalComponent", "selected");
  const compare = dimensions.map((dimension, index) => {
    const state = index === 0 ? options.excluded ? "CONFIRMED_NOT_APPLICABLE" : options.comparability ?? "MATCH" : "MATCH";
    return f.sign("F3ComparabilityDimension", dimension, { dimension, state,
      addressed_evidence_refs: state === "MATERIAL_DIFFERENCE_ADDRESSED" ? [evidence] : null }, domain,
    state === "CONFIRMED_NOT_APPLICABLE" && !options.wrongExclusion ? "CONFIRMED_NOT_APPLICABLE" : "APPLIES", "F3_COMPARABILITY_DIMENSION");
  });
  const maturity = f.sign("F3Maturity", "maturity", options.maturity ?? "STANDARD_PROVEN", domain);
  const component = f.sign("TechnicalComponent", compRef.id, {
    purpose: "implementation", criticality: "MATERIAL", main_technical_interaction_logic: "Selected bounded technical approach",
    capability_bindings: [{ capability_ref: cap.ref, role: options.noCoverage ? "ALTERNATIVE_NOT_SELECTED" : "PRIMARY",
      supporting_mandatory: null }], maturity, comparability: compare,
  }, domain);
  const components: F3Component[] = [component as F3Component];
  if (options.supporting) components.push(f.sign("TechnicalComponent", "support", {
    ...component.value, capability_bindings: [{ capability_ref: cap.ref, role: "SUPPORTING",
      supporting_mandatory: f.sign("F3SupportingMandatory", "support", options.supporting, domain) }],
  }, domain) as F3Component);
  const states = options.states ?? ["TARGET_PASSED"];
  let commonProposition: ReturnType<typeof ref<"Proposition">> | undefined;
  const criteria = options.noCriteria ? [] : states.map((state, index) => {
    const subject = f.sign("TestSubject", "subject-" + index, "technical test subject", domain).proof.proposition_ref;
    commonProposition ??= subject;
    const tested = options.contradiction ? commonProposition : subject;
    let extra = {};
    if (state === "CONFIRMED_FAILED") {
      const details = { statement: "Qualified technical cause", atomicity_status: "ATOMIC",
        primary_scoring_owner: options.foreign ? "F4" : "F3", candidate_scoring_owners: ["F3"],
        confirmed_atomic_piece_refs: [], unresolved_residual_refs: [],
        affected_propositions: [{ criterion_id: "F3", proposition_ref: tested,
          relation: options.foreign ? "LINKED_CONSEQUENCE" : "PRIMARY_SCORING_EFFECT", input_descriptor_ref: f3Descriptors.criteria }] };
      const cause = f.sign("AtomicRootCause", "cause-" + index, details,
        options.foreign ? "legal_regulatory_mandatory" : domain, "APPLIES", "FACT", captureInputData(details).sha256);
      f.records.push({ ref: cause.ref, context_ref: context.ref, details, proposition_ref: cause.proof.proposition_ref,
        confirmation_ref: cause.proof.confirmation_ref, qualification_ref: cause.proof.qualification_ref, evidence_refs: [evidence] });
      const status = options.remediation ?? "NO_BOUNDED_REMEDIATION_IDENTIFIED_CONFIRMED";
      extra = { valid_test_analysis: f.sign("F3ValidTestAnalysis", "analysis-" + index, options.invalidTest ? "FALSE" : "TRUE", domain),
        cause_ref: cause.ref, remediation: f.sign("F3Remediation", "remediation-" + index,
          { status, assessed_bounds: "qualified bounded analysis", can_satisfy_selected_approach: status === "BOUNDED_REMEDIATION_AVAILABLE" ? "TRUE"
            : status === "UNKNOWN" ? "UNKNOWN" : "FALSE" }, domain) };
    }
    return f.sign("TechnicalSuccessCriterion", "criterion-" + index, {
      component_ref: compRef, capability_ref: cap.ref, tested_proposition: tested, state,
      target_condition: "target", acceptance_condition: "accept", test_method: "captured method",
      bounded_method: options.bounded === false ? null : "bounded method",
      valid_test_analysis: null, cause_ref: null, remediation: null, ...extra,
    }, domain);
  });
  const items = (options.uncertainty ?? []).map((level, index) => f.sign("F3RemainingUncertainty", "uncertainty-" + index, {
    capability_ref: cap.ref, component_ref: compRef, scope_ref: context.scope_ref, tested_uncertainty: "bounded question",
    success_criteria: criteria.slice(0, 1).map(item => item.ref), level,
  }, domain));
  const noMaterial = f.sign("F3NoMaterialUncertainty", "none", { component_ref: compRef, scope_ref: context.scope_ref }, domain);
  const inputs = [
    [f3Descriptors.capabilities, f.sign("F3Capabilities", "capabilities",
      { items: caps, completeness: options.incomplete ? "INCOMPLETE" : "COMPLETE", completeness_evidence_refs: [evidence] }, business)],
    [f3Descriptors.components, f.sign("F3Components", "components", { items: components, completeness: "COMPLETE", completeness_evidence_refs: [evidence] }, domain)],
    [f3Descriptors.criteria, f.sign("F3Criteria", "criteria", { items: criteria, completeness: "COMPLETE", completeness_evidence_refs: [evidence] }, domain)],
    [f3Descriptors.uncertainties, f.sign("F3Uncertainties", "uncertainties", { items,
      completeness: options.incompleteUncertainty ? "INCOMPLETE" : "COMPLETE", completeness_evidence_refs: [evidence],
      confirmed_no_remaining_material_uncertainty: options.bothNoneAndUncertainty || !items.length && !options.noProofOfNone ? [noMaterial] : [] }, domain)],
  ] as const;
  return { bind(invalid?: string, reverse = false) {
    f.facts.length = 0;
    f.facts.push(f.wrap("REQUIRED", "#/criteria/F3/inputs/technical_solution_requirement_status"),
      f.wrap(options.approach ?? true, "#/criteria/F3/inputs/solution_approach_defined"),
      f.wrap(options.defined ?? true, "#/criteria/F3/inputs/technical_success_criteria_defined"));
    for (const [pointer, value] of inputs) f.facts.push(f.wrap(pointer === invalid ? { ...value, extra: true } : value, pointer));
    const reviews = options.alternative ? [f.sign("AlternativeReview", "tech-alt", {
      subject_ref: cap.ref, scope: options.alternative === "wrong-scope" ? ref("AssessmentScope", "other") : context.scope_ref,
      search_boundaries: "All bounded approaches", reviewed_classes: ["Independent candidate"],
      admissible_options: [{ option_ref: ref("TechnicalApproach", "other"), viable: options.alternative === "viable" ? "TRUE" : "FALSE",
        rationale: "Checked against the capability acceptance condition", evidence_refs: [evidence] }],
      inclusion_exclusion_rationales: ["Covered the accepted technical search boundaries"],
      evidence_dispositions: [{ evidence_ref: evidence, rationale: "Current and exact" }],
      completeness: options.alternative === "viable" ? "INCOMPLETE" : "COMPLETE",
      completeness_confirmation_ref: ref("ConfirmationRecord", "tech-alt-" +
        f.records.filter(item => (item.ref as { record_type: string }).record_type === "ExactAttestation").length),
      preserves_hypothesis_and_scope: "TRUE",
    }, domain)] : [];
    const request = f.request();
    const snapshot = options.alternative ? { ...request.input_snapshot, f3_alternative_reviews: reviews } : request.input_snapshot;
    const input = reverse ? { ...snapshot, facts: [...request.input_snapshot.facts].reverse(),
      authority_records: [...request.input_snapshot.authority_records].reverse() } : snapshot;
    const result = bindAssessmentV2({ ...request, input_snapshot: input, input_snapshot_sha256: assessmentSnapshotHash(input) }, config);
    if (!result.ok) throw new Error(result.code);
    return result.bound;
  } };
}
const run = (options?: Options) => make(options).bind().evaluateF3Inputs("INTERVIEW_SCORE");
const output = (result: ReturnType<typeof run>, id: string) => result.producers.find(item => item.rule_id === id)?.value;

it.each([
  ["complete", "CONFIRMED"], ["viable", "CONFIRMED_ABSENT"], ["wrong-scope", "UNKNOWN"], [undefined, "UNKNOWN"],
] as const)("C2 F3 qualifies the independent alternative review %s", (alternative, status) => {
  const result = evaluateV2(make({ states: ["CONFIRMED_FAILED"], maturity: "UNKNOWN", alternative }).bind().request, config);
  if (!result.ok || result.mode !== "FEASIBILITY") throw new Error("Expected a FEASIBILITY result");
  expect(result.criteria.find(item => item.criterion_id === "F3")?.score).toBeNull();
  expect(result.blockers).toMatchObject([{ type: "NO_TECHNICALLY_VIABLE_APPROACH", status }]);
});

it("C2 V2I-B06 does not treat R&D and a numeric 1 as technical impossibility", () => {
  const result = evaluateV2(make({ uncertainty: ["R_AND_D"] }).bind().request, config);
  if (!result.ok || result.mode !== "FEASIBILITY") throw new Error("Expected a FEASIBILITY result");
  expect(result.criteria[2].score).toBe(1);
  expect(result.blockers).toMatchObject([{ type: "NO_TECHNICALLY_VIABLE_APPROACH", status: "UNKNOWN" }]);
});

describe("C1-F3 via bindAssessmentV2", () => {
  it.each(Object.values(f3Descriptors))("qualifies and rejects a malformed record at %s", descriptor => {
    expect(make().bind().evaluateFactInput(descriptor, "INTERVIEW_SCORE").value).not.toBeNull();
    expect(make().bind(descriptor).evaluateFactInput(descriptor, "INTERVIEW_SCORE").value).toBeNull();
    expect(output(make().bind(descriptor).evaluateF3Inputs("INTERVIEW_SCORE"), solution)).toBeNull();
  });
  it.each([
    [["TARGET_PASSED"], "VALIDATED_IN_TARGET_CONTEXT", 5],
    [["TARGET_PASSED", "COMPARABLE_PASSED"], "VALIDATED_IN_COMPARABLE_CONTEXT", 4],
    [["TARGET_PASSED", "NOT_YET_VALIDATED_BUT_TESTABLE"], "PARTIALLY_VALIDATED", 3],
    [["NOT_YET_VALIDATED_BUT_TESTABLE"], "NOT_VALIDATED_BUT_TESTABLE", 2],
    [["CONFIRMED_FAILED", "UNKNOWN"], "CONFIRMED_NOT_VIABLE", 1],
  ] as const)("computes target validation with %j", (states, level, expected) => {
    const result = run({ states: [...states] });
    expect(output(result, validation)).toEqual([level]);
    expect(output(result, solution)).toBe(expected);
  });
  it.each([{ incomplete: true }, { noCoverage: true }, { noCriteria: true }, { approach: false }, { defined: false }, { revisionMismatch: true }])(
    "requires complete evidence and an applicable selected approach %j", options => expect(output(run(options), solution)).toBeNull());
  it.each([{ invalidTest: true }, { remediation: "UNKNOWN" }, { remediation: "BOUNDED_REMEDIATION_AVAILABLE" }, { foreign: true }])(
    "does not infer a negative outcome without strengthened proof %j", options => {
      expect(output(run({ ...options, states: ["CONFIRMED_FAILED"] }), validation)).toEqual([null]);
    });
  it("requires explicit comparability evidence and a qualified exclusion", () => {
    const positive = { states: ["COMPARABLE_PASSED"], maturity: "PROVEN_IN_COMPARABLE_CONTEXT" };
    expect(output(run({ ...positive, comparability: "MATERIAL_DIFFERENCE_ADDRESSED" }), solution)).toBe(4);
    expect(output(run({ ...positive, excluded: true }), solution)).toBe(4);
    expect(output(run({ ...positive, excluded: true, wrongExclusion: true }), solution)).toBeNull();
    expect(output(run({ ...positive, comparability: "MATERIAL_DIFFERENCE_UNRESOLVED" }), solution)).toBeNull();
  });
  it("requires a bounded test method for the testable result", () => {
    expect(output(run({ states: ["NOT_YET_VALIDATED_BUT_TESTABLE"], bounded: false }), validation)).toEqual([null]);
  });
  it("does not let a conclusive failure bypass unknown maturity or validation requirement", () => {
    const result = run({ states: ["CONFIRMED_FAILED", "UNKNOWN"], maturity: "UNKNOWN", noProofOfNone: true });
    expect(output(result, validation)).toEqual(["CONFIRMED_NOT_VIABLE"]);
    expect(output(result, solution)).toBeNull();
  });
  it.each([["CONFIRMATORY_TEST", 4], ["BOUNDED_POC", 3], ["CRITICAL_POC", 2], ["R_AND_D", 1]] as const)(
    "uses the weakest remaining uncertainty %s", (level, expected) => {
      const result = run({ uncertainty: ["CONFIRMATORY_TEST", level] });
      expect(output(result, requirement)).toEqual([level]);
      expect(output(result, solution)).toBe(expected);
    });
  it.each([{ uncertainty: ["R_AND_D", "UNKNOWN"] }, { noProofOfNone: true }, { incompleteUncertainty: true }])(
    "preserves mandatory unknown uncertainty even with a known 1 %j", options => expect(output(run(options), solution)).toBeNull());
  it("keeps positive NONE separate from qualified proposition-level contradictions", () => {
    expect(output(run({ states: ["CONFIRMED_FAILED"] }), requirement)).toEqual(["NONE"]);
    expect(run({ states: ["TARGET_PASSED", "CONFIRMED_FAILED"], contradiction: true }).reasons).toContain("INCONSISTENT_TECHNICAL_EVIDENCE_STATE");
    expect(output(run({ uncertainty: ["R_AND_D"], bothNoneAndUncertainty: true }), solution)).toBeNull();
  });
  it("selects supporting components only with qualified mandatory evidence", () => {
    expect(run({ supporting: "FALSE" }).trace.selected_components).toHaveLength(1);
    expect(run({ supporting: "TRUE" }).trace.selected_components).toHaveLength(2);
    expect(output(run({ supporting: "UNKNOWN" }), solution)).toBeNull();
  });
  it("binds the two Derived outputs to their registered consumers and exact snapshot closure", () => {
    const result = run();
    for (const [rule, value, selector] of [[validation, "VALIDATED_IN_TARGET_CONTEXT", "target_condition_validation_level"],
      [requirement, "NONE", "validation_requirement_level"]] as const) {
      expect(result.consumer_manifest.find(item => item.selector === selector)?.producer_refs).toEqual(["#/derivations/rules/" + rule]);
      const claim = { rule_id: rule, rule_version: "2.0", value: [value], config_sha256: result.config_sha256,
        context_ref: result.context_ref, input_snapshot_ref: result.input_snapshot_ref,
        input_snapshot_sha256: result.input_snapshot_sha256, evaluation_stage: result.evaluation_stage,
        assessment_time: result.assessment_time, dependency_closure: result.dependency_closure };
      expect(result.verifyDerived(claim)).toBe(true);
      expect(result.verifyDerived({ ...claim, value: ["UNKNOWN"] })).toBe(false);
      expect(result.verifyDerived({ ...claim, dependency_closure: claim.dependency_closure.slice(1) })).toBe(false);
      expect(result.verifyDerived({ ...claim, input_snapshot_sha256: "0".repeat(64) })).toBe(false);
      expect(result.verifyDerived({ ...claim, evaluation_stage: "VERIFIED_SCORE" })).toBe(false);
      expect(result.verifyDerived({ ...claim, assessment_time: "2026-11-27T12:00:00+03:00" })).toBe(false);
    }
    expect(result.dependency_closure.map(item => item.record_type)).toEqual(expect.arrayContaining(
      ["Fact", "TechnicalComponent", "AuthorityGrant", "EvidenceQualification", "Proposition", "ConfirmationRecord"]));
    expect(JSON.stringify(result)).toBe(JSON.stringify(make().bind(undefined, true).evaluateF3Inputs("INTERVIEW_SCORE")));
  });
});

it("does not let a component scored 1 replace a mandatory unknown supporting component", () => {
  const result = run({ states: ["CONFIRMED_FAILED"], supporting: "TRUE" });
  expect(output(result, "F3_COMPONENT_MIN_v2.0")).toEqual(expect.arrayContaining([1, null]));
  expect(output(result, solution)).toBeNull();
});
it.each([
  ["STANDARD_PROVEN", 5], ["PROVEN_IN_COMPARABLE_CONTEXT", 4], ["ESTABLISHED_REQUIRING_MATERIAL_ADAPTATION", 3],
  ["EXPERIMENTAL_BUT_TECHNICALLY_GROUNDED", 2], ["RESEARCH_GRADE_OR_NO_ESTABLISHED_METHOD", 1], ["UNKNOWN", null],
] as const)("uses the pinned maturity mapping %s", (maturity, expected) => {
  expect(output(run({ maturity }), "F3_PATTERN_MATURITY_v2.0")).toEqual([expected]);
  expect(output(run({ maturity }), solution)).toBe(expected);
});
