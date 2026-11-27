import { anyRef, id, list, nullable, oneOf, period, recordDefinition, shape, typedRef, type Check } from "./input-data";

export type Checked<S> = S extends Check<infer T> ? T : never;
export const F1_DESCRIPTORS = Object.freeze({
  groups: "#/criteria/F1/inputs/required_data_requirement_groups",
  plans: "#/criteria/F1/inputs/selected_sourcing_plans",
  critical: "#/criteria/F1/inputs/critical_analysis",
});
export const truthSchema = oneOf("TRUE", "FALSE", "UNKNOWN");
export const completenessSchema = oneOf("COMPLETE", "INCOMPLETE", "UNKNOWN");
const evidenceRefs = list(typedRef("Evidence"));
export const proofSchema = shape({
  proposition_ref: typedRef("Proposition"),
  confirmation_ref: typedRef("ConfirmationRecord"),
  qualification_ref: typedRef("EvidenceQualification"),
  evidence_refs: evidenceRefs,
});
export type F1Proof = Checked<typeof proofSchema>;
export const qualified = <K extends string, T>(kind: K, value: Check<T>) => recordDefinition(shape({
  ref: typedRef(kind), context_ref: typedRef("AssessmentContext"), value, proof: nullable(proofSchema),
}));
const count = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const criticality = nullable(oneOf("CRITICAL", "NON_CRITICAL"));
export const dimensionNames = ["STRUCTURE", "QUALITY", "SEMANTIC_FIT", "CONSISTENCY", "FRESHNESS"] as const;
const readinessDimension = qualified("ReadinessDimension", shape({
  dimension: oneOf(...dimensionNames),
  required_property: id, observed_state: id, transformation_remediability: id, fitness_scope: typedRef("AssessmentScope"),
  state: oneOf("AS_IS_FIT", "MINOR_PREPARATION", "MODERATE_PREPARATION", "MAJOR_PREPARATION", "NOT_REMEDIABLE", "UNKNOWN"),
  data_freshness_fit: nullable(oneOf("FIT", "PARTIALLY_FIT", "NOT_FIT", "UNKNOWN")),
}));
const access = qualified("F1ResourceAccess", shape({
  level: oneOf("ROUTINELY_AVAILABLE", "AVAILABLE_WITH_STANDARD_RETRIEVAL", "MATERIALLY_CONSTRAINED_ACCESS",
    "EXCEPTIONAL_OR_LIMITED_ACCESS", "CONFIRMED_UNAVAILABLE", "UNKNOWN"),
  source_owner: id, required_resource: id, verified_retrieval_method: id, retrieval_conditions: id,
}));
const unit = shape({
  id, status: oneOf("PRESENT", "CONFIRMED_ABSENT", "UNKNOWN"), evidence_refs: evidenceRefs,
});
const groupValueFields = {
  purpose: id,
  coverage_basis: oneOf("REQUIRED_FIELDS", "REQUIRED_CASES", "REQUIRED_RECORDS", "REQUIRED_DATASETS", "OTHER_DEFINED"),
  total_required_units: count, covered_required_units: count, units: list(unit),
  criticality, selected_sourcing_plan_ref: typedRef("SourcingPlan"),
  scope: typedRef("AssessmentScope"), period, population: id,
  completeness: completenessSchema, completeness_evidence_refs: evidenceRefs,
  requirement_universe: id, covered_unit_meaning: id, period_boundaries: period,
  other_defined: nullable(shape({ unit: id, population: id, counting_rule: id })),
  coverage_proof: nullable(proofSchema), access, readiness_dimensions: list(readinessDimension),
};
export const groupSchema = qualified("DataRequirementGroup", shape(groupValueFields));
export type F1Group = Checked<typeof groupSchema>;
const planSchema = qualified("SourcingPlan", shape({
  selected: (value): value is boolean => typeof value === "boolean",
  bindings: list(shape({ group_ref: typedRef("DataRequirementGroup"), source_ref: typedRef("Evidence"), role: oneOf("PRIMARY", "JOINT_REQUIRED", "SUBSTITUTE_SELECTED") })),
  resulting_required_group_refs: list(typedRef("DataRequirementGroup")),
  alternative_review_ref: typedRef("AlternativeReview"),
}));
export type F1Plan = Checked<typeof planSchema>;

