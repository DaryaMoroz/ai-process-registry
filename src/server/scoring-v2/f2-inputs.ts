import { qualified, completenessSchema, truthSchema } from "./f1-inputs";
import { list, shape, typedRef, oneOf, nullable, id, yesNo, type Check } from "./input-data";

export const f2Descriptors = {
  required: "#/criteria/F2/inputs/required_integrations",
  paths: "#/criteria/F2/inputs/integration_paths",
  architecture: "#/criteria/F2/inputs/selected_architecture",
} as const;

const evidence = list(typedRef("Evidence"));
const interactionRef = typedRef("IntegrationRequirement");
const pathRef = typedRef("IntegrationPath");
const causeRef = nullable(typedRef("AtomicRootCause"));
const requirement = qualified("IntegrationRequirement", shape({
  source_system: id, target_system: id, purpose: id, criticality: oneOf("CRITICAL", "MATERIAL", "OPTIONAL", "UNKNOWN"),
}));
export const f2Components = {
  INTERFACE: oneOf("STANDARD_DOCUMENTED", "CUSTOM_DOCUMENTED", "LEGACY_DOCUMENTED", "LEGACY_OR_UNDOCUMENTED", "UNKNOWN"),
  FORMAT: oneOf("COMPATIBLE", "MINOR_TRANSFORMATION", "MATERIAL_TRANSFORMATION", "MAJOR_TRANSFORMATION", "INCOMPATIBLE", "UNKNOWN"),
  ADAPTER: oneOf("NONE", "CONFIGURATION_ONLY", "CUSTOM_STANDARD_PATTERN", "CUSTOM_COMPLEX", "NO_VIABLE_ADAPTER", "UNKNOWN"),
  RELIABILITY: oneOf("PROVEN_FOR_REQUIRED_MODE", "PROVEN_WITH_MINOR_LIMITATIONS", "PROVEN_WITH_MATERIAL_LIMITATIONS",
    "UNPROVEN_BUT_TECHNICALLY_PLAUSIBLE", "CONFIRMED_INADEQUATE", "UNKNOWN"),
};
const path = qualified("IntegrationPath", shape({
  interaction_ref: interactionRef, role: oneOf("PRIMARY_PATH", "ALTERNATIVE_FULL_PATH", "DEGRADED_PATH"),
  selection: yesNo, service: oneOf("FULL", "DEGRADED", "UNKNOWN"),
  technical_mechanism_status: oneOf("AVAILABLE", "CONFIRMED_UNAVAILABLE", "UNKNOWN"), viability: truthSchema,
  degradation_cause_ref: causeRef,
  // A joint combination is one effective path with its own qualified component outputs.
  joint_required_member_refs: list(pathRef),
  interface_standardization_level: nullable(qualified("F2Interface", f2Components.INTERFACE)),
  format_compatibility_level: nullable(qualified("F2Format", f2Components.FORMAT)),
  adapter_complexity_level: nullable(qualified("F2Adapter", f2Components.ADAPTER)),
  exchange_reliability_level: nullable(qualified("F2Reliability", f2Components.RELIABILITY)),
}));
const review = qualified("F2AlternativeReview", shape({
  interaction_ref: interactionRef, scope_ref: typedRef("AssessmentScope"),
  search_boundaries: id, reviewed_classes: list(id), admissible_options: list(shape({
    path_ref: pathRef, service: oneOf("FULL", "DEGRADED"), viability: truthSchema, preserves_scope: truthSchema, rationale: id,
  })),
  inclusion_exclusion_rationales: list(id), evidence_dispositions: list(shape({ evidence_ref: typedRef("Evidence"), rationale: id })),
  completeness: completenessSchema, preserves_current_hypothesis_scope: truthSchema,
  no_viable_full_path: qualified("F2NoViableFullPath", truthSchema),
  no_viable_degraded_path: qualified("F2NoViableDegradedPath", truthSchema),
  no_viable_substitute: qualified("F2NoViableSubstitute", truthSchema),
  own_cause_ref: causeRef,
}));
const architecture = qualified("F2Architecture", shape({
  hypothesis_ref: typedRef("Hypothesis"), scope_ref: typedRef("AssessmentScope"),
  interaction_refs: list(interactionRef), effective_path_refs: list(pathRef), reviews: list(review),
  topology: qualified("F2TopologyDrivers", shape({
    unmanageable_in_scope_confirmed: truthSchema, architecture_viable: truthSchema,
    transactional_consistency: truthSchema, cross_failure_coordination: truthSchema, central_orchestration: truthSchema, cycle: truthSchema,
    bounded_coordination_driver: truthSchema, independent_interaction_refs: list(interactionRef),
  })),
}));
const collection = <K extends string, T>(kind: K, item: Check<T>) => qualified(kind, shape({
  items: list(item), completeness: completenessSchema, completeness_evidence_refs: evidence,
}));
export const f2Requirements = collection("F2Requirements", requirement);
export const f2Paths = collection("F2Paths", path);
export const f2Architecture = collection("F2SelectedArchitecture", architecture);
export const f2Schemas = {
  [f2Descriptors.required]: f2Requirements, [f2Descriptors.paths]: f2Paths, [f2Descriptors.architecture]: f2Architecture,
};
export const f2RecordSchemas = {
  F2Requirements: f2Requirements, F2Paths: f2Paths, F2SelectedArchitecture: f2Architecture,
  IntegrationRequirement: requirement, IntegrationPath: path, F2Architecture: architecture, F2AlternativeReview: review,
};
