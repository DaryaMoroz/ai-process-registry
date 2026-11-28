
import { qualified, completenessSchema, reviewSchema, truthSchema, type Checked } from "./f1-inputs";
import { id, list, nullable, oneOf, shape, timestamp, typedRef, yesNo } from "./input-data";

export const f5Descriptors = {
  effects: "#/criteria/F5/inputs/expected_effects",
  designs: "#/criteria/F5/inputs/measurement_designs",
  freeze: "#/criteria/F5/inputs/assessment_definition_freeze",
  completeness: "#/criteria/F5/inputs/expected_effect_set_completeness",
} as const;
export const f5Domains = {
  effect: "expected_effect_kpi_meaning",
  design: "measurement_design_comparability_attribution",
  source: "measurement_baseline_source",
} as const;
const ref = typedRef;
const scope = ref("AssessmentScope");
const hypothesis = ref("Hypothesis");
const evidence = list(ref("Evidence"));
const role = oneOf("PRIMARY", "ADDITIONAL_DECISION_MATERIAL", "SECONDARY_CONTEXT");
const mode = oneOf("SINGLE_SUFFICIENT", "JOINT_REQUIRED");
const effectRef = ref("ExpectedEffect");
const designRef = ref("MeasurementDesign");
const indicatorRef = ref("F5Indicator");
const attributionRef = ref("F5Attribution");
const cause = nullable(ref("AtomicRootCause"));
const detail = nullable(id);
const period = shape({ from: timestamp, until: timestamp });
const effectDefined = (value: unknown): value is boolean | "UNKNOWN" => yesNo(value) || value === "UNKNOWN";
const scopeContext = shape({ hypothesis_ref: hypothesis, scope_ref: scope, population: id, case_unit: id });
const terminalType = oneOf("NO_ADMISSIBLE_INDICATOR", "NO_OBTAINABLE_BASELINE", "NO_RELIABLE_MEASUREMENT_METHOD_OR_SOURCE",
  "NO_COMPARABLE_MEASUREMENT_DESIGN", "NO_MEANINGFUL_ATTRIBUTION_DESIGN");
export const f5TerminalAssertion = qualified("F5TerminalAssertion", shape({
  effect_ref: effectRef, review_ref: ref("AlternativeReview"), design_ref: designRef, context: scopeContext,
  terminal_type: terminalType, positive_basis: id, own_cause_ref: ref("AtomicRootCause"),
}));
export type F5TerminalAssertion = Checked<typeof f5TerminalAssertion>;
export function f5TerminalDomain(type: F5TerminalAssertion["value"]["terminal_type"]) {
  return type === "NO_OBTAINABLE_BASELINE" || type === "NO_RELIABLE_MEASUREMENT_METHOD_OR_SOURCE" ? f5Domains.source : f5Domains.design;
}
export const f5AlternativeRecordSchemas = { AlternativeReview: reviewSchema, F5TerminalAssertion: f5TerminalAssertion };
const effect = qualified("ExpectedEffect", shape({
  effect_id: id, defined_outcome_change: id, role, scope_link: scope, hypothesis_ref: hypothesis,
  expected_effect_defined: effectDefined,
}));
export const proxyDimensions = ["construct", "population", "process_mechanism", "measurement_definition",
  "operating_conditions", "direction", "material_confounders"] as const;
