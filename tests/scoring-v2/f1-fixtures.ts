import { ASSESSMENT_INPUT_VERSION, assessmentSnapshotHash, bindAssessmentV2 } from "../../src/server/scoring-v2/binder";
import { F1_DESCRIPTORS, dimensionNames, groupCoverageValue, type F1Group } from "../../src/server/scoring-v2/f1-inputs";
import { f1ValueHash } from "../../src/server/scoring-v2/f1-kernel";
import { captureInputData } from "../../src/server/scoring-v2/input-data";
import { validateConfigV2 } from "../../src/server/scoring-v2/validator";
import { frozenCandidate } from "./mutations";

const validated = validateConfigV2(frozenCandidate());
if (!validated.ok) throw new Error("Pinned config must compile.");
export const config = validated.config;
const ref = <K extends string>(record_type: K, id: string, version = "1") => ({ record_type, id, version });
const now = "2026-11-26T12:00:00+03:00";
const period = { from: "2026-01-01T00:00:00Z", until: "2026-12-31T00:00:00Z" };
export const context = {
  ref: ref("AssessmentContext", "ctx"), process_id: "p", primary_analysis_unit_id: "au", period, population: "cases", case_unit: "case",
  hypothesis_ref: ref("Hypothesis", "h"), scope_ref: ref("AssessmentScope", "scope"), process_context_ref: ref("ProcessContext", "pc"),
  system_ids: [], organization_ids: [], included_actions: ["step"], excluded_actions: [], included_stages: ["stage"],
  excluded_stages: [], included_cases: ["case"], excluded_cases: [],
};
const versions = { methodology_version: "2.0", config_version: "2.0.0", config_schema_version: "1.0.0",
  evidence_policy_version: "2.0.0", confirmation_policy_version: "2.0.0", engine_version: "c1-f1",
  input_contract_version: ASSESSMENT_INPUT_VERSION, result_contract_version: "future",
  numeric_profile_version: "numeric-profile-v1", binding_catalog_version: config.profile.version,
  canonicalization_version: "registry.scoring-v2.input-c14n.v1" };
const business = "business_requirement_scope_criticality";
const data = "data_existence_coverage_availability_quality";
type Domain = typeof business | typeof data | "legal_regulatory_mandatory" | "integration_interface_system" | "technical_maturity_validation"
  | "information_security_personal_data" | "external_authority_requirement"
  | "expected_effect_kpi_meaning" | "measurement_design_comparability_attribution" | "measurement_baseline_source";
