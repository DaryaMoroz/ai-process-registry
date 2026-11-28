
import { describe, expect, it } from "vitest";
import { assessmentSnapshotHash, bindAssessmentV2 } from "../../src/server/scoring-v2/binder";
import { f5Descriptors, f5Domains, proxyDimensions } from "../../src/server/scoring-v2/f5-inputs";
import { captureInputData } from "../../src/server/scoring-v2/input-data";
import { evaluateAxisPairV2, evaluateScoringRulesV2, evaluateV2 } from "../../src/server/scoring-v2/rule-engine";
import { config, context, fixture } from "./f1-fixtures";

const ref = <K extends string>(record_type: K, id: string, version = "1") => ({ record_type, id, version });
const evidence = ref("Evidence", "source");
const scope = { hypothesis_ref: context.hypothesis_ref, scope_ref: context.scope_ref, population: context.population, case_unit: context.case_unit };
const pre = { from: "2026-01-01T00:00:00Z", until: "2026-07-01T00:00:00Z" };
const post = { from: "2026-08-01T00:00:00Z", until: "2026-11-01T00:00:00Z" };
const time = "2026-11-26T12:00:00+03:00";
const stage = "INTERVIEW_SCORE";
const rule = (name: string) => "F5_" + name + "_v2.0";
type Options = {
  roles?: string[]; undefinedEffect?: number; incomplete?: boolean; badScope?: boolean; selection?: string;
  malformed?: string; freeze?: string; joint?: boolean; shared?: boolean; incompleteShared?: boolean;
  sources?: string[]; method?: string; foreignSource?: boolean; missingUnavailabilityProof?: boolean;
  proxy?: string; exposure?: string; baseline?: string; baselineGap?: string; collectableGap?: string;
  attributionUnknown?: boolean; comparisonMismatch?: boolean; conflictingSource?: boolean; noIndicatorUnknownFit?: boolean;
  alternatives?: "complete" | "missing-proof" | "foreign-cause" | "wrong-scope" | "incomplete-viable" | "viability-conflict";
  reverseAlternatives?: boolean;
};