const proxy = qualified("F5ProxyQualification", shape({
  validated_relation: truthSchema,
  dimensions: list(shape({
    dimension: oneOf(...proxyDimensions),
    applicability: oneOf("COMPARABLE", "MATERIAL_DIFFERENCE", "UNKNOWN"),
    transfer_evidence: nullable(ref("Evidence")), limitations: detail,
  })),
}));
const indicator = qualified("F5Indicator", shape({
  indicator_id: id, definition: id, unit: id, effect_ref: effectRef, effect_scope_population_case_unit: scopeContext,
  indicator_evidence_type: oneOf("DIRECT_QUANTITATIVE", "VALIDATED_QUANTITATIVE_PROXY", "LIMITED_QUANTITATIVE_PROXY",
    "STRUCTURED_QUALITATIVE", "NO_SUITABLE_MEASUREMENT_INDICATOR", "UNKNOWN"),
  effect_relation: detail, proxy: nullable(proxy), material_limitations: detail, structured_qualitative_design: detail,
  admissible_indicator_space_review: detail, own_cause_ref: cause,
  measurement_scope_fit: oneOf("DIRECT_FIT", "FIT_WITH_MINOR_ADJUSTMENT", "FIT_WITH_MATERIAL_ADJUSTMENT", "PARTIAL_FIT", "NOT_FIT", "UNKNOWN"),
  covered_cases_and_exclusions: detail, scope_adjustments: detail, unaffected_cases_treatment: detail,
  coverage: oneOf("SELECTED_SCOPE", "PROCESS_WIDE", "UNKNOWN"),
  baseline: ref("F5Baseline"), method: ref("F5Method"), comparison: ref("F5Comparability"), attribution: attributionRef,
}));
const exposure = qualified("F5Exposure", shape({
  context: scopeContext, effect_ref: effectRef,
  state: oneOf("NOT_STARTED", "STARTED", "UNKNOWN"), start_time: nullable(timestamp),
}));
const baseline = qualified("F5Baseline", shape({
  indicator_ref: indicatorRef, context: scopeContext,
  baseline_status: oneOf("AVAILABLE_AND_COMPATIBLE", "COLLECTABLE_BEFORE_CHANGE_CONFIRMED",
    "AVAILABLE_OR_COLLECTABLE_WITH_MINOR_ALIGNMENT", "PARTIAL_WITH_VALID_RECONSTRUCTION", "LIMITED_PROXY_BASELINE", "CONFIRMED_NOT_OBTAINABLE", "UNKNOWN"),
  source: nullable(ref("Evidence")), method: detail, period: nullable(period), units: detail, responsible_source_owner: detail,
  observed: truthSchema, confirmed_ability_to_collect_before_process_change: truthSchema, minor_alignment: detail,
  reconstruction: nullable(shape({
    source_window: period, method: id, assumptions: id, validation_reconciliation: id, scope_population_fit: truthSchema,
  })),
  confirmed_proxy_fitness: detail, positive_impossibility: detail, own_cause_ref: cause,
}));
const source = qualified("F5MeasurementSource", shape({
  source_ref: nullable(ref("Evidence")), role: oneOf("REQUIRED", "SUPPORTING", "ALTERNATIVE_NOT_SELECTED"),
  status: oneOf("AVAILABLE", "COLLECTABLE", "PARTIAL", "UNAVAILABLE", "UNKNOWN"),
  context: scopeContext, collection_method: detail, confirmed_ability: truthSchema, owner: detail, period: nullable(period),
  units: detail, design_fitness: truthSchema, limitations: detail, positive_unavailability: detail, own_cause_ref: cause,
}));
const method = qualified("F5Method", shape({
  indicator_ref: indicatorRef, measurement_method_status: oneOf("REPRODUCIBLE_AND_VALIDATED", "REPRODUCIBLE_WITH_MINOR_LIMITATIONS",
    "DEFINED_WITH_MATERIAL_LIMITATIONS", "WEAKLY_REPRODUCIBLE_OR_INDIRECT", "NO_RELIABLE_METHOD", "UNKNOWN"),
  method_definition: detail, level_justification: detail, own_cause_ref: cause,
}));
const comparison = qualified("F5Comparability", shape({
  indicator_ref: indicatorRef, before_after_comparability_level: oneOf("DIRECTLY_COMPARABLE", "COMPARABLE_WITH_MINOR_ADJUSTMENT",
    "COMPARABLE_WITH_MATERIAL_ADJUSTMENT", "LIMITED_COMPARABILITY", "NOT_COMPARABLE", "UNKNOWN"),
  indicator_definition: id, units: id, context: scopeContext, baseline_window: period, post_exposure_window: period,
  changed_case_mix: id, adjustments: id, residual_comparability: id, own_cause_ref: cause,
}));
const attribution = qualified("F5Attribution", shape({
  effect_ref: effectRef, context: scopeContext, indicator_refs: list(indicatorRef),
  effect_attribution_level: oneOf("DIRECTLY_ATTRIBUTABLE", "ATTRIBUTABLE_WITH_CONTROLS", "PLAUSIBLE_WITH_MATERIAL_CONFOUNDERS",
    "LIMITED_ATTRIBUTION", "NOT_ATTRIBUTABLE", "UNKNOWN"),
  intervention_effect_link: id, material_confounder_review: id, material_confounders_resolved_for_classification: truthSchema,
  controls: detail, level_justification: id, own_cause_ref: cause,
}));
const design = qualified("MeasurementDesign", shape({
  design_id: id, version: id, effect_ref: effectRef, context: scopeContext, selected: truthSchema,
  indicator_set_mode: mode, formal_indicator_refs: list(indicatorRef), indicators: list(indicator),
  source_completeness: completenessSchema, source_completeness_evidence_refs: evidence, measurement_sources: list(source),
  exposure, baseline_specs: list(baseline), method_specs: list(method), comparability_specs: list(comparison), attribution_specs: list(attribution),
  attribution_mode: oneOf("SHARED_PROVEN_WHOLE_DESIGN", "INDICATOR_SPECIFIC_STRICT_MIN"),
  alternative_review_ref: nullable(ref("AlternativeReview")),
}));
const collection = <K extends string, T>(kind: K, item: (value: unknown) => value is T) =>
  qualified(kind, shape({ items: list(item), completeness: completenessSchema, completeness_evidence_refs: evidence }));
