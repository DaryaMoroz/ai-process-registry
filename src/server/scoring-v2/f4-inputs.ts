
import { qualified, completenessSchema, truthSchema, type Checked } from "./f1-inputs";
import { id, list, nullable, oneOf, shape, typedRef } from "./input-data";
import type { F1CheckRecord } from "./f1-kernel";

export const f4Descriptors = {
  reviews: "#/criteria/F4/inputs/constraint_domain_reviews",
  constraints: "#/criteria/F4/inputs/mandatory_constraints",
} as const;

export const coreDomains = {
  LEGAL_REGULATORY: "legal_regulatory_mandatory",
  INFORMATION_SECURITY: "information_security_personal_data",
  PERSONAL_DATA: "information_security_personal_data",
  MANDATORY_HUMAN_ROLE: "legal_regulatory_mandatory",
  MANDATORY_PROCESS_RULES: "legal_regulatory_mandatory",
  EXTERNAL_PARTIES: "external_authority_requirement",
  AUTHORITY_AND_MANDATE: "external_authority_requirement",
} as const satisfies Record<string, Parameters<F1CheckRecord>[1]>;

export const f4Authority = oneOf("legal_regulatory_mandatory", "information_security_personal_data", "external_authority_requirement");
export const f4ReviewRule = "#/criteria/F4/rules/F4_DOMAIN_REVIEW_v2.0";

const evidence = list(typedRef("Evidence"));
const source = typedRef("AuthoritativeSource");
const scope = typedRef("AssessmentScope");
const hypothesis = typedRef("Hypothesis");
const constraintRef = typedRef("MandatoryConstraint");
const pathRef = typedRef("F4CompliantPath");
const resolution = oneOf("ACCOMMODATED_AS_IS", "MINOR_INTERNAL_ADAPTATION", "MATERIAL_INTERNAL_ADAPTATION",
  "EXTERNAL_OR_NORMATIVE_CHANGE", "NO_COMPLIANT_PATH", "UNKNOWN");
const effect = oneOf("ACCOMMODATED_BY_CURRENT_DESIGN", "MINOR_ADAPTATION_REQUIRED", "MATERIAL_ADAPTATION_OR_SCOPE_LIMITATION",
  "EXTERNAL_OR_NORMATIVE_CHANGE_REQUIRED", "TARGET_CHANGE_PROHIBITED", "UNKNOWN");
const reviewItem = qualified("F4ReviewItem", shape({
  obligation_id: id,
  status: oneOf("CANDIDATE", "ADMITTED", "RESOLVED", "REJECTED_AS_IRRELEVANT"),
  candidate_evidence: oneOf("UNSUPPORTED", "EVIDENCE_ATTACHED"),
  candidate_evidence_refs: nullable(evidence),
  source_refs: nullable(list(source)),
  disposition: nullable(id),
  constraint_refs: list(constraintRef),
}));
const review = qualified("ConstraintDomainReview", shape({
  domain_id: id, authority_domain: f4Authority,
  domain_applicability: oneOf("APPLIES", "CONFIRMED_NOT_APPLICABLE", "UNKNOWN"),
  domain_review_completeness: completenessSchema,
  domain_review_outcome: oneOf("NO_MATERIAL_CONSTRAINT", "CONSTRAINTS_IDENTIFIED", "UNKNOWN"),
  hypothesis_ref: hypothesis, reviewed_scope: scope,
  sources_currentness: list(source),
  relevant_obligations: list(id), review_items: list(reviewItem),
  additional_domain: nullable(shape({
    name: id, definition: id, reason_not_covered: id, owner: id,
    source_classes: list(oneOf("registry", "interview", "document", "system_data")),
    confirmed_relevance: truthSchema,
  })),
}));
const path = qualified("F4CompliantPath", shape({
  authority_domain: f4Authority,
  hypothesis_ref: hypothesis, scope_ref: scope, path_context: shape({ design_id: id, design_version: id }),
  hypothesis_preservation_status: oneOf("PRESERVES_ESSENTIAL_MEANING", "CHANGES_HYPOTHESIS", "UNKNOWN"),
  approval_kind: nullable(oneOf("ROUTINE_EXISTING_PROCEDURE", "SPECIAL_EXTERNAL_DECISION", "NORMATIVE_CHANGE", "MANDATE_CHANGE", "UNKNOWN")),
  resolution_mode: resolution, effect,
  current_design_compliant: truthSchema, minor_design_adaptation: nullable(id),
  material_internal_adaptation_or_scope_limitation: nullable(id), existing_authority: truthSchema,
  legitimate_special_external_normative_or_mandate_path: nullable(id),
}));
const negativeReview = qualified("F4NoPreservingPathReview", shape({
  authority_domain: f4Authority,
  hypothesis_ref: hypothesis, scope_ref: scope, applicable_prohibition: id, essential_hypothesis_affected: truthSchema,
  internal_paths_review: id, external_normative_paths_review: id,
  review_completeness: completenessSchema, no_preserving_compliant_path: truthSchema,
}));
const constraint = qualified("MandatoryConstraint", shape({
  constraint_id: id, domain_id: id, authority_domain: f4Authority,
  concrete_obligation: id, competent_source: source,
  applicability: oneOf("APPLIES", "UNKNOWN"), mandatory: truthSchema,
  subject_bounds: scope, hypothesis_connection: hypothesis, own_cause_ref: typedRef("AtomicRootCause"),
  resolution_mode: resolution, effect,
  compliant_path_review: shape({
    paths: list(path), selected_path_ref: nullable(pathRef), no_preserving_path: nullable(negativeReview),
  }),
}));
const collection = <K extends string, T>(kind: K, item: (x: unknown) => x is T) => qualified(kind, shape({
  authority_domain: f4Authority, items: list(item), completeness: completenessSchema, completeness_evidence_refs: evidence,
}));
export const f4Reviews = collection("F4ConstraintDomainReviews", review);
export const f4Constraints = collection("F4MandatoryConstraints", constraint);
export type F4Review = Checked<typeof review>;
export const f4Schemas = { [f4Descriptors.reviews]: f4Reviews, [f4Descriptors.constraints]: f4Constraints };
export const f4RecordSchemas = {
  F4ConstraintDomainReviews: f4Reviews, F4MandatoryConstraints: f4Constraints, ConstraintDomainReview: review,
  F4ReviewItem: reviewItem, MandatoryConstraint: constraint, F4CompliantPath: path, F4NoPreservingPathReview: negativeReview,
};
