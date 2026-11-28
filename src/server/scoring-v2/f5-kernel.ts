
import { EvaluationBudget, KernelFailure, evaluateStrictScoreMinimum } from "./arithmetic";
import { anyRef, captureInputData, codePointOrder, compareTime, plain, refKey, sameRef, type TypedRef } from "./input-data";
import { immutable } from "./model";
import type { F1CauseCheck, F1CheckRecord, F1Record } from "./f1-kernel";
import { f5Designs, f5Domains, f5Effects, f5Freeze, type F5Design } from "./f5-inputs";
import { byRef, evaluateF5Measurement, exactRefs, f5RuleId, f5RulePath, scopeMatches, type F5Context } from "./f5-measurement";
import type { ValidatedRuntimeConfig } from "./validator";

type Inputs = {
  effects: unknown; designs: unknown; freeze: unknown; completeness: unknown; assessmentTime: string;
  traces: readonly unknown[]; reasons: readonly string[]; factDependencies: readonly TypedRef[];
};

function fixedIndicatorSpecs(design: F5Design, context: F5Context) {
  const d = design.value;
  if (!d.formal_indicator_refs.length || d.indicator_set_mode === "SINGLE_SUFFICIENT" && d.formal_indicator_refs.length !== 1
    || new Set(d.formal_indicator_refs.map(item => item.id)).size !== d.formal_indicator_refs.length) return false;
  if ([d.indicators, d.baseline_specs, d.method_specs, d.comparability_specs, d.attribution_specs]
    .some(list => new Set(list.map(item => item.ref.id)).size !== list.length)) return false;
  const indicators = byRef(d.indicators);
  const baselines = byRef(d.baseline_specs);
  const methods = byRef(d.method_specs);
  const comparisons = byRef(d.comparability_specs);
  const attributions = byRef(d.attribution_specs);
  const attributionKeys = new Set<string>();
  const valid = d.formal_indicator_refs.every(pointer => {
    const i = indicators.get(refKey(pointer))?.value;
    if (!i || i.indicator_id !== pointer.id || !sameRef(i.effect_ref, d.effect_ref) || !scopeMatches(context, i.effect_scope_population_case_unit)) return false;
    const specs = [baselines.get(refKey(i.baseline)), methods.get(refKey(i.method)), comparisons.get(refKey(i.comparison))];
    const attribution = attributions.get(refKey(i.attribution));
    attributionKeys.add(refKey(i.attribution));
    return specs.every(spec => !!spec && sameRef(spec.value.indicator_ref, pointer)) && !!attribution
      && sameRef(attribution.value.effect_ref, d.effect_ref)
      && exactRefs(attribution.value.indicator_refs, d.attribution_mode === "SHARED_PROVEN_WHOLE_DESIGN" ? d.formal_indicator_refs : [pointer]);
  });
  return valid && (d.attribution_mode !== "SHARED_PROVEN_WHOLE_DESIGN" || attributionKeys.size === 1);
}

