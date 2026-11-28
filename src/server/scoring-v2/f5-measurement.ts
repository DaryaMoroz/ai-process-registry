
import { EvaluationBudget, KernelFailure, evaluateStrictScoreMinimum } from "./arithmetic";
import { f5Domains, proxyDimensions, type F5Design } from "./f5-inputs";
import type { F1Context, F1Record, F1CauseCheck } from "./f1-kernel";
import { compareTime, containsPeriod, refKey, sameRef, type Period, type TypedRef } from "./input-data";
import { at, record } from "./model";
import { isExactDecimal } from "./numeric";
import type { ValidatedRuntimeConfig } from "./validator";

export const f5RuleId = (name: string) => "F5_" + name + "_v2.0";
export const f5RulePath = (name: string) => "/criteria/F5/rules/" + f5RuleId(name);
export type F5Context = F1Context & { case_unit: string };
export type F5Evidence = (item: F1Record, domain: typeof f5Domains[keyof typeof f5Domains]) => boolean;
export const byRef = <T extends { ref: TypedRef }>(records: readonly T[]) => new Map(records.map(item => [refKey(item.ref), item]));
export const exactRefs = (actual: readonly TypedRef[], expected: readonly TypedRef[]) => {
  const keys = new Set(actual.map(refKey));
  return keys.size === actual.length && keys.size === expected.length
    && expected.every(item => keys.has(refKey(item))) && new Set(expected.map(refKey)).size === keys.size;
};
export const scopeMatches = (context: F5Context, value: { hypothesis_ref: TypedRef; scope_ref: TypedRef; population: string; case_unit: string }) =>
  sameRef(value.hypothesis_ref, context.hypothesis_ref) && sameRef(value.scope_ref, context.scope_ref)
  && value.population === context.population && value.case_unit === context.case_unit;
const uniqueIds = (values: readonly { ref: TypedRef }[]) => new Set(values.map(item => item.ref.id)).size === values.length;
const timeAtOrBefore = (left: string, right: string) => compareTime(left, right) <= 0;
const equalPeriods = (left: Period, right: Period) => containsPeriod(left, right) && containsPeriod(right, left);