function make(options: Options = {}) {
  const f = fixture({}, false, false, false, true);
  f.facts.length = 0;
  const effects = (options.roles ?? ["PRIMARY"]).map((role, index) => f.sign("ExpectedEffect", "effect-" + index, {
    effect_id: "effect-" + index, role, defined_outcome_change: "Reduce avoidable rework in selected cases",
    scope_link: index === 0 && options.badScope ? ref("AssessmentScope", scope.scope_ref.id, "2") : scope.scope_ref,
    hypothesis_ref: scope.hypothesis_ref, expected_effect_defined: options.undefinedEffect === index ? "UNKNOWN" : true,
  }, f5Domains.effect));
  const formal = effects.filter(item => item.value.role !== "SECONDARY_CONTEXT");
  const designs = formal.flatMap((effect, effectIndex) => {
    const key = effect.ref.id;
    const indicatorRefs = Array.from({ length: options.joint ? 2 : 1 }, (_, index) => ref("F5Indicator", key + "-indicator-" + index));
    const baselineStatus = options.baseline ?? "AVAILABLE_AND_COMPATIBLE";
    const exposureState = options.exposure ?? "NOT_STARTED";
    const exposure = f.sign("F5Exposure", key, { context: scope, effect_ref: effect.ref, state: exposureState,
      start_time: exposureState === "STARTED" ? "2026-07-01T00:00:00Z" : null }, f5Domains.source);
    const attributions = (options.shared ? indicatorRefs.slice(0, 1) : indicatorRefs).map((indicator, index) =>
      f.sign("F5Attribution", key + "-attribution-" + index, {
        context: scope, effect_ref: effect.ref, indicator_refs: options.shared && !options.incompleteShared ? indicatorRefs : [indicator],
        effect_attribution_level: "ATTRIBUTABLE_WITH_CONTROLS", intervention_effect_link: "Bound intervention",
        material_confounder_review: "Seasonality and mix examined", controls: "Matched groups",
        material_confounders_resolved_for_classification: options.attributionUnknown ? "UNKNOWN" : "TRUE",
        level_justification: "Known adjustment set", own_cause_ref: null,
      }, f5Domains.design));
    const baselines = indicatorRefs.map((pointer, index) => f.sign("F5Baseline", key + "-baseline-" + index, {
      context: scope, indicator_ref: pointer, baseline_status: baselineStatus,
      source: options.baselineGap === "source" ? null : evidence, method: "Historical case extraction",
      period: options.baselineGap === "post" ? post : pre, units: "cases",
      responsible_source_owner: options.baselineGap === "owner" ? null : "Data steward",
      observed: baselineStatus === "COLLECTABLE_BEFORE_CHANGE_CONFIRMED" ? "FALSE" : "TRUE",
      confirmed_ability_to_collect_before_process_change: "TRUE", minor_alignment: null,
      reconstruction: baselineStatus === "PARTIAL_WITH_VALID_RECONSTRUCTION" ? {
        source_window: post, method: "Reconstruct from versioned history", assumptions: "Historical events retained",
        validation_reconciliation: "Reconciled to source", scope_population_fit: "TRUE",
      } : null, confirmed_proxy_fitness: null, positive_impossibility: null, own_cause_ref: null,
    }, f5Domains.source));
    const methods = indicatorRefs.map((pointer, index) => f.sign("F5Method", key + "-method-" + index, {
      indicator_ref: pointer, own_cause_ref: null, method_definition: "Repeatable observer protocol", level_justification: "Protocol evidence",
      measurement_method_status: options.method ?? (effectIndex > 0 ? "WEAKLY_REPRODUCIBLE_OR_INDIRECT"
        : index > 0 ? "DEFINED_WITH_MATERIAL_LIMITATIONS" : "REPRODUCIBLE_AND_VALIDATED"),
    }, f5Domains.design));
    const comparisons = indicatorRefs.map((pointer, index) => f.sign("F5Comparability", key + "-comparison-" + index, {
      indicator_ref: pointer, before_after_comparability_level: "DIRECTLY_COMPARABLE", indicator_definition: "Audited cases",
      units: options.comparisonMismatch ? "minutes" : "cases", context: scope,
      baseline_window: options.baselineGap === "post" ? post : pre,
      post_exposure_window: post, changed_case_mix: "Stable inclusion criteria", adjustments: "No changes recorded",
      residual_comparability: "Definition and units held fixed", own_cause_ref: null,
    }, f5Domains.design));
    const indicators = indicatorRefs.map((pointer, index) => {
      const proxy = options.proxy ? f.sign("F5ProxyQualification", key + "-proxy-" + index, {
        validated_relation: "TRUE", dimensions: proxyDimensions.map((dimension, n) => ({
          dimension, applicability: n === 0 ? options.proxy : "COMPARABLE",
          transfer_evidence: n === 0 && options.proxy === "MATERIAL_DIFFERENCE" ? evidence : null,
          limitations: n === 0 && options.proxy === "MATERIAL_DIFFERENCE" ? "Known bounded transfer" : null,
        })),
      }, f5Domains.design) : null;
      return f.sign("F5Indicator", pointer.id, {
        indicator_id: pointer.id, definition: "Audited cases", unit: "cases", effect_ref: effect.ref, effect_scope_population_case_unit: scope,
        indicator_evidence_type: options.noIndicatorUnknownFit ? "NO_SUITABLE_MEASUREMENT_INDICATOR"
          : proxy ? "VALIDATED_QUANTITATIVE_PROXY" : "DIRECT_QUANTITATIVE",
        effect_relation: "Measured rework counts directly", proxy, material_limitations: null, structured_qualitative_design: null,
        admissible_indicator_space_review: options.noIndicatorUnknownFit ? "All plausible indicators reviewed" : null, own_cause_ref: null,
        measurement_scope_fit: options.noIndicatorUnknownFit ? "UNKNOWN" : "DIRECT_FIT", coverage: "PROCESS_WIDE",
        covered_cases_and_exclusions: "Mapped to fixed scope", scope_adjustments: null, unaffected_cases_treatment: "Excluded unchanged cases",
        baseline: baselines[index].ref, method: methods[index].ref, comparison: comparisons[index].ref,
        attribution: attributions[options.shared ? 0 : index].ref,
      }, f5Domains.design);
    });
    const sourceSpecs = (options.sources ?? ["AVAILABLE", "COLLECTABLE", "SUPPORTING:UNKNOWN"]).map((entry, index) => {
      const [role, status] = entry.includes(":") ? entry.split(":") : ["REQUIRED", entry];
      const sourceId = key + "-source-" + (options.conflictingSource ? 0 : index);
      const cause = options.foreignSource ? ref("AtomicRootCause", sourceId) : null;
      const item = f.sign("F5MeasurementSource", sourceId, {
        role, status, source_ref: evidence, context: scope, collection_method: "Verified retrieval method",
        confirmed_ability: "TRUE", owner: options.collectableGap ? null : "Data steward", period: pre, units: "cases",
        design_fitness: "TRUE", limitations: "Partial historical coverage",
        positive_unavailability: options.missingUnavailabilityProof ? null : "Access audit confirms unavailability",
        own_cause_ref: cause,
      }, f5Domains.source);
      if (cause) {
        const details = { statement: "Access constraint", atomicity_status: "ATOMIC",
          primary_scoring_owner: "F4", candidate_scoring_owners: ["F4"], confirmed_atomic_piece_refs: [], unresolved_residual_refs: [],
          affected_propositions: [{ criterion_id: "F5", proposition_ref: item.proof.proposition_ref,
            relation: "LINKED_CONSEQUENCE", input_descriptor_ref: f5Descriptors.designs }] };
        const signed = f.sign("AtomicRootCause", cause.id, details, "legal_regulatory_mandatory", "APPLIES", "FACT", captureInputData(details).sha256);
        f.records.push({ ref: cause, context_ref: context.ref, details, proposition_ref: signed.proof.proposition_ref,
          confirmation_ref: signed.proof.confirmation_ref, qualification_ref: signed.proof.qualification_ref, evidence_refs: [evidence] });
      }
      return options.conflictingSource ? { ...item, ref: { ...item.ref, version: String(index + 1) } } : item;
    });
    const values = {
      version: "1", effect_ref: effect.ref, context: scope,
      indicator_set_mode: options.joint ? "JOINT_REQUIRED" : "SINGLE_SUFFICIENT",
      formal_indicator_refs: indicatorRefs, indicators, source_completeness: "COMPLETE",
      source_completeness_evidence_refs: [evidence], measurement_sources: sourceSpecs, exposure,
      baseline_specs: baselines, method_specs: methods, comparability_specs: comparisons, attribution_specs: attributions,
      attribution_mode: options.shared ? "SHARED_PROVEN_WHOLE_DESIGN" : "INDICATOR_SPECIFIC_STRICT_MIN", alternative_review_ref: null,
    };
    return [f.sign("MeasurementDesign", key, { ...values, design_id: key,
      selected: options.selection === "none" ? "FALSE" : "TRUE" }, f5Domains.design),
    f.sign("MeasurementDesign", key + "-alternative", { ...values, design_id: key + "-alternative",
      measurement_sources: [], selected: options.selection === "unknown" ? "UNKNOWN" : options.selection === "multiple" ? "TRUE" : "FALSE",
    }, f5Domains.design)];
  });
  const collection = { completeness: "COMPLETE", completeness_evidence_refs: [evidence] };
  const expected = f.sign("F5ExpectedEffects", "effect-set", { ...collection, items: effects }, f5Domains.effect);
  const measurement = f.sign("F5MeasurementDesigns", "design-set", { ...collection, items: designs }, f5Domains.design);
  const freeze = f.sign("AssessmentDefinitionFreeze", "versioned-definition", {
    context: scope, frozen_at: options.freeze === "future" ? "2026-11-27T12:00:00+03:00" : options.freeze === "early" ? "2026-11-26T11:00:00+03:00" : time,
    effect_set_ref: expected.ref, effect_roles: effects.map((item, index) => ({
      effect_ref: item.ref, role: index === 0 && options.freeze === "role" ? "SECONDARY_CONTEXT" : item.value.role,
    })),
    selections: designs.filter(item => item.ref.id === item.value.effect_ref.id).map(item => ({
      effect_ref: item.value.effect_ref, design_ref: options.freeze === "version" ? { ...item.ref, version: "2" } : item.ref,
      indicator_set_mode: options.freeze === "mode" ? "JOINT_REQUIRED" : item.value.indicator_set_mode,
      formal_indicator_refs: options.freeze === "indicator" ? [] : item.value.formal_indicator_refs,
    })),
  }, f5Domains.design);
  for (const [pointer, value] of [[f5Descriptors.effects, expected], [f5Descriptors.designs, measurement], [f5Descriptors.freeze, freeze]] as const) {
    if (pointer === f5Descriptors.freeze && options.freeze === "missing") continue;
    f.facts.push(f.wrap(options.malformed === pointer ? { ...value, extra: true } : value, pointer));
  }
  f.facts.push(f.wrap(options.incomplete ? "UNKNOWN" : "COMPLETE", f5Descriptors.completeness));
  const request = f.request();
  let input_snapshot: typeof request.input_snapshot & { f5_alternative_evidence?: unknown } = request.input_snapshot;
  if (options.alternatives) {
    const effect = formal[0];
    const reviewRef = ref("AlternativeReview", "measurement-review");
    const terminalAssertions = designs.map((design, index) => {
      const pointer = ref("AtomicRootCause", "terminal-cause-" + index);
      const domain = index === 0 ? f5Domains.source : f5Domains.design;
      const assertion = f.sign("F5TerminalAssertion", "terminal-" + index, {
        effect_ref: effect.ref, review_ref: reviewRef, design_ref: design.ref, context: index === 1 && options.alternatives === "wrong-scope"
          ? { ...scope, scope_ref: ref("AssessmentScope", scope.scope_ref.id, "2") } : scope,
        terminal_type: index === 0 ? "NO_OBTAINABLE_BASELINE" : "NO_MEANINGFUL_ATTRIBUTION_DESIGN",
        positive_basis: "Independent documented infeasibility under the bounded assessment scope", own_cause_ref: pointer,
      }, domain);
      const foreign = index === 1 && options.alternatives === "foreign-cause";
      const owner = foreign ? "F4" : "F5";
      const details = { statement: "Confirmed terminal cause", atomicity_status: "ATOMIC", primary_scoring_owner: owner,
        candidate_scoring_owners: [owner], confirmed_atomic_piece_refs: [], unresolved_residual_refs: [],
        affected_propositions: [{ criterion_id: "F5", proposition_ref: assertion.proof.proposition_ref,
          relation: foreign ? "LINKED_CONSEQUENCE" : "PRIMARY_SCORING_EFFECT", input_descriptor_ref: f5Descriptors.designs }] };
      const cause = f.sign("AtomicRootCause", pointer.id, details, foreign ? "legal_regulatory_mandatory" : domain,
        "APPLIES", "FACT", captureInputData(details).sha256);
      f.records.push({ ref: pointer, context_ref: context.ref, details, proposition_ref: cause.proof.proposition_ref,
        confirmation_ref: cause.proof.confirmation_ref, qualification_ref: cause.proof.qualification_ref, evidence_refs: [evidence] });
      return index === 1 && ["missing-proof", "incomplete-viable"].includes(options.alternatives!)
        ? { ...assertion, proof: null } : assertion;
    });
    // Fixture signatures use the serial shared by ConfirmationRecord and ExactAttestation.
    const nextSerial = f.records.filter(item => (item.ref as { record_type: string }).record_type === "ExactAttestation").length;
    const review = f.sign("AlternativeReview", reviewRef.id, {
      subject_ref: effect.ref, scope: scope.scope_ref, search_boundaries: "All preserving measurement approaches",
      reviewed_classes: ["Existing source", "Comparison study"], inclusion_exclusion_rationales: ["Preservation checked"],
      evidence_dispositions: [{ evidence_ref: evidence, rationale: "Reviewed for both approaches" }],
      completeness: options.alternatives === "incomplete-viable" ? "INCOMPLETE" : "COMPLETE",
      completeness_confirmation_ref: ref("ConfirmationRecord", reviewRef.id + "-" + nextSerial), preserves_hypothesis_and_scope: "TRUE",
      admissible_options: designs.map((design, index) => ({
        option_ref: design.ref, viable: index === 1 && ["incomplete-viable", "viability-conflict"].includes(options.alternatives!) ? "TRUE" : "FALSE",
        rationale: "Qualified option disposition", evidence_refs: [evidence],
      })),
    }, f5Domains.design);
    input_snapshot = { ...input_snapshot, f5_alternative_evidence: {
      reviews: [review], terminal_assertions: options.reverseAlternatives ? terminalAssertions.reverse() : terminalAssertions,
    } };
  }
  const bound = bindAssessmentV2({ ...request, input_snapshot, input_snapshot_sha256: assessmentSnapshotHash(input_snapshot) }, config);
  if (!bound.ok) throw new Error(bound.code);
  return bound.bound;
}
const run = (options?: Options) => make(options).evaluateF5Inputs(stage);
const output = (result: ReturnType<typeof run>, name: string) => result.producers.find(item => item.rule_id === rule(name))?.value;
const minimum = (result: ReturnType<typeof run>) => output(result, "DECISION_MATERIAL_EFFECTS");