export function evaluateF5Kernel(config: ValidatedRuntimeConfig, context: F5Context, inputs: Inputs, check: F1CheckRecord,
  checkCause: F1CauseCheck, confirmedBy: (item: F1Record, time: string) => boolean, budget: EvaluationBudget) {
  const reasons = new Set(inputs.reasons);
  const closure = new Map<string, TypedRef>();
  const assertions: unknown[] = [];
  function capture(value: unknown) {
    budget.visit();
    if (anyRef(value)) { closure.set(refKey(value), value); return; }
    if (Array.isArray(value)) value.forEach(capture);
    else if (plain(value)) Object.values(value).forEach(capture);
  }
  const conflictReason = "UNRESOLVED_SCORING_CONFLICT";
  capture([context.ref, context.hypothesis_ref, context.scope_ref, inputs.factDependencies, inputs.traces]);
  const eligibility = new Map<string, boolean>();
  function eligible(item: F1Record, domain: Parameters<F1CheckRecord>[1]) {
    const key = JSON.stringify([refKey(item.ref), domain]);
    const known = eligibility.get(key);
    if (known !== undefined) return known;
    const result = check(item, domain, false, budget);
    eligibility.set(key, result.eligible);
    capture([item.ref, item.value, result.dependency_closure]);
    result.reasons.forEach(reason => reasons.add(reason));
    assertions.push({ ref: item.ref, ...result });
    return result.eligible;
  }
  const owner: F1CauseCheck = (pointer, subject, budget) => {
    const result = checkCause(pointer, subject, budget);
    capture(result.dependency_closure);
    result.reasons.forEach(reason => reasons.add(reason));
    assertions.push({ ref: pointer, ...result });
    return result;
  };
  const effects = f5Effects(inputs.effects) ? inputs.effects : null;
  const designs = f5Designs(inputs.designs) ? inputs.designs : null;
  const freeze = f5Freeze(inputs.freeze) ? inputs.freeze : null;
  const effectItems = effects?.value.items ?? [];
  const effectSetEligible = !!effects && eligible(effects, f5Domains.effect);
  const effectSetComplete = effectSetEligible && effects.value.completeness === "COMPLETE" && inputs.completeness === "COMPLETE"
    && new Set(effectItems.map(item => item.ref.id)).size === effectItems.length;
  const roles = effectItems.map(item => ({
    item, eligible: eligible(item, f5Domains.effect) && item.value.effect_id === item.ref.id
      && sameRef(item.value.scope_link, context.scope_ref) && sameRef(item.value.hypothesis_ref, context.hypothesis_ref),
  }));
  const formal = roles.filter(({ item }) => item.value.role !== "SECONDARY_CONTEXT");
  const effectsDefined = formal.length > 0 && formal.every(({ item, eligible }) => eligible && item.value.expected_effect_defined === true);
  const onePrimary = formal.filter(({ item, eligible }) => eligible && item.value.role === "PRIMARY").length === 1;
  const designsEligible = !!designs && eligible(designs, f5Domains.design) && designs.value.completeness === "COMPLETE";
  const formalKeys = new Set(formal.map(({ item }) => refKey(item.ref)));
  const effectsByRef = byRef(effectItems);
  const designGroups = new Map<string, F5Design[]>();
  let unresolvedDesignReference = false;
  for (const design of designs?.value.items ?? []) {
    budget.visit();
    const key = refKey(design.value.effect_ref);
    if (!effectsByRef.has(key) && design.value.selected !== "FALSE") unresolvedDesignReference = true;
    if (!formalKeys.has(key)) continue;
    const group = designGroups.get(key) ?? [];
    group.push(design);
    designGroups.set(key, group);
  }
  const choices = formal.map(({ item }) => {
    const candidates = designGroups.get(refKey(item.ref)) ?? [];
    const selected = candidates.filter(candidate => candidate.value.selected === "TRUE");
    const determinate = candidates.map(candidate => eligible(candidate, f5Domains.design)
      && candidate.value.design_id === candidate.ref.id && candidate.value.version === candidate.ref.version
      && scopeMatches(context, candidate.value.context) && candidate.value.selected !== "UNKNOWN").every(Boolean);
    const unique = new Set(candidates.map(candidate => candidate.ref.id)).size === candidates.length;
    const chosen = determinate && unique && selected.length === 1 ? selected[0] : null;
    return { effect_ref: item.ref, candidates, chosen, indicators_fixed: !!chosen && fixedIndicatorSpecs(chosen, context) };
  });
  const freezeEligible = !!freeze && eligible(freeze, f5Domains.design);
  const fixed = freeze?.value;
  const freezeTimeValid = !!freeze && !!fixed && compareTime(fixed.frozen_at, inputs.assessmentTime) <= 0 && confirmedBy(freeze, inputs.assessmentTime);
  const scopeFixed = freezeEligible && freezeTimeValid && scopeMatches(context, fixed!.context);
  const frozenRoles = !!fixed && !!effects && sameRef(fixed.effect_set_ref, effects.ref)
    && exactRefs(fixed.effect_roles.map(item => item.effect_ref), effectItems.map(item => item.ref))
    && fixed.effect_roles.every(row => effectsByRef.get(refKey(row.effect_ref))?.value.role === row.role);
  const frozenSelections = fixed && new Map(fixed.selections.map(selection => [refKey(selection.effect_ref), selection]));
  const frozenEffectKeys = !!fixed && exactRefs(fixed.selections.map(selection => selection.effect_ref), formal.map(({ item }) => item.ref));
  const selectionsFixed = !!frozenSelections && frozenEffectKeys && choices.every(choice => {
    const selected = frozenSelections.get(refKey(choice.effect_ref));
    const actual = choice.chosen;
    return !!actual && !!selected && sameRef(selected.design_ref, actual.ref)
      && selected.indicator_set_mode === actual.value.indicator_set_mode
      && exactRefs(selected.formal_indicator_refs, actual.value.formal_indicator_refs);
  });
  const choiceComplete = designsEligible && !unresolvedDesignReference && choices.length > 0 && choices.every(choice => !!choice.chosen);
  const allIndicatorsFixed = choices.length > 0 && choices.every(choice => choice.indicators_fixed);
  const definitionConfirmedBeforeFreeze = !!fixed && !!effects && !!designs
    && [effects, designs, ...effectItems, ...choices.flatMap(choice => choice.candidates)]
      .every(item => confirmedBy(item, fixed.frozen_at));
  const freezeComplete = scopeFixed && frozenRoles && selectionsFixed && allIndicatorsFixed && definitionConfirmedBeforeFreeze;
  if (!freezeComplete) reasons.add("F5_ASSESSMENT_DEFINITION_FREEZE_UNPROVEN");
  if (!choiceComplete) reasons.add("F5_MEASUREMENT_DESIGN_SELECTION_UNPROVEN");
  if (!effectSetComplete || !effectsDefined || !onePrimary) reasons.add("F5_FORMAL_EFFECT_SET_UNPROVEN");
  const setPredicates = {
    effect_set_complete: effectSetComplete,
    exactly_one_primary: onePrimary,
    effects_defined: effectsDefined,
    material_effect_roles_fixed: freezeComplete && roles.every(role => role.eligible),
    selected_design_per_formal_effect: choiceComplete && selectionsFixed,
    indicator_sets_fixed: freezeComplete && allIndicatorsFixed,
    scope_fixed: scopeFixed,
  };
  const gatePredicates = {
    hypothesis_scope_defined: scopeFixed,
    expected_effects_subject_defined: effectsDefined,
    effect_set_complete: effectSetComplete,
    exactly_one_primary: onePrimary,
    measurement_selections_fixed: freezeComplete && choiceComplete,
  };
  const gate = Object.values(setPredicates).every(Boolean) && Object.values(gatePredicates).every(Boolean) && !reasons.has(conflictReason);
  const evaluated = gate ? choices.map(choice =>
    evaluateF5Measurement(config, context, choice.chosen!, inputs.assessmentTime, eligible, owner, budget)) : [];
  const conflict = reasons.has(conflictReason);
  const ready = gate && !conflict;
  const indicators = evaluated.flatMap(design => design.rows.map(row => ({ design_ref: design.ref, ...row })));
  const min = evaluateStrictScoreMinimum(budget, ready ? "COMPLETE" : "UNKNOWN", evaluated.map(item => item.effect.result));
  if (ready && min.result === null) reasons.add("F5_MANDATORY_MEASUREMENT_COMPONENT_UNKNOWN");
  const producerValues = {
    EFFECT_SET: ready ? formal.map(({ item }) => ({ effect_ref: item.ref, role: item.value.role })) : null,
    EFFECT_SCOPE_GATE: ready ? true : null,
    PROXY_QUALIFICATION: indicators.map(row => row.proxy_qualification),
    INDICATOR_TYPE: indicators.map(row => row.bindings.indicator_type_score),
    SCOPE_FIT: indicators.map(row => row.bindings.scope_fit_score),
    INDICATOR_MIN: indicators.map(row => row.components.indicator_score),
    BASELINE_EXPOSURE: indicators.map(row => row.baseline_exposure),
    BASELINE: indicators.map(row => row.components.baseline_score),
    METHOD: indicators.map(row => row.bindings.base_method_score),
    REQUIRED_SOURCES: evaluated.map(item => item.sourceStatus),
    SOURCE_LIMIT: indicators.map(row => row.components.method_score),
    COMPARABILITY: indicators.map(row => row.components.comparability_score),
    ATTRIBUTION: indicators.map(row => row.components.attribution_score),
    JOINT_INDICATORS: evaluated.flatMap(item => Object.values(item.components)),
    COMPONENT_MIN: evaluated.map(item => item.effect.result),
    DECISION_MATERIAL_EFFECTS: min.result,
  };
  const producerScopes = {
    indicators: indicators.map(item => ({ design_ref: item.design_ref, indicator_ref: item.ref })),
    designs: evaluated.map(item => ({ effect_ref: item.effect_ref, design_ref: item.ref })),
    joint_components: evaluated.flatMap(item => Object.keys(item.components).map(component => ({ effect_ref: item.effect_ref, design_ref: item.ref, component }))),
  };
  const ruleNames: Record<string, string> = {
    indicator_type_score: "INDICATOR_TYPE", scope_fit_score: "SCOPE_FIT", base_method_score: "METHOD",
    source_status: "REQUIRED_SOURCES", effect_scope_gate_failed_or_unknown: "EFFECT_SCOPE_GATE",
    indicator_score: "JOINT_INDICATORS", baseline_score: "JOINT_INDICATORS", method_score: "JOINT_INDICATORS",
    comparability_score: "JOINT_INDICATORS", attribution_score: "JOINT_INDICATORS",
  };
  const consumerManifest = config.rules.filter(rule => rule.sourcePath.startsWith("/criteria/F5/rules/")).flatMap(rule =>
    rule.bindings.map(binding => ({
      rule_id: rule.id, selector: binding.name, source_pointer: binding.sourcePath, type: binding.type,
      producer_refs: ruleNames[binding.name] ? ["#" + f5RulePath(ruleNames[binding.name])] : binding.producerRefs,
      spec_refs: binding.specRefs,
    })));
  const result = {
    context_ref: context.ref, config_sha256: config.packageIdentity.configSha256,
    producers: Object.entries(producerValues).map(([name, value]) => {
      const rule = config.rules.find(rule => rule.id === f5RuleId(name) && rule.sourcePath === f5RulePath(name));
      if (!rule) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing registered F5 producer.");
      return { rule_id: rule.id, rule_version: "2.0", source_pointer: rule.sourcePath, value: ready ? value : null };
    }),
    producer_scopes: producerScopes, consumer_manifest: consumerManifest,
    consumer_bindings: {
      effect_scope_gate_failed_or_unknown: !ready,
      all_formal_definitions_eligible_complete: ready && min.result !== null,
      effect_set: setPredicates, effect_scope_gate: gatePredicates,
      indicators: ready ? indicators.map(row => ({ ref: row.ref, design_ref: row.design_ref, ...row.bindings })) : [],
      required_sources: ready ? evaluated.map(row => ({ ref: row.ref, ...row.sourceConditions })) : [],
      components: ready ? evaluated.map(row => ({ ref: row.ref, effect_ref: row.effect_ref, ...row.components })) : [],
      formal_effect_scores: ready ? evaluated.map(row => ({ ref: row.effect_ref, score: row.effect.result })) : [],
      affecting_conflict: conflict,
    },
    dependency_closure: [...closure.values()].sort((left, right) => codePointOrder(refKey(left), refKey(right))),
    trace: { inputs: inputs.traces, assertions, definition_freeze: {
      ref: freeze?.ref ?? null, time_valid: freezeTimeValid, scope_fixed: scopeFixed,
      roles_fixed: frozenRoles, selections_fixed: selectionsFixed, confirmed_before_freeze: definitionConfirmedBeforeFreeze, complete: freezeComplete,
    }, choices: choices.map(choice => ({ effect_ref: choice.effect_ref, candidate_refs: choice.candidates.map(item => item.ref),
      chosen: choice.chosen?.ref ?? null, indicators_fixed: choice.indicators_fixed })),
    secondary_effects: roles.filter(({ item }) => item.value.role === "SECONDARY_CONTEXT").map(({ item }) => item.ref),
    measurements: evaluated, formal_minimum: min.trace,
    used_stage_refs: [...evaluated.flatMap(item => item.stage_refs), ...formal.map(({ item }) => item.ref),
      ...[effects, designs, freeze].flatMap(item => item ? [item.ref] : [])] },
    reasons: [...reasons].sort(codePointOrder),
  };
  budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(result), "utf8"));
  return immutable(result);
}

export function verifyF5Derived(result: ReturnType<typeof evaluateF5Kernel>, identity: Readonly<{
  input_snapshot_ref: TypedRef<"InputSnapshot">; input_snapshot_sha256: string; assessment_time: string; evaluation_stage: string;
}>, candidate: unknown): boolean {
  try {
    const value = captureInputData(candidate).captured;
    if (!plain(value) || !Array.isArray(value.dependency_closure) || !value.dependency_closure.every(anyRef)
      || !exactRefs(value.dependency_closure, result.dependency_closure)) return false;
    const output = result.producers.find(item => item.rule_id === value.rule_id);
    if (!output || output.value === null || Array.isArray(output.value) && !output.value.some(item => item !== null)) return false;
    return captureInputData({ ...value, dependency_closure: result.dependency_closure }).sha256
      === captureInputData({ ...identity, rule_id: output.rule_id, rule_version: output.rule_version,
        config_sha256: result.config_sha256, context_ref: result.context_ref, value: output.value,
        dependency_closure: result.dependency_closure }).sha256;
  } catch (error) {
    if (error instanceof TypeError) return false;
    throw error;
  }
}
