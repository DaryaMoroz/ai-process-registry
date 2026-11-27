import { qualified, truthSchema, completenessSchema, type Checked } from "./f1-inputs";
import { id, list, nullable, oneOf, shape, typedRef } from "./input-data";

export const f3Descriptors = {
  capabilities: "#/criteria/F3/inputs/required_technical_capabilities",
  components: "#/criteria/F3/inputs/technical_components",
  criteria: "#/criteria/F3/inputs/technical_success_criteria",
  uncertainties: "#/criteria/F3/inputs/remaining_technical_uncertainties",
} as const;
const criticality = oneOf("CRITICAL", "MATERIAL", "OPTIONAL", "UNKNOWN");
const capabilityRef = typedRef("TechnicalCapability");
const componentRef = typedRef("TechnicalComponent");
const criterionRef = typedRef("TechnicalSuccessCriterion");
const scopeRef = typedRef("AssessmentScope");
const evidenceRefs = list(typedRef("Evidence"));
const collection = <K extends string, T>(kind: K, item: (x: unknown) => x is T) => qualified(kind, shape({
  items: list(item), completeness: completenessSchema, completeness_evidence_refs: evidenceRefs,
}));
const capability = qualified("TechnicalCapability", shape({
  purpose: id, success_condition: id, criticality, hypothesis_ref: typedRef("Hypothesis"), scope_ref: scopeRef,
}));
export const dimensions = ["FUNCTIONAL_TASK", "INPUT_CHARACTERISTICS", "SCALE_AND_LOAD", "QUALITY_OR_ACCURACY_REQUIREMENTS",
  "RUNTIME_ENVIRONMENT", "INTEGRATION_DEPENDENCIES", "RELIABILITY_AND_AVAILABILITY_REQUIREMENTS", "TECHNICAL_SECURITY_CONSTRAINTS"] as const;
const dimension = qualified("F3ComparabilityDimension", shape({
  dimension: oneOf(...dimensions),
  state: oneOf("MATCH", "MATERIAL_DIFFERENCE_ADDRESSED", "MATERIAL_DIFFERENCE_UNRESOLVED", "UNKNOWN", "CONFIRMED_NOT_APPLICABLE"),
  addressed_evidence_refs: nullable(evidenceRefs),
}));
const maturity = qualified("F3Maturity", oneOf("STANDARD_PROVEN", "PROVEN_IN_COMPARABLE_CONTEXT",
  "ESTABLISHED_REQUIRING_MATERIAL_ADAPTATION", "EXPERIMENTAL_BUT_TECHNICALLY_GROUNDED",
  "RESEARCH_GRADE_OR_NO_ESTABLISHED_METHOD", "UNKNOWN"));
const supporting = qualified("F3SupportingMandatory", truthSchema);
const validTest = qualified("F3ValidTestAnalysis", truthSchema);
const component = qualified("TechnicalComponent", shape({
  purpose: id, criticality, main_technical_interaction_logic: id,
  capability_bindings: list(shape({
    capability_ref: capabilityRef, role: oneOf("PRIMARY", "JOINT_REQUIRED", "SUPPORTING", "ALTERNATIVE_NOT_SELECTED"),
    supporting_mandatory: nullable(supporting),
  })),
  maturity: nullable(maturity),
  comparability: list(dimension),
}));
const remediation = qualified("F3Remediation", shape({
  status: oneOf("BOUNDED_REMEDIATION_AVAILABLE", "NO_BOUNDED_REMEDIATION_IDENTIFIED_CONFIRMED", "UNKNOWN"),
  assessed_bounds: id, can_satisfy_selected_approach: truthSchema,
}));
const success = qualified("TechnicalSuccessCriterion", shape({
  capability_ref: capabilityRef, component_ref: componentRef, tested_proposition: typedRef("Proposition"),
  target_condition: id, acceptance_condition: id, test_method: id,
  state: oneOf("TARGET_PASSED", "COMPARABLE_PASSED", "NOT_YET_VALIDATED_BUT_TESTABLE", "CONFIRMED_FAILED", "UNKNOWN"),
  bounded_method: nullable(id), valid_test_analysis: nullable(validTest),
  cause_ref: nullable(typedRef("AtomicRootCause")), remediation: nullable(remediation),
}));
const uncertainty = qualified("F3RemainingUncertainty", shape({
  capability_ref: capabilityRef, component_ref: componentRef, scope_ref: scopeRef,
  tested_uncertainty: id, success_criteria: list(criterionRef),
  level: oneOf("CONFIRMATORY_TEST", "BOUNDED_POC", "CRITICAL_POC", "R_AND_D", "UNKNOWN"),
}));
const absence = qualified("F3NoMaterialUncertainty", shape({ component_ref: componentRef, scope_ref: scopeRef }));
export const f3Capabilities = collection("F3Capabilities", capability);
export const f3Components = collection("F3Components", component);
export const f3Criteria = collection("F3Criteria", success);
export const f3Uncertainties = qualified("F3Uncertainties", shape({
  items: list(uncertainty), completeness: completenessSchema, completeness_evidence_refs: evidenceRefs,
  confirmed_no_remaining_material_uncertainty: list(absence),
}));
export type F3Component = Checked<typeof component>;
export const f3Schemas = {
  [f3Descriptors.capabilities]: f3Capabilities, [f3Descriptors.components]: f3Components,
  [f3Descriptors.criteria]: f3Criteria, [f3Descriptors.uncertainties]: f3Uncertainties,
};
export const f3RecordSchemas = {
  F3Capabilities: f3Capabilities, F3Components: f3Components, F3Criteria: f3Criteria, F3Uncertainties: f3Uncertainties,
  TechnicalCapability: capability, TechnicalComponent: component, TechnicalSuccessCriterion: success,
  F3RemainingUncertainty: uncertainty, F3ComparabilityDimension: dimension, F3Remediation: remediation,
  F3NoMaterialUncertainty: absence,
  F3Maturity: maturity, F3SupportingMandatory: supporting, F3ValidTestAnalysis: validTest,
};