export const reviewSchema = qualified("AlternativeReview", shape({
  subject_ref: anyRef, scope: typedRef("AssessmentScope"),
  search_boundaries: id, reviewed_classes: list(id),
  admissible_options: list(shape({ option_ref: anyRef, viable: truthSchema, rationale: id, evidence_refs: evidenceRefs })),
  inclusion_exclusion_rationales: list(id), evidence_dispositions: list(shape({ evidence_ref: typedRef("Evidence"), rationale: id })),
  completeness: completenessSchema, completeness_confirmation_ref: typedRef("ConfirmationRecord"),
  preserves_hypothesis_and_scope: truthSchema,
}));
export type F1Review = Checked<typeof reviewSchema>;
const relevanceSchema = qualified("F1RelevanceQualification", shape({
  profile: oneOf("f1-critical-relevance-v1"), hypothesis_ref: typedRef("Hypothesis"),
  scope_ref: typedRef("AssessmentScope"), required_group_refs: list(typedRef("DataRequirementGroup")),
  can_affect_result: truthSchema,
}));
const criticalNeedSchema = qualified("F1CriticalNeed", shape({
  group_ref: typedRef("DataRequirementGroup"), criticality,
  objective_resource_unavailable: truthSchema,
  viable_substitute: truthSchema, substitute_remediation_review_ref: nullable(typedRef("AlternativeReview")),
  cause_ref: nullable(typedRef("AtomicRootCause")),
}));
export const criticalSchema = qualified("F1CriticalAnalysis", shape({
  profile: oneOf("f1-critical-analysis-v1"), hypothesis_ref: typedRef("Hypothesis"),
  scope_ref: typedRef("AssessmentScope"), required_group_refs: list(typedRef("DataRequirementGroup")),
  completeness: completenessSchema, completeness_evidence_refs: evidenceRefs,
  relevance: relevanceSchema, needs: list(criticalNeedSchema), reviews: list(reviewSchema),
}));
export type F1CriticalAnalysis = Checked<typeof criticalSchema>;
const collection = <K extends string, T>(kind: K, item: Check<T>) => qualified(kind, shape({
  items: list(item), completeness: completenessSchema, completeness_evidence_refs: evidenceRefs,
}));
export const groupsSchema = collection("F1RequirementGroups", groupSchema);
export const plansSchema = qualified("F1SourcingPlans", shape({
  items: list(planSchema), completeness: completenessSchema, completeness_evidence_refs: evidenceRefs, reviews: list(reviewSchema),
}));
export type F1Groups = Checked<typeof groupsSchema>;
export type F1Plans = Checked<typeof plansSchema>;
export const f1Schemas = Object.freeze({
  [F1_DESCRIPTORS.groups]: groupsSchema,
  [F1_DESCRIPTORS.plans]: plansSchema,
  [F1_DESCRIPTORS.critical]: criticalSchema,
});
export function isF1StructuredValue(descriptor: string, value: unknown): boolean {
  return Object.hasOwn(f1Schemas, descriptor) && f1Schemas[descriptor as keyof typeof f1Schemas](value);
}

/** The independently qualified coverage input excludes access/readiness and their unrelated subjects. */
export function groupCoverageValue(group: F1Group) {
  const { purpose, coverage_basis, total_required_units, covered_required_units, units, scope, period,
    population, completeness, completeness_evidence_refs, requirement_universe, covered_unit_meaning,
    period_boundaries, other_defined } = group.value;
  return { purpose, coverage_basis, total_required_units, covered_required_units, units, scope, period,
    population, completeness, completeness_evidence_refs, requirement_universe, covered_unit_meaning,
    period_boundaries, other_defined };
}

export const f1RecordSchemas = Object.freeze({
  DataRequirementGroup: groupSchema, SourcingPlan: planSchema, ReadinessDimension: readinessDimension,
  F1ResourceAccess: access, AlternativeReview: reviewSchema, F1RelevanceQualification: relevanceSchema,
  F1CriticalNeed: criticalNeedSchema, F1CriticalAnalysis: criticalSchema,
  F1RequirementGroups: groupsSchema, F1SourcingPlans: plansSchema,
});