describe("C2 blocker acceptance through the rule engine", () => {
  it("C2 V2I-B05 and V2I-B07 validate the result while preserving the evidence and scores", () => {
    const request = make({ attributionUnknown: true, alternatives: "complete" }).request;
    const result = evaluateV2(request, config);
    expect(result).toMatchObject({ ok: true, evidence_stage: "INTERVIEW_SCORE",
      blockers: [{ type: "EFFECT_NOT_MEASURABLE", status: "CONFIRMED" }] });
    if (!result.ok || result.mode !== "FEASIBILITY") throw new Error("Expected a validated FEASIBILITY result");
    expect(result.criteria[4].score).toBeNull();
    expect(result.blockers[0]).toMatchObject({
      alternative_review_ref: ref("AlternativeReview", "measurement-review"),
      trace_ref: { record_type: "ScoringTrace" },
    });
    expect(result.blockers[0].predicates.every(predicate => predicate.evidence_refs.length > 0)).toBe(true);
    expect(result.blockers[0].predicates.every(predicate => predicate.reasons.length === 0)).toBe(true);
    expect(JSON.stringify(evaluateV2(request, config))).toBe(JSON.stringify(result));
    expect(evaluateV2(make({ alternatives: "complete" }).request, config)).toMatchObject({
      ok: false, code: "BLOCKER_SCORE_INCONSISTENCY",
      diagnostic: { evidence_stage: null, blockers: [{ status: "CONFIRMED" }] },
    });
  });
  it("D-02 rejects a qualified pair with a diagnostic-only FEASIBILITY result", () => {
    const f = make({ alternatives: "complete" }).request;
    const valueContext = { ref: ref("AssessmentContext", "value-pair"), process_id: context.process_id,
      primary_analysis_unit_id: context.primary_analysis_unit_id, period: context.period, population: context.population,
      case_unit: context.case_unit, system_ids: [], organization_ids: [], baseline_ref: ref("ProcessValueBaseline", "baseline"),
      fact_snapshot_ref: ref("FactSnapshot", "value-facts"), origin: "MANUAL" };
    const vRef = ref("AxisSnapshot", "value-pair");
    const base = fixture().request();
    const vInput = { ...base.input_snapshot, ref: ref("InputSnapshot", "value-input"), mode: "VALUE",
      context: valueContext, facts: [], authority_records: [] };
    const v = { ...base, mode: "VALUE", context_ref: valueContext.ref, input_snapshot_ref: vInput.ref,
      input_snapshot: vInput, input_snapshot_sha256: assessmentSnapshotHash(vInput), proposed_snapshot_identity: vRef };
    const signer = fixture();
    const qualification = signer.sign("AxisPairQualification", "pair-signed", {
      value_snapshot_ref: vRef, feasibility_snapshot_ref: f.proposed_snapshot_identity,
      value_context_ref: valueContext.ref, value_baseline_ref: valueContext.baseline_ref,
      process_context_ref: context.process_context_ref, hypothesis_ref: context.hypothesis_ref, scope_ref: context.scope_ref,
      proved_context_mismatch: "FALSE", previous_compatibility_lost_after_relevant_change: "FALSE",
      compatible_process_baseline_context: "TRUE", hypothesis_assumptions_apply: "TRUE",
    }, "business_requirement_scope_criticality");
    const fInput = { ...f.input_snapshot, pair_qualifications: [qualification],
      authority_records: [...f.input_snapshot.authority_records, ...signer.records.filter(record =>
        (record.ref as { id: string }).id.startsWith("pair-signed-"))] };
    const pair = evaluateAxisPairV2(v, { ...f, input_snapshot: fInput, input_snapshot_sha256: assessmentSnapshotHash(fInput) }, config);
    expect(pair).toMatchObject({ ok: false, code: "AXIS_RESULT_UNAVAILABLE",
      axis_errors: { VALUE: null, FEASIBILITY: "BLOCKER_SCORE_INCONSISTENCY" } });
  });
  it("C2 V2I-B04 does not create a confirmed blocker from the selected design's score 1", () => {
    const result = evaluateV2(make({ sources: ["UNAVAILABLE"] }).request, config);
    if (!result.ok || result.mode !== "FEASIBILITY") throw new Error("Expected a FEASIBILITY result");
    expect(result.criteria[4].score).toBe(1);
    expect(result.blockers).toMatchObject([{ type: "EFFECT_NOT_MEASURABLE", status: "UNKNOWN" }]);
    expect(result.blockers[0].predicates.filter(predicate => predicate.truth === "UNKNOWN")
      .every(predicate => predicate.reasons.length > 0)).toBe(true);
  });

  it("C2 F1 retains an independent blocker when access is unresolved", () => {
    const result = evaluateV2(fixture({ critical: true, access: "UNKNOWN" }).request(), config);
    if (!result.ok || result.mode !== "FEASIBILITY") throw new Error("Expected a FEASIBILITY result");
    expect(result.criteria[0].score).toBeNull();
    expect(result.blockers).toMatchObject([{ type: "CRITICAL_DATA_UNAVAILABLE", status: "CONFIRMED" }]);
  });
  it("C2 records an unresolved scoped risk without changing scores or creating a blocker", () => {
    const request = make().request;
    const input_snapshot = { ...request.input_snapshot, risk_candidates: [{
      ref: ref("RiskCandidate", "risk"), context_ref: context.ref, scope: context.scope_ref,
      grounds: "An interview mentions a possible access restriction", potential_constraint: "Restricted dataset",
      affected_propositions_criteria: [{ criterion_id: "F5", proposition_ref: null }],
      required_verification: "Confirm the source access terms", domain_role: "data_owner", confirmation_status: "UNCONFIRMED",
    }] };
    const result = evaluateV2({ ...request, input_snapshot, input_snapshot_sha256: assessmentSnapshotHash(input_snapshot) }, config);
    const original = evaluateV2(request, config);
    if (!result.ok || result.mode !== "FEASIBILITY" || !original.ok || original.mode !== "FEASIBILITY") throw new Error("Expected FEASIBILITY");
    expect(result.risks).toMatchObject([{ type: "RISK_REQUIRES_VERIFICATION" }]);
    expect(result.criteria.map(item => item.score)).toEqual(original.criteria.map(item => item.score));
    expect(result.blockers.map(item => item.status)).toEqual(original.blockers.map(item => item.status));
  });
  it.each([
    ["V2I-B05", { attributionUnknown: true, alternatives: "complete" }, null, "CONFIRMED", []],
    ["V2I-B02", { selection: "none", alternatives: "incomplete-viable" }, null, "CONFIRMED_ABSENT", []],
    ["V2I-B03", { alternatives: "missing-proof" }, 4, "UNKNOWN", []],
    ["V2I-B07", { alternatives: "complete" }, 4, "CONFIRMED", ["BLOCKER_SCORE_INCONSISTENCY"]],
  ] as const)("%s uses qualified blocker evidence independently of the score", (_, options, expectedScore, expectedStatus, expectedIssues) => {
    const result = evaluateScoringRulesV2(make(options).request, config, stage);
    if (!result.ok || result.mode !== "FEASIBILITY") throw new Error("Expected a FEASIBILITY result");
    expect(result.criteria.map(item => item.criterion_id)).toEqual(["F1", "F2", "F3", "F4", "F5"]);
    expect(result.criteria[4].score).toBe(expectedScore);
    expect(result.blockers).toMatchObject([{ type: "EFFECT_NOT_MEASURABLE", subject_ref: ref("ExpectedEffect", "effect-0"),
      status: expectedStatus }]);
    expect(result.issues.map(item => item.code)).toEqual(expectedIssues);
    expect(result.aggregate).toMatchObject(expectedScore === null ? { known_count: 0, range_min: 5, range_max: 25 }
      : { known_count: 1, known_sum: 4, range_min: 8, range_max: 24 });
  });

  it("uses a confirmed REQUIRED F1 gate and the complete C1 component minimum", () => {
    const result = evaluateScoringRulesV2(fixture().request(), config, stage);
    if (!result.ok || result.mode !== "FEASIBILITY") throw new Error("Expected a FEASIBILITY result");
    expect(result.criteria[0]).toMatchObject({ criterion_id: "F1", score: 5, trace: {
      gate: { kind: "CONTINUE_REQUIRED" }, outcome_pointer: expect.stringContaining("/definition/rows/"),
    } });
  });
});