export function f5Definition(config: ValidatedRuntimeConfig, rule: string) {
  const definition = at(config.capture.value, f5RulePath(rule) + "/definition");
  if (!record(definition)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing F5 rule definition.");
  return definition;
}
function numericScore(value: unknown) {
  if (!isExactDecimal(value) || !/^[1-5]$/u.test(value.token)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Invalid F5 mapped score.");
  return Number(value.token);
}
function mapScore(config: ValidatedRuntimeConfig, rule: string, level: string | null) {
  if (level === null) return null;
  const mapping = f5Definition(config, rule).mapping;
  if (!record(mapping) || !Object.hasOwn(mapping, level)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing F5 mapping.");
  return numericScore(mapping[level]);
}
function chooseSource(config: ValidatedRuntimeConfig, predicates: Readonly<Record<string, boolean>>, budget: EvaluationBudget): string | null {
  const { rows, otherwise } = f5Definition(config, "REQUIRED_SOURCES");
  if (!Array.isArray(rows) || otherwise !== null) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Invalid F5 source table.");
  for (const row of rows as readonly unknown[]) {
    budget.visit();
    if (!record(row) || !record(row.when) || row.when.op !== "eq" || !Array.isArray(row.when.args)
      || !record(row.when.args[0]) || typeof row.when.args[0].select !== "string" || !Object.hasOwn(predicates, row.when.args[0].select)
      || !record(row.when.args[1]) || row.when.args[1].literal !== true) {
      throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Unbound F5 source predicate.");
    }
    if (!predicates[row.when.args[0].select]) continue;
    if (row.then === null) return null;
    if (record(row.then) && typeof row.then.literal === "string") return row.then.literal;
    throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Unbound F5 source output.");
  }
  return null;
}
function limitMethod(config: ValidatedRuntimeConfig, base: number | null, source: string | null) {
  if (base === null || source === null) return null;
  if (source === "AVAILABLE" || source === "COLLECTABLE") return base;
  const { rows } = f5Definition(config, "SOURCE_LIMIT");
  if (!Array.isArray(rows)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing F5 source limits.");
  if (source === "PARTIAL") {
    const cap: unknown = rows[2];
    if (!record(cap) || !record(cap.then) || cap.then.op !== "min" || !Array.isArray(cap.then.args) || !record(cap.then.args[1])) {
      throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing F5 partial-source cap.");
    }
    return Math.min(base, numericScore(cap.then.args[1].literal));
  }
  const unavailable: unknown = rows[3];
  if (source !== "UNAVAILABLE" || !record(unavailable) || !record(unavailable.then)) {
    throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing F5 unavailable-source limit.");
  }
  return numericScore(unavailable.then.literal);
}

export function evaluateF5Measurement(config: ValidatedRuntimeConfig, context: F5Context, design: F5Design,
  assessmentTime: string, eligible: F5Evidence, checkCause: F1CauseCheck, budget: EvaluationBudget) {
  const d = design.value;
  const owned = (item: F1Record, pointer: TypedRef<"AtomicRootCause"> | null) => {
    if (!pointer) return { eligible: true, owner: null };
    return item.proof ? checkCause(pointer, item.proof.proposition_ref, budget) : { eligible: false, owner: null };
  };
  const preservesOwner = (item: F1Record, pointer: TypedRef<"AtomicRootCause"> | null) => {
    const cause = owned(item, pointer);
    return cause.eligible && (cause.owner === null || cause.owner === "F5");
  };
  const min = (scores: readonly (number | null)[]) => evaluateStrictScoreMinimum(budget, "COMPLETE", scores);
  const sources = d.measurement_sources.map(item => {
    const s = item.value;
    if (s.role !== "REQUIRED") return { ref: item.ref, role: s.role, state: null, excluded: true, cause: null };
    const qualified = eligible(item, f5Domains.source) && scopeMatches(context, s.context);
    const cause = qualified ? owned(item, s.own_cause_ref) : { eligible: false, owner: null };
    const foreign = qualified && cause.eligible && cause.owner !== null && cause.owner !== "UNKNOWN" && cause.owner !== "F5";
    const usable = qualified && cause.eligible && (cause.owner === null || cause.owner === "F5")
      && !!s.source_ref;
    const collectable = s.collection_method && s.confirmed_ability === "TRUE" && s.owner && s.period && containsPeriod(s.period, s.period) && s.units
      && s.design_fitness === "TRUE";
    const proven = s.status === "AVAILABLE" && s.design_fitness === "TRUE"
      || s.status === "COLLECTABLE" && collectable || s.status === "PARTIAL" && !!s.limitations
      || s.status === "UNAVAILABLE" && !!s.positive_unavailability;
    return { ref: item.ref, role: s.role, state: usable && proven ? s.status : null, excluded: foreign, cause };
  });
  const sourceStates = sources.filter(item => !item.excluded).map(item => item.state);
  const sourceConditions = {
    required_source_set_empty_or_incomplete: d.source_completeness !== "COMPLETE" || !d.source_completeness_evidence_refs.length
      || !uniqueIds(d.measurement_sources) || !sourceStates.length,
    score_relevant_required_source_unknown: sourceStates.includes(null),
    any_required_unavailable: sourceStates.includes("UNAVAILABLE"),
    any_required_partial: sourceStates.includes("PARTIAL"),
    any_required_collectable: sourceStates.includes("COLLECTABLE"),
    all_required_available: sourceStates.length > 0 && sourceStates.every(state => state === "AVAILABLE"),
  };
  const sourceStatus = chooseSource(config, sourceConditions, budget);
  const exposure = d.exposure.value;
  const exposureKnown = eligible(d.exposure, f5Domains.source) && sameRef(exposure.effect_ref, d.effect_ref) && scopeMatches(context, exposure.context)
    && (exposure.state === "NOT_STARTED" ? exposure.start_time === null : exposure.state === "STARTED"
      && exposure.start_time !== null && timeAtOrBefore(exposure.start_time, assessmentTime));
  const baselines = byRef(d.baseline_specs);
  const methods = byRef(d.method_specs);
  const comparisons = byRef(d.comparability_specs);
  const attributions = byRef(d.attribution_specs);
  const indicators = byRef(d.indicators);
  const rows = d.formal_indicator_refs.map(pointer => {
    budget.visit();
    const item = indicators.get(refKey(pointer))!;
    const i = item.value;
    const indicatorEligible = eligible(item, f5Domains.design);
    const proxy = i.proxy?.value;
    const transferability = proxy && i.proxy && eligible(i.proxy, f5Domains.design)
      && proxy.validated_relation === "TRUE" && proxy.dimensions.length === proxyDimensions.length
      && new Set(proxy.dimensions.map(item => item.dimension)).size === proxyDimensions.length
      && proxy.dimensions.every(dimension => dimension.applicability === "COMPARABLE"
        || dimension.applicability === "MATERIAL_DIFFERENCE" && !!dimension.transfer_evidence && !!dimension.limitations) ? "QUALIFIED" : null;
    const indicatorEvidence = i.indicator_evidence_type === "DIRECT_QUANTITATIVE" && !!i.effect_relation
      || i.indicator_evidence_type === "VALIDATED_QUANTITATIVE_PROXY" && !!i.effect_relation && transferability === "QUALIFIED"
      || i.indicator_evidence_type === "LIMITED_QUANTITATIVE_PROXY" && !!i.effect_relation && !!i.material_limitations
      || i.indicator_evidence_type === "STRUCTURED_QUALITATIVE" && !!i.structured_qualitative_design
      || i.indicator_evidence_type === "NO_SUITABLE_MEASUREMENT_INDICATOR" && !!i.admissible_indicator_space_review;
    const ownIndicator = indicatorEligible && preservesOwner(item, i.own_cause_ref);
    const indicatorType = indicatorEligible && indicatorEvidence && ownIndicator ? i.indicator_evidence_type : null;
    const scopeFit = indicatorEligible && ownIndicator && i.measurement_scope_fit !== "UNKNOWN" && !!i.covered_cases_and_exclusions
      && (i.coverage === "SELECTED_SCOPE" || i.coverage === "PROCESS_WIDE" && !!i.unaffected_cases_treatment)
      && (i.measurement_scope_fit === "DIRECT_FIT" || i.measurement_scope_fit === "NOT_FIT" || !!i.scope_adjustments) ? i.measurement_scope_fit : null;
    const typeScore = mapScore(config, "INDICATOR_TYPE", indicatorType);
    const scopeScore = mapScore(config, "SCOPE_FIT", scopeFit);

    const baseline = baselines.get(refKey(i.baseline))!;
    const b = baseline.value;
    const baselineWindow = b.period;
    const baselineData = !!b.source && !!b.method && !!baselineWindow && containsPeriod(baselineWindow, baselineWindow) && b.units === i.unit && !!b.responsible_source_owner;
    const beforeExposure = !!baselineWindow && (exposure.state === "NOT_STARTED"
      || exposure.start_time !== null && timeAtOrBefore(baselineWindow.until, exposure.start_time));
    const observed = b.observed === "TRUE" && !!baselineWindow && timeAtOrBefore(baselineWindow.until, assessmentTime);
    const collectable = exposure.state === "NOT_STARTED" && b.confirmed_ability_to_collect_before_process_change === "TRUE";
    const reconstruction = b.reconstruction;
    const baselineEvidence = b.baseline_status === "AVAILABLE_AND_COMPATIBLE" && baselineData && observed && beforeExposure
      || b.baseline_status === "COLLECTABLE_BEFORE_CHANGE_CONFIRMED" && baselineData && collectable && beforeExposure
      || b.baseline_status === "AVAILABLE_OR_COLLECTABLE_WITH_MINOR_ALIGNMENT" && baselineData && beforeExposure
        && (observed || collectable) && !!b.minor_alignment
      || b.baseline_status === "PARTIAL_WITH_VALID_RECONSTRUCTION" && baselineData && beforeExposure && !!reconstruction
        && reconstruction.scope_population_fit === "TRUE" && containsPeriod(reconstruction.source_window, reconstruction.source_window) && timeAtOrBefore(reconstruction.source_window.until, assessmentTime)
      || b.baseline_status === "LIMITED_PROXY_BASELINE" && baselineData && beforeExposure && observed && !!b.confirmed_proxy_fitness
      || b.baseline_status === "CONFIRMED_NOT_OBTAINABLE" && !!b.positive_impossibility;
    const baselineStatus = eligible(baseline, f5Domains.source) && exposureKnown && baselineEvidence && scopeMatches(context, b.context)
      && preservesOwner(baseline, b.own_cause_ref) ? b.baseline_status : null;

    const method = methods.get(refKey(i.method))!;
    const m = method.value;
    const methodStatus = eligible(method, f5Domains.design) && preservesOwner(method, m.own_cause_ref)
      && m.measurement_method_status !== "UNKNOWN" && m.level_justification
      && (m.measurement_method_status === "NO_RELIABLE_METHOD" || !!m.method_definition) ? m.measurement_method_status : null;
    const baseMethod = mapScore(config, "METHOD", methodStatus);

    const comparison = comparisons.get(refKey(i.comparison))!;
    const c = comparison.value;
    const comparisonLevel = eligible(comparison, f5Domains.design) && exposureKnown
      && scopeMatches(context, c.context) && c.indicator_definition === i.definition && c.units === i.unit
      && c.before_after_comparability_level !== "UNKNOWN" && (!baselineWindow || equalPeriods(c.baseline_window, baselineWindow))
      && containsPeriod(c.baseline_window, c.baseline_window) && containsPeriod(c.post_exposure_window, c.post_exposure_window)
      && timeAtOrBefore(c.baseline_window.until, c.post_exposure_window.from)
      && (exposure.state !== "STARTED" || exposure.start_time !== null && timeAtOrBefore(exposure.start_time, c.post_exposure_window.from))
      && preservesOwner(comparison, c.own_cause_ref) ? c.before_after_comparability_level : null;

    const attribution = attributions.get(refKey(i.attribution))!;
    const a = attribution.value;
    const attributionLevel = eligible(attribution, f5Domains.design)
      && scopeMatches(context, a.context) && sameRef(a.effect_ref, d.effect_ref) && a.material_confounders_resolved_for_classification === "TRUE"
      && a.effect_attribution_level !== "UNKNOWN" && (a.effect_attribution_level !== "ATTRIBUTABLE_WITH_CONTROLS" || !!a.controls)
      && preservesOwner(attribution, a.own_cause_ref) ? a.effect_attribution_level : null;
    const indicatorMinimum = min([typeScore, scopeScore]);
    const bindings = {
      indicator_evidence_type: indicatorType, measurement_scope_fit: scopeFit, indicator_type_score: typeScore, scope_fit_score: scopeScore,
      baseline_status: baselineStatus, measurement_method_status: methodStatus, base_method_score: baseMethod, source_status: sourceStatus,
      before_after_comparability_level: comparisonLevel, effect_attribution_level: attributionLevel,
    };
    const components = {
      indicator_score: indicatorMinimum.result, baseline_score: mapScore(config, "BASELINE", baselineStatus),
      method_score: limitMethod(config, baseMethod, sourceStatus), comparability_score: mapScore(config, "COMPARABILITY", comparisonLevel),
      attribution_score: mapScore(config, "ATTRIBUTION", attributionLevel),
    };
    return { ref: pointer, bindings, components, indicator_minimum: indicatorMinimum.trace, proxy_qualification: transferability,
      stage_refs: [pointer, i.baseline, i.method, i.comparison, i.attribution, ...(i.proxy && transferability ? [i.proxy.ref] : [])],
      baseline_exposure: baselineStatus !== null ? "QUALIFIED" : null };
  });
  const joint = {
    indicator_score: min(rows.map(item => item.components.indicator_score)),
    baseline_score: min(rows.map(item => item.components.baseline_score)),
    method_score: min(rows.map(item => item.components.method_score)),
    comparability_score: min(rows.map(item => item.components.comparability_score)),
    attribution_score: min(rows.map(item => item.components.attribution_score)),
  };
  const components = {
    indicator_score: joint.indicator_score.result, baseline_score: joint.baseline_score.result, method_score: joint.method_score.result,
    comparability_score: joint.comparability_score.result, attribution_score: joint.attribution_score.result,
  };
  return { ref: design.ref, effect_ref: d.effect_ref, mode: d.indicator_set_mode, attribution_mode: d.attribution_mode,
    exposure: { ref: d.exposure.ref, known: exposureKnown, state: exposure.state, start_time: exposure.start_time },
    rows, sourceConditions, sourceStatus, sources, components, joint, effect: min(Object.values(components)),
    stage_refs: [design.ref, d.effect_ref, d.exposure.ref, ...rows.flatMap(row => row.stage_refs),
      ...sources.filter(row => !row.excluded).map(row => row.ref)] };
}