export type Options = {
  percent?: number; groupCount?: number; secondPercent?: number; unknownUnit?: boolean; zeroDenominator?: boolean;
  coverageCounts?: { total: number; covered: number };
  critical?: boolean; relevance?: "TRUE" | "FALSE" | "UNKNOWN"; reviewComplete?: boolean; viable?: "TRUE" | "FALSE" | "UNKNOWN";
  unavailable?: "TRUE" | "FALSE" | "UNKNOWN"; owner?: "F1" | "F4" | "UNKNOWN"; access?: string;
  readiness?: string; allExcluded?: boolean; excludeDimension?: string; unknownApplicability?: boolean; missingDimension?: boolean;
  freshness?: string; joint?: boolean; emptyGroups?: boolean; complete?: boolean;
};
export function fixture(options: Options = {}, includeF2Authority = false, includeF3Authority = false, includeF4Authority = false, includeF5Authority = false) {
  const records: Record<string, unknown>[] = [];
  const evidence = ref("Evidence", "source");
  records.push({ ref: evidence, content: "Captured structured evidence for this assessment." });
  const scope = { process_ids: ["p"], system_ids: [], organization_ids: [] };
  const f4Authority = includeF4Authority ? [["information_security_personal_data", "information_security"],
    ["external_authority_requirement", "external_authority_representative"]] as const : [];
  const f5Authority = includeF5Authority ? [["expected_effect_kpi_meaning", "process_owner"],
    ["measurement_design_comparability_attribution", "analyst"], ["measurement_baseline_source", "data_owner"]] as const : [];
  const roleId = (domain: Domain, role: string) => f5Authority.some(([topic]) => topic === domain) ? domain + "-" + role : role;
  for (const [domain, role] of [[business, "process_owner"], [data, "data_owner"], ["legal_regulatory_mandatory", "legal_expert"], ...(includeF2Authority ? [["integration_interface_system", "system_owner"]] as const : []), ...(includeF3Authority ? [["technical_maturity_validation", "technical_expert"]] as const : []), ...f4Authority, ...f5Authority] as const) {
    const actor = "actor-" + role;
    const grant = ref("AuthorityGrant", roleId(domain, role));
    const binding = ref("ActorRoleBinding", roleId(domain, role));
    const capability = ref("CapabilityGrant", roleId(domain, role));
    records.push({ ref: grant, actor_id: actor, issuer_id: "verified-issuer", domain, domain_role: role,
      authorization_scope: scope, period, verified_at: period.from, status: "VERIFIED_ACTIVE", revoked_at: null,
      delegated_from_ref: null, evidence_refs: [evidence] });
    records.push({ ref: binding, actor_id: actor, domain, domain_role: role, authorization_scope: scope,
      authority_basis_ref: grant, binding_status: "VERIFIED_ACTIVE", period, verified_at: period.from, revoked_at: null });
    records.push({ ref: capability, actor_id: actor, capability: "CONFIRM", period, scope, status: "VERIFIED_ACTIVE",
      verified_at: period.from, revoked_at: null, evidence_refs: [evidence] });
    records.push({ ref: ref("ConfirmationPolicy", domain), domain, scope, mode: "AUTHORITATIVE_SOURCE_OR_ROLE",
      allowed_basis: ["AUTHORITATIVE_SOURCE_ATTESTATION", "HUMAN_CONFIRMATION"], role_groups: [[role]], distinct_actor_required: false,
      source_authority_requirements: { source_types: ["interview"], issuer_ids: ["issuer"] } });
    records.push({ ref: ref("AuthoritativeSource", domain), source_type: "interview", authority_domain: domain, issuer_id: "issuer",
      effective_period: period, status: "CURRENT", scope_of_authority: scope, source_ref: evidence });
  }
  let serial = 0;
  function sign<K extends string, V>(kind: K, id: string, value: V, domain: Domain = data,
    applicability = "APPLIES", subjectType = "FACT", hash = f1ValueHash(value),
    factBinding?: { descriptor_ref: string; unit: string }) {
    const key = id + "-" + serial++;
    const proposition = ref("Proposition", key);
    const confirmation = ref("ConfirmationRecord", key);
    const qualification = ref("EvidenceQualification", key);
    const attestation = ref("ExactAttestation", key);
    const role = domain === business ? "process_owner" : domain === data ? "data_owner" : domain === "integration_interface_system" ? "system_owner" : domain === "technical_maturity_validation" ? "technical_expert"
      : domain === "information_security_personal_data" ? "information_security"
        : domain === "external_authority_requirement" ? "external_authority_representative"
          : domain === "expected_effect_kpi_meaning" ? "process_owner" : domain === "measurement_design_comparability_attribution" ? "analyst"
            : domain === "measurement_baseline_source" ? "data_owner" : "legal_expert";
    records.push({ ref: proposition, domain, context_ref: context.ref, scope: { process_id: "p", system_ids: [], organization_ids: [] },
      period, value_sha256: hash, ...(factBinding ? { fact_binding: factBinding } : {}) });
    records.push({ ref: attestation, source_ref: ref("AuthoritativeSource", domain), proposition_ref: proposition,
      value_sha256: hash, content_ref: evidence, extraction_kind: "VERIFIED_EXACT" });
    records.push({ ref: confirmation, proposition_ref: proposition, context_ref: context.ref,
      policy_ref: ref("ConfirmationPolicy", domain), timestamp: now, evidence_refs: [evidence], decision: "CONFIRMED",
      basis: "AUTHORITATIVE_SOURCE_ATTESTATION", source_ref: ref("AuthoritativeSource", domain), attestation_ref: attestation });
    records.push({ ref: qualification, proposition_ref: proposition, context_ref: context.ref, period,
      population: context.population, case_unit: context.case_unit, scope, evidence_refs: [evidence],
      applicability, validity: "VALID_FOR_CONTEXT", subject_type: subjectType, policy_ref: ref("ConfirmationPolicy", domain),
      qualifiers: [{ actor_id: "actor-" + role, role_binding_ref: ref("ActorRoleBinding", roleId(domain, role)),
        capability_ref: ref("CapabilityGrant", roleId(domain, role)), timestamp: now, evidence_refs: [evidence] }], timestamp: now });
    return { ref: ref(kind, id), context_ref: context.ref, value, proof: {
      proposition_ref: proposition, confirmation_ref: confirmation, qualification_ref: qualification, evidence_refs: [evidence],
    } };
  }

  const groups = [];
  const plans = [];
  const reviews = [];
  const needs = [];
  const groupCount = options.groupCount ?? 1;
  for (let index = 0; index < groupCount; index++) {
    const gid = "g" + index, pid = "plan" + index;
    const covered = options.coverageCounts?.covered ?? (index === 1 ? options.secondPercent ?? 30 : options.percent ?? 100);
    const total = options.zeroDenominator ? 0 : options.coverageCounts?.total ?? 100;
    const dimensions = dimensionNames.filter((_, i) => !(options.missingDimension && i === 0)).map(dimension => sign(
      "ReadinessDimension", gid + "-" + dimension, {
        dimension, required_property: "required property", observed_state: "observed", transformation_remediability: "qualified preparation",
        fitness_scope: context.scope_ref, state: options.readiness ?? "AS_IS_FIT",
        data_freshness_fit: dimension === "FRESHNESS" ? options.freshness ?? "FIT" : null,
      }, data, (options.allExcluded || options.excludeDimension === dimension) ? "CONFIRMED_NOT_APPLICABLE" : options.unknownApplicability && dimension === "STRUCTURE" ? "UNKNOWN" : "APPLIES",
      "F1_READINESS_DIMENSION"));
    const access = sign("F1ResourceAccess", gid + "-access", { level: options.access ?? "ROUTINELY_AVAILABLE",
      source_owner: "data owner", required_resource: "dataset", verified_retrieval_method: "retrieval", retrieval_conditions: "conditions" });
    const groupValue = {
      purpose: "required dataset", coverage_basis: "REQUIRED_RECORDS", total_required_units: total,
      covered_required_units: options.zeroDenominator ? 0 : covered,
      units: Array.from({ length: total }, (_, i) => ({ id: "u" + i,
        status: options.unknownUnit && i === 0 ? "UNKNOWN" : i < covered ? "PRESENT" : "CONFIRMED_ABSENT", evidence_refs: [evidence] })),
      criticality: options.critical ? "CRITICAL" : "NON_CRITICAL", selected_sourcing_plan_ref: ref("SourcingPlan", pid),
      scope: context.scope_ref, period, population: context.population, completeness: "COMPLETE", completeness_evidence_refs: [evidence],
      requirement_universe: "full requirement universe", covered_unit_meaning: "one case record", period_boundaries: period,
      other_defined: null, coverage_proof: null as ReturnType<typeof sign>["proof"] | null, access, readiness_dimensions: dimensions,
    };
    const preliminary = { ref: ref("DataRequirementGroup", gid), context_ref: context.ref, value: groupValue, proof: null };
    const coverageValue = groupCoverageValue(preliminary as unknown as F1Group);
    groupValue.coverage_proof = sign("CoverageQualification", gid + "-coverage", coverageValue).proof;
    const group = sign("DataRequirementGroup", gid, groupValue, business);
    groups.push(group);
    const review = sign("AlternativeReview", gid + "-review", {
      subject_ref: group.ref, scope: context.scope_ref, search_boundaries: "all bounded admissible substitutes and remediation",
      reviewed_classes: ["substitution", "remediation"],
      admissible_options: options.viable === "TRUE" ? [{ option_ref: evidence, viable: "TRUE", rationale: "verified viable substitute", evidence_refs: [evidence] }] : [],
      inclusion_exclusion_rationales: ["evidence based disposition"], evidence_dispositions: [{ evidence_ref: evidence, rationale: "reviewed" }],
      completeness: options.reviewComplete === false ? "INCOMPLETE" : "COMPLETE",
      completeness_confirmation_ref: ref("ConfirmationRecord", gid + "-review-" + serial), preserves_hypothesis_and_scope: "TRUE",
    });
    reviews.push(review);
    const secondSource = ref("Evidence", gid + "-joint-resource");
    if (options.joint) records.push({ ref: secondSource, content: "Second required resource." });
    plans.push(sign("SourcingPlan", pid, { selected: true,
      bindings: [{ group_ref: group.ref, source_ref: evidence, role: options.joint ? "JOINT_REQUIRED" : "PRIMARY" },
        ...(options.joint ? [{ group_ref: group.ref, source_ref: secondSource, role: "JOINT_REQUIRED" }] : [])],
      resulting_required_group_refs: [group.ref], alternative_review_ref: review.ref }, business));
    if (options.critical) {
      const details = { statement: "objective resource cause", atomicity_status: "ATOMIC",
        primary_scoring_owner: options.owner ?? "F1", candidate_scoring_owners: ["F1"],
        affected_propositions: [{ criterion_id: "F1", proposition_ref: group.proof.proposition_ref,
          relation: options.owner === "F4" ? "LINKED_CONSEQUENCE" : "PRIMARY_SCORING_EFFECT", input_descriptor_ref: F1_DESCRIPTORS.critical }],
        confirmed_atomic_piece_refs: [], unresolved_residual_refs: [] };
      const signed = sign("AtomicRootCause", gid + "-cause", details, options.owner === "F4" ? "legal_regulatory_mandatory" : data, "APPLIES", "FACT", captureInputData(details).sha256);
      records.push({ ref: signed.ref, context_ref: context.ref, details, proposition_ref: signed.proof.proposition_ref,
        confirmation_ref: signed.proof.confirmation_ref, qualification_ref: signed.proof.qualification_ref, evidence_refs: [evidence] });
      needs.push(sign("F1CriticalNeed", gid + "-need", {
        group_ref: group.ref, criticality: "CRITICAL", objective_resource_unavailable: options.unavailable ?? "TRUE",
        viable_substitute: options.viable ?? "FALSE", substitute_remediation_review_ref: review.ref, cause_ref: signed.ref,
      }));
    }
  }
  const included = options.emptyGroups ? [] : groups;
  const selectedRefs = included.map(group => group.ref);
  const groupCollection = sign("F1RequirementGroups", "groups", { items: included,
    completeness: options.complete === false ? "INCOMPLETE" : "COMPLETE", completeness_evidence_refs: [evidence] }, business);
  const planCollection = sign("F1SourcingPlans", "plans", { items: plans, completeness: "COMPLETE",
    completeness_evidence_refs: [evidence], reviews }, business);
  const relevance = sign("F1RelevanceQualification", "relevance", { profile: "f1-critical-relevance-v1",
    hypothesis_ref: context.hypothesis_ref, scope_ref: context.scope_ref, required_group_refs: selectedRefs,
    can_affect_result: options.relevance ?? (options.critical ? "TRUE" : "FALSE") }, business);
  const analysis = sign("F1CriticalAnalysis", "critical", { profile: "f1-critical-analysis-v1",
    hypothesis_ref: context.hypothesis_ref, scope_ref: context.scope_ref, required_group_refs: selectedRefs,
    completeness: options.reviewComplete === false ? "INCOMPLETE" : "COMPLETE", completeness_evidence_refs: [evidence],
    relevance, needs, reviews }, business);
  function wrap(value: unknown, descriptor_ref: string, unit = "not_applicable", domain: Domain = business) {
    const assertion = sign("FactAssertion", descriptor_ref, value, domain, "APPLIES", "FACT", f1ValueHash(value), { descriptor_ref, unit });
    return { ref: ref("Fact", descriptor_ref), descriptor_ref, context_ref: context.ref, unit, period,
      population: context.population, case_unit: context.case_unit, source_type: "interview", source_ref: evidence,
      proposition_ref: assertion.proof.proposition_ref, evidence_refs: [evidence], qualification_ref: assertion.proof.qualification_ref,
      registry: null, value, status: "Confirmed", currentness_basis: evidence,
      confirmation_ref: assertion.proof.confirmation_ref, derivation_provenance: null };
  }
  const facts = [wrap("REQUIRED", "#/criteria/F1/inputs/data_requirement_status"), wrap(groupCollection, F1_DESCRIPTORS.groups), wrap(planCollection, F1_DESCRIPTORS.plans), wrap(analysis, F1_DESCRIPTORS.critical)];
  function request() {
    const input_snapshot = { ref: ref("InputSnapshot", "input"), mode: "FEASIBILITY", process_id: "p", primary_analysis_unit_id: "au",
      versions, config_sha256: config.packageIdentity.configSha256, context, captured_at: now, authority_records: records, facts,
      conflict_disposition_refs: [], atomic_cause_refs: [] };
    return { request_id: "request", mode: "FEASIBILITY", context_ref: context.ref, input_snapshot_ref: input_snapshot.ref,
      input_snapshot_sha256: assessmentSnapshotHash(input_snapshot), expected_versions: versions, assessment_time: now, calculation_time: now,
      proposed_snapshot_identity: ref("AxisSnapshot", "result"), reuse_candidate_refs: [], input_snapshot };
  }
  function bind() {
    const result = bindAssessmentV2(request(), config);
    if (!result.ok) throw new Error(result.code);
    return result.bound;
  }
  return { records, facts, groups, plans, reviews, analysis, groupCollection, planCollection, context, sign, wrap, request, bind };
}
