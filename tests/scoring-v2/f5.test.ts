
import { describe, expect, it } from "vitest";
import { bindAssessmentV2 } from "../../src/server/scoring-v2/binder";
import { f5Descriptors, f5Domains, proxyDimensions } from "../../src/server/scoring-v2/f5-inputs";
import { captureInputData } from "../../src/server/scoring-v2/input-data";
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
  const bound = bindAssessmentV2(f.request(), config);
  if (!bound.ok) throw new Error(bound.code);
  return bound.bound;
}
const run = (options?: Options) => make(options).evaluateF5Inputs(stage);
const output = (result: ReturnType<typeof run>, name: string) => result.producers.find(item => item.rule_id === rule(name))?.value;
const minimum = (result: ReturnType<typeof run>) => output(result, "DECISION_MATERIAL_EFFECTS");

describe("C1-F5 through bindAssessmentV2", () => {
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