describe("C1-F5 through bindAssessmentV2", () => {
  it("binds V2I-B05 evidence even with an unknown scoring component", () => {
    const result = run({ alternatives: "complete", attributionUnknown: true });
    expect(minimum(result)).toBeNull();
    const subject = result.alternative_evidence?.subjects[0];
    expect(subject).toMatchObject({ subject_eligible: true, review_complete: "TRUE", review_ref: ref("AlternativeReview", "measurement-review") });
    expect(subject?.designs).toHaveLength(2);
    for (const design of subject!.designs) {
      expect(design.terminal_impossibility).toBe("TRUE");
      expect(design.terminal_assertions[0]).toMatchObject({ eligible: true, cause: { owner: "F5" } });
      expect(design.terminal_assertions[0].evidence.dependency_closure).toContainEqual(evidence);
    }
    const reordered = run({ alternatives: "complete", attributionUnknown: true, reverseAlternatives: true });
    expect(reordered.input_snapshot_sha256).toBe(result.input_snapshot_sha256);
    expect(reordered.alternative_evidence).toEqual(result.alternative_evidence);
  });

  it.each(["missing-proof", "foreign-cause", "wrong-scope", "viability-conflict"] as const)(
    "keeps %s out of positive terminal evidence and preserves scoring", alternatives => {
      const result = run({ alternatives });
      expect(minimum(result)).toBe(minimum(run()));
      const design = result.alternative_evidence?.subjects[0].designs.find(item => item.design_ref.id === "effect-0-alternative");
      expect(design?.terminal_impossibility).toBe("UNKNOWN");
      expect(design?.conflicting_viability).toBe(alternatives === "viability-conflict");
    });

  it("retains a qualified viable alternative when the review is incomplete", () => {
    const result = run({ alternatives: "incomplete-viable", selection: "none" });
    expect(minimum(result)).toBeNull();
    const subject = result.alternative_evidence?.subjects[0];
    expect(subject?.review_complete).toBe("UNKNOWN");
    expect(subject?.designs).toContainEqual(expect.objectContaining({ viable: "TRUE", terminal_impossibility: "UNKNOWN" }));
  });
  it.each([f5Descriptors.effects, f5Descriptors.designs, f5Descriptors.freeze])("binds and shape-checks %s", descriptor => {
    expect(make().evaluateFactInput(descriptor, stage).value).not.toBeNull();
    const malformed = make({ malformed: descriptor });
    expect(malformed.evaluateFactInput(descriptor, stage).value).toBeNull();
    expect(minimum(malformed.evaluateF5Inputs(stage))).toBeNull();
  });
  it.each(["missing", "role", "version", "mode", "indicator", "early", "future"])("blocks numeric producers for %s freeze", freeze => {
    const result = run({ freeze });
    expect(result.trace.definition_freeze.complete).toBe(false);
    expect(result.producers.every(item => item.value === null)).toBe(true);
  });
  it.each<Options>([
    { roles: ["SECONDARY_CONTEXT"] }, { roles: ["PRIMARY", "PRIMARY"] }, { incomplete: true }, { badScope: true },
    { undefinedEffect: 0 }, { selection: "multiple" }, { selection: "none" }, { selection: "unknown" },
  ])("requires qualified, complete formal effects and a determinate design %o", options => {
    expect(run(options).consumer_bindings.effect_scope_gate_failed_or_unknown).toBe(true);
  });
  it("uses every formal effect and excludes secondary effects and unselected designs", () => {
    const options = { roles: ["PRIMARY", "ADDITIONAL_DECISION_MATERIAL", "SECONDARY_CONTEXT"], undefinedEffect: 2 };
    const result = run(options);
    expect(result.trace.secondary_effects).toEqual([ref("ExpectedEffect", "effect-2")]);
    expect(result.consumer_bindings.formal_effect_scores).toEqual(expect.arrayContaining([
      { ref: ref("ExpectedEffect", "effect-0"), score: 4 }, { ref: ref("ExpectedEffect", "effect-1"), score: 2 },
    ]));
    expect(minimum(result)).toBe(2);
    expect(make(options).evaluateF5Inputs("PRE_SCORE").consumer_bindings.effect_scope_gate_failed_or_unknown).toBe(true);
  });
  it("derives componentwise JOINT minima and requires shared attribution to cover every formal indicator", () => {
    const valid = run({ joint: true, shared: true });
    expect(valid.consumer_bindings.components[0]).toMatchObject({ indicator_score: 5, method_score: 3, attribution_score: 4 });
    expect(minimum(valid)).toBe(3);
    expect(minimum(run({ joint: true, shared: true, incompleteShared: true }))).toBeNull();
    expect(minimum(run({ joint: true }))).toBe(3);
  });
  it("requires positive proxy transfer and never turns another mandatory UNKNOWN into a proven indicator 1", () => {
    expect(output(run({ proxy: "MATERIAL_DIFFERENCE" }), "INDICATOR_TYPE")).toEqual([4]);
    const unknown = run({ proxy: "UNKNOWN" });
    expect(output(unknown, "INDICATOR_TYPE")).toEqual([null]);
    expect(minimum(unknown)).toBeNull();
    const noIndicator = run({ noIndicatorUnknownFit: true });
    expect(output(noIndicator, "INDICATOR_TYPE")).toEqual([1]);
    expect(output(noIndicator, "INDICATOR_MIN")).toEqual([null]);
    expect(minimum(noIndicator)).toBeNull();
  });
  it.each<[Options, number | null]>([
    [{ exposure: "STARTED" }, 5],
    [{ exposure: "STARTED", baselineGap: "post" }, null],
    [{ exposure: "UNKNOWN" }, null],
    [{ baseline: "COLLECTABLE_BEFORE_CHANGE_CONFIRMED" }, 5],
    [{ baseline: "COLLECTABLE_BEFORE_CHANGE_CONFIRMED", baselineGap: "owner" }, null],
    [{ baseline: "COLLECTABLE_BEFORE_CHANGE_CONFIRMED", exposure: "STARTED" }, null],
    [{ baseline: "PARTIAL_WITH_VALID_RECONSTRUCTION", exposure: "STARTED" }, 3],
  ])("qualifies baseline by evidence and exposure %o", (options, expected) => {
    expect(output(run(options), "BASELINE")).toEqual([expected]);
  });
  it.each<[Options, string | null, number | null]>([
    [{}, "COLLECTABLE", 5],
    [{ sources: ["COLLECTABLE", "PARTIAL"] }, "PARTIAL", 3],
    [{ sources: ["UNAVAILABLE"] }, "UNAVAILABLE", 1],
    [{ sources: ["UNAVAILABLE"], method: "UNKNOWN" }, "UNAVAILABLE", null],
    [{ sources: ["UNAVAILABLE", "UNKNOWN"] }, null, null],
    [{ sources: ["COLLECTABLE"], collectableGap: "owner" }, null, null],
    [{ sources: ["UNAVAILABLE"], missingUnavailabilityProof: true }, null, null],
    [{ sources: ["UNAVAILABLE"], foreignSource: true }, null, null],
  ])("applies the source/status table with mandatory-input and owner rules %o", (options, status, score) => {
    const result = run(options);
    expect(output(result, "REQUIRED_SOURCES")).toEqual([status]);
    expect(output(result, "SOURCE_LIMIT")).toEqual([score]);
    if (score === null) expect(minimum(result)).toBeNull();
  });
  it("preserves comparison, confounder and affecting conflict boundaries", () => {
    expect(output(run({ comparisonMismatch: true }), "COMPARABILITY")).toEqual([null]);
    expect(output(run({ attributionUnknown: true }), "ATTRIBUTION")).toEqual([null]);
    const conflict = run({ conflictingSource: true, sources: ["AVAILABLE", "UNAVAILABLE"] });
    expect(conflict.consumer_bindings.affecting_conflict).toBe(true);
    expect(conflict.producers.every(producer => producer.value === null)).toBe(true);
  });
  it("binds all B2 selectors and recomputes registered values against versioned provenance", () => {
    const result = run({ joint: true, proxy: "MATERIAL_DIFFERENCE" });
    expect(minimum(result)).toBe(3);
    expect(result.producers).toHaveLength(16);
    const bindings = result.consumer_bindings;
    for (const entry of result.consumer_manifest) {
      const view = entry.rule_id === rule("EFFECT_SET") ? bindings.effect_set
        : entry.rule_id === rule("EFFECT_SCOPE_GATE") ? bindings.effect_scope_gate
          : entry.rule_id === rule("EFFECT_MEASURABILITY") ? bindings
            : entry.rule_id === rule("REQUIRED_SOURCES") ? bindings.required_sources[0]
              : entry.rule_id === rule("COMPONENT_MIN") ? bindings.components[0] : bindings.indicators[0];
      expect(Object.hasOwn(view, entry.selector), entry.selector).toBe(true);
    }
    expect(result.dependency_closure).toEqual(expect.arrayContaining([ref("AssessmentDefinitionFreeze", "versioned-definition"),
      ref("MeasurementDesign", "effect-0"), ref("F5Baseline", "effect-0-baseline-0"), evidence]));
    const derived = {
      input_snapshot_ref: result.input_snapshot_ref, input_snapshot_sha256: result.input_snapshot_sha256,
      assessment_time: result.assessment_time, evaluation_stage: stage, config_sha256: result.config_sha256,
      context_ref: result.context_ref, rule_id: rule("DECISION_MATERIAL_EFFECTS"), rule_version: "2.0",
      value: 3, dependency_closure: result.dependency_closure,
    };
    expect(result.verifyDerived(derived)).toBe(true);
    for (const producer of result.producers) {
      expect(result.verifyDerived({ ...derived, rule_id: producer.rule_id, value: producer.value })).toBe(true);
    }
    for (const changes of [
      { dependency_closure: derived.dependency_closure.slice(1) }, { dependency_closure: [...derived.dependency_closure, evidence] },
      { rule_version: "1.0" }, { rule_id: rule("EFFECT_MEASURABILITY") }, { evaluation_stage: "VERIFIED_SCORE" },
      { value: 5 }, { input_snapshot_sha256: "0".repeat(64) },
    ]) expect(result.verifyDerived({ ...derived, ...changes })).toBe(false);
    expect(run({ freeze: "missing" }).verifyDerived(derived)).toBe(false);
  });
});