export const f5Effects = collection("F5ExpectedEffects", effect);
export const f5Designs = collection("F5MeasurementDesigns", design);
export const f5Freeze = qualified("AssessmentDefinitionFreeze", shape({
  context: scopeContext, frozen_at: timestamp, effect_set_ref: ref("F5ExpectedEffects"),
  effect_roles: list(shape({ effect_ref: effectRef, role })),
  selections: list(shape({ effect_ref: effectRef, design_ref: designRef, indicator_set_mode: mode, formal_indicator_refs: list(indicatorRef) })),
}));
export type F5Design = Checked<typeof design>;
export type F5Indicator = Checked<typeof indicator>;
export const f5Schemas = { [f5Descriptors.effects]: f5Effects, [f5Descriptors.designs]: f5Designs, [f5Descriptors.freeze]: f5Freeze };
export const f5RecordDomains: Readonly<Record<string, typeof f5Domains[keyof typeof f5Domains]>> = {
  F5ExpectedEffects: f5Domains.effect, ExpectedEffect: f5Domains.effect, F5MeasurementDesigns: f5Domains.design,
  AssessmentDefinitionFreeze: f5Domains.design, MeasurementDesign: f5Domains.design, F5Indicator: f5Domains.design,
  F5ProxyQualification: f5Domains.design, F5Exposure: f5Domains.source, F5Baseline: f5Domains.source,
  F5MeasurementSource: f5Domains.source, F5Method: f5Domains.design, F5Comparability: f5Domains.design, F5Attribution: f5Domains.design,
};
export const f5RecordSchemas = {
  F5ExpectedEffects: f5Effects, F5MeasurementDesigns: f5Designs, AssessmentDefinitionFreeze: f5Freeze,
  ExpectedEffect: effect, MeasurementDesign: design, F5Indicator: indicator, F5ProxyQualification: proxy, F5Exposure: exposure,
  F5Baseline: baseline, F5MeasurementSource: source, F5Method: method, F5Comparability: comparison, F5Attribution: attribution,
};
