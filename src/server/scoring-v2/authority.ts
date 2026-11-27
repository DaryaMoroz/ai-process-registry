import { f4Descriptors } from "./f4-inputs";
import { f5Descriptors } from "./f5-inputs";
import { EvaluationBudget } from "./arithmetic";
import { finishConfirmationEligibilityV2, type EvidenceRef, type GateOutcome, type Truth } from "./confirmation-eligibility";
import { anyRef, captureInputData, compareTime, containsPeriod, hash, id, idSet, list, nullable, oneOf,
  period, plain, refKey, sameRef, shape, timestamp, typedRef, yesNo, type Check, type TypedRef } from "./input-data";
import { at, immutable, record } from "./model";
import { evaluateHumanRoleGroups, roles, type DomainRole } from "./role-policy";
import { isValidatedRuntimeConfig, type ValidatedRuntimeConfig } from "./validator";

const domain = oneOf(
  "business_requirement_scope_criticality", "data_existence_coverage_availability_quality", "integration_interface_system",
  "technical_maturity_validation", "information_security_personal_data", "legal_regulatory_mandatory",
  "external_authority_requirement", "expected_effect_kpi_meaning", "measurement_design_comparability_attribution",
  "measurement_baseline_source",
);
const scope = shape({ process_ids: idSet, system_ids: idSet, organization_ids: idSet });
const scopeTarget = shape({ process_id: id, system_ids: idSet, organization_ids: idSet });
const ref = typedRef;
const evidenceRefs = list(ref("Evidence"));
const capabilities = oneOf("VIEW", "PROPOSE", "CONFIRM", "RESOLVE_CONFLICT", "MANAGE_ROLE_BINDINGS");
const role = oneOf(...roles);
const basis = oneOf("HUMAN_CONFIRMATION", "AUTHORITATIVE_SOURCE_ATTESTATION");
const mode = oneOf("ANY_OF_ROLE_GROUP", "ALL_OF_ROLE_GROUPS", "AUTHORITATIVE_SOURCE_OR_ROLE", "SOURCE_ATTESTATION");
const sourceType = oneOf("registry", "interview", "document", "system_data");
const status = oneOf("VERIFIED_ACTIVE", "UNVERIFIED", "REVOKED", "INVALIDATED");
const authorityRequirements = shape({ source_types: list(sourceType), issuer_ids: idSet });

const policy = shape({
  ref: ref("ConfirmationPolicy"), domain, scope, mode, allowed_basis: list(basis),
  role_groups: list(list(role)), distinct_actor_required: nullable(yesNo),
  source_authority_requirements: nullable(authorityRequirements),
});
const binding = shape({
  ref: ref("ActorRoleBinding"), actor_id: id, domain, domain_role: role, authorization_scope: scope,
  authority_basis_ref: ref("AuthorityGrant"), binding_status: status, period,
  verified_at: timestamp, revoked_at: nullable(timestamp),
});
const grant = shape({
  ref: ref("AuthorityGrant"), actor_id: id, issuer_id: id, domain, domain_role: role, authorization_scope: scope,
  period, verified_at: timestamp, status, revoked_at: nullable(timestamp),
  delegated_from_ref: nullable(ref("AuthorityGrant")), evidence_refs: evidenceRefs,
});
const capability = shape({
  ref: ref("CapabilityGrant"), actor_id: id, capability: capabilities, period, scope,
  status, verified_at: timestamp, revoked_at: nullable(timestamp), evidence_refs: evidenceRefs,
});
const source = shape({
  ref: ref("AuthoritativeSource"), source_type: sourceType, authority_domain: domain, issuer_id: id,
  effective_period: period, status: oneOf("CURRENT", "SUPERSEDED", "WITHDRAWN", "UNKNOWN"),
  scope_of_authority: scope, source_ref: ref("Evidence"),
});
const attestation = shape({
  ref: ref("ExactAttestation"), source_ref: ref("AuthoritativeSource"), proposition_ref: ref("Proposition"),
  value_sha256: hash, content_ref: ref("Evidence"), extraction_kind: oneOf("VERIFIED_EXACT", "UPLOAD_ONLY", "LLM_CANDIDATE"),
});
const statementFields = {
  ref: ref("Proposition"), domain, context_ref: ref("AssessmentContext"), scope: scopeTarget, period, value_sha256: hash,
};
const unboundStatement = shape(statementFields);
const factStatement = shape({ ...statementFields, fact_binding: shape({ descriptor_ref: id, unit: id }) });
const statement = (value: unknown): value is Checked<typeof unboundStatement> | Checked<typeof factStatement> =>
  unboundStatement(value) || factStatement(value);
const approval = shape({
  actor_id: id, role_binding_ref: ref("ActorRoleBinding"), capability_ref: ref("CapabilityGrant"),
  timestamp, evidence_refs: evidenceRefs,
});
const confirmationCommon = {
  ref: ref("ConfirmationRecord"), proposition_ref: ref("Proposition"), context_ref: ref("AssessmentContext"),
  policy_ref: ref("ConfirmationPolicy"), timestamp, evidence_refs: evidenceRefs,
  decision: oneOf("PROPOSED", "PENDING_CONFIRMATION", "CONFIRMED", "REJECTED", "SUPERSEDED", "INVALIDATED"),
};
const human = shape({ ...confirmationCommon, basis: oneOf("HUMAN_CONFIRMATION"), approvals: list(approval) });
const bySource = shape({ ...confirmationCommon, basis: oneOf("AUTHORITATIVE_SOURCE_ATTESTATION"),
  source_ref: ref("AuthoritativeSource"), attestation_ref: ref("ExactAttestation") });
const evidence = shape({ ref: ref("Evidence"), content: (value): value is string => typeof value === "string" });

const qualification = shape({
  ref: ref("EvidenceQualification"), proposition_ref: ref("Proposition"), context_ref: ref("AssessmentContext"),
  period, population: id, case_unit: id, scope, evidence_refs: evidenceRefs,
  applicability: oneOf("APPLIES", "CONFIRMED_NOT_APPLICABLE", "UNKNOWN"),
  validity: oneOf("VALID_FOR_CONTEXT", "REVALIDATION_REQUIRED", "INVALID_FOR_CONTEXT", "UNKNOWN"),
  subject_type: oneOf("FACT", "F1_READINESS_DIMENSION", "F3_COMPARABILITY_DIMENSION", "F4_DOMAIN"),
  policy_ref: ref("ConfirmationPolicy"), qualifiers: list(approval), timestamp,
});

const registryVersion = shape({ ref: ref("RegistryVersion"), original_file_sha256: hash, mapping_version: id,
  fingerprint_version: id, evidence_ref: ref("Evidence") });
const sourceRow = shape({ ref: ref("SourceRow"), registry_version_ref: ref("RegistryVersion"), analysis_unit_id: id,
  row_type: oneOf("PROCESS", "NON_PROCESS"), sheet: id, address: id });
const sourceCell = shape({ ref: ref("SourceCell"), row_ref: ref("SourceRow"), address: id });
const conflict = shape({
  ref: ref("ConflictDisposition"), context_ref: ref("AssessmentContext"), proposition_ref: ref("Proposition"),
  kind: oneOf("CONTEXT_SEPARATED", "SOURCE_SUPERSEDED", "PROPOSITION_REVISED", "ONE_VALUE_CONFIRMED_APPLICABLE"),
  reviewed_fact_refs: list(anyRef), applicable_fact_refs: list(anyRef), resolver: approval, evidence_refs: evidenceRefs,
});
const owner = oneOf("F1", "F2", "F3", "F4", "F5");
const ownerOrOther = oneOf("F1", "F2", "F3", "F4", "F5", "PROJECT_READINESS", "UNKNOWN");
const causeDetails = shape({
  statement: id, atomicity_status: oneOf("ATOMIC", "COMPOUND_REQUIRES_DECOMPOSITION", "PARTIALLY_DECOMPOSED", "UNKNOWN"),
  primary_scoring_owner: ownerOrOther, candidate_scoring_owners: list(owner),
  affected_propositions: list(shape({ criterion_id: owner, proposition_ref: ref("Proposition"),
    relation: oneOf("PRIMARY_SCORING_EFFECT", "LINKED_CONSEQUENCE", "CONTEXT_ONLY"), input_descriptor_ref: id })),
  confirmed_atomic_piece_refs: list(ref("AtomicRootCause")), unresolved_residual_refs: list(ref("AtomicRootCause")),
});
const cause = shape({ ref: ref("AtomicRootCause"), context_ref: ref("AssessmentContext"), details: causeDetails,
  proposition_ref: ref("Proposition"), confirmation_ref: ref("ConfirmationRecord"), qualification_ref: ref("EvidenceQualification"),
  evidence_refs: evidenceRefs });

const schemas = {
  RegistryVersion: registryVersion, SourceRow: sourceRow, SourceCell: sourceCell, ConflictDisposition: conflict, AtomicRootCause: cause,
  EvidenceQualification: qualification,
  ConfirmationPolicy: policy, ActorRoleBinding: binding, AuthorityGrant: grant, CapabilityGrant: capability,
  AuthoritativeSource: source, ExactAttestation: attestation, Proposition: statement, Evidence: evidence,
  ConfirmationRecord: (value): value is Checked<typeof human> | Checked<typeof bySource> => human(value) || bySource(value),
} satisfies Record<string, Check<{ ref: TypedRef }>>;

type Checked<T> = T extends Check<infer X> ? X : never;
type Kind = keyof typeof schemas;
export type AuthorityRecord<K extends Kind> = Checked<(typeof schemas)[K]>;
type RecordLookup = <K extends Kind>(pointer: TypedRef<K>) => AuthorityRecord<K> | undefined;
type Scope = Checked<typeof scope>;
type ScopeTarget = Checked<typeof scopeTarget>;
type Statement = Checked<typeof statement>;
type Approval = Checked<typeof approval>;

const issuedStores = new WeakSet<object>();

export function bindAuthorityRecordsV2(input: unknown) {
  const { captured } = captureInputData(input);
  if (!Array.isArray(captured)) throw new TypeError("Expected a captured authority record collection.");
  const index = new Map<string, AuthorityRecord<Kind> | null>();
  for (const entry of captured) {
    if (!plain(entry) || !anyRef(entry.ref)) throw new TypeError("Authority record identity is invalid.");
    const pointer = entry.ref;
    const key = refKey(pointer);
    if (index.has(key)) throw new TypeError("Duplicate authority record identity.");
    const kind = pointer.record_type as Kind;
    if (!Object.hasOwn(schemas, kind)) throw new TypeError("Unsupported authority record type.");
    index.set(key, schemas[kind](entry) ? entry : null);
  }
  const store = Object.freeze({
    lookup<K extends Kind>(pointer: TypedRef<K>): AuthorityRecord<K> | undefined {
      return (index.get(refKey(pointer)) ?? undefined) as AuthorityRecord<K> | undefined;
    },
    invalid: (pointer: TypedRef) => index.get(refKey(pointer)) === null,
    dependencyClosure(pointers: readonly TypedRef[], budget: EvaluationBudget, external: readonly TypedRef[] = []) {
      const refs = new Map<string, TypedRef>();
      const missing: TypedRef[] = [];
      const allowed = new Set(external.map(refKey));
      const pending = [...pointers];
      function collect(value: unknown) {
        budget.visit();
        if (anyRef(value)) { pending.push(value); return; }
        if (Array.isArray(value)) value.forEach(collect);
        else if (plain(value)) Object.values(value).forEach(collect);
      }
      for (let indexOf = 0; indexOf < pending.length; indexOf++) {
        budget.visit();
        const pointer = pending[indexOf], key = refKey(pointer);
        if (refs.has(key)) continue;
        refs.set(key, { ...pointer });
        const record = index.get(key);
        if (record) collect(record);
        else if (!allowed.has(key)) missing.push({ ...pointer });
      }
      return immutable({ refs: [...refs.values()], missing });
    },
  });
  issuedStores.add(store);
  return store;
}

function covers(authorized: Scope, target: ScopeTarget): boolean {
  return authorized.process_ids.includes(target.process_id)
    && target.system_ids.every(item => authorized.system_ids.includes(item))
    && target.organization_ids.every(item => authorized.organization_ids.includes(item));
}

function narrows(parent: Scope, child: Scope): boolean {
  return child.process_ids.every(item => parent.process_ids.includes(item))
    && child.system_ids.every(item => parent.system_ids.includes(item))
    && child.organization_ids.every(item => parent.organization_ids.includes(item));
}

function outcome(truth: Truth, reason: string, ...refs: EvidenceRef[]): GateOutcome {
  const unique = [...new Map(refs.map(ref => [refKey(ref), ref])).values()];
  return { truth, reasons: truth === "TRUE" ? [] : [reason], evidenceRefs: unique };
}

function availableEvidence(lookup: RecordLookup, refs: readonly TypedRef<"Evidence">[]): boolean {
  return refs.length > 0 && refs.every(pointer => lookup(pointer)?.content.length);
}

function activeAt(
  record: Pick<Checked<typeof binding>, "period" | "verified_at" | "revoked_at">, state: Checked<typeof status>, time: string,
): boolean {
  return (state === "VERIFIED_ACTIVE" && record.revoked_at === null
      || state === "REVOKED" && record.revoked_at !== null && compareTime(time, record.revoked_at) < 0)
    && compareTime(record.verified_at, time) <= 0
    && containsPeriod(record.period, { from: time, until: time });
}

function permitsGrant(
  lookup: RecordLookup, first: TypedRef<"AuthorityGrant">, binding: AuthorityRecord<"ActorRoleBinding">,
  time: string, confirmationTime: string, budget: EvaluationBudget,
): GateOutcome {
  const refs: EvidenceRef[] = [];
  const seen = new Set<string>();
  let pointer: TypedRef<"AuthorityGrant"> | null = first;
  let previous: { actor_id: string; authorization_scope: Scope; period: Checked<typeof period> } = binding;
  while (pointer) {
    budget.visit();
    const key = refKey(pointer);
    if (seen.has(key)) return outcome("FALSE", "INVALID_INPUT", ...refs);
    seen.add(key);
    refs.push(pointer);
    const grantRecord: AuthorityRecord<"AuthorityGrant"> | undefined = lookup(pointer);
    if (!grantRecord) return outcome("UNKNOWN", "INSUFFICIENT_EVIDENCE", ...refs);
    refs.push(...grantRecord.evidence_refs);
    if (grantRecord.actor_id !== previous.actor_id || grantRecord.domain !== binding.domain
      || grantRecord.domain_role !== binding.domain_role || !activeAt(grantRecord, grantRecord.status, time)
      || !activeAt(grantRecord, grantRecord.status, confirmationTime)
      || !narrows(grantRecord.authorization_scope, previous.authorization_scope)
      || !containsPeriod(grantRecord.period, previous.period)
      || grantRecord.delegated_from_ref !== null && grantRecord.period.until === null) {
      return outcome("FALSE", "INELIGIBLE_EVIDENCE", ...refs);
    }
    if (!availableEvidence(lookup, grantRecord.evidence_refs)) return outcome("UNKNOWN", "INSUFFICIENT_EVIDENCE", ...refs);
    previous = { actor_id: grantRecord.issuer_id, authorization_scope: grantRecord.authorization_scope, period: grantRecord.period };
    pointer = grantRecord.delegated_from_ref;
  }
  return outcome("TRUE", "", ...refs);
}

function evaluateApproval(
  lookup: RecordLookup, item: Approval, statement: Statement, confirmationTime: string, capabilityNeeded: "CONFIRM" | "RESOLVE_CONFLICT",
  budget: EvaluationBudget,
) {
  budget.visit();
  const a = lookup(item.role_binding_ref), b = lookup(item.capability_ref);
  const time = item.timestamp;
  const activeThroughout = (record: Parameters<typeof activeAt>[0], state: Checked<typeof status>) =>
    activeAt(record, state, time) && activeAt(record, state, confirmationTime);
  const flags = {
    capability_CONFIRM: !b ? outcome("UNKNOWN", "INSUFFICIENT_EVIDENCE", item.capability_ref)
      : b.actor_id !== item.actor_id || b.capability !== capabilityNeeded || !covers(b.scope, statement.scope)
        || !activeThroughout(b, b.status) ? outcome("FALSE", "INELIGIBLE_EVIDENCE", b.ref)
        : !availableEvidence(lookup, b.evidence_refs) ? outcome("UNKNOWN", "INSUFFICIENT_EVIDENCE", b.ref, ...b.evidence_refs)
          : outcome("TRUE", "", b.ref, ...b.evidence_refs),
    binding_verified_authority_basis: a ? permitsGrant(lookup, a.authority_basis_ref, a, time, confirmationTime, budget)
      : outcome("UNKNOWN", "INSUFFICIENT_EVIDENCE", item.role_binding_ref),
    binding_active_at_confirmation: a
      ? outcome(a.actor_id === item.actor_id && activeThroughout(a, a.binding_status)
        && compareTime(time, confirmationTime) <= 0 ? "TRUE" : "FALSE", "INELIGIBLE_EVIDENCE", a.ref)
      : outcome("UNKNOWN", "INSUFFICIENT_EVIDENCE", item.role_binding_ref),
    binding_scope_match: a ? outcome(a.domain === statement.domain && covers(a.authorization_scope, statement.scope)
      ? "TRUE" : "FALSE", "CONTEXT_MISMATCH", a.ref) : outcome("UNKNOWN", "CONTEXT_UNDEFINED", item.role_binding_ref),
  };
  const checks = Object.values(flags);
  const truth: Truth = checks.some(check => check.truth === "FALSE") ? "FALSE"
    : checks.every(check => check.truth === "TRUE") && availableEvidence(lookup, item.evidence_refs) ? "TRUE" : "UNKNOWN";
  return { role: a?.domain_role, flags, item,
    gate: { truth, reasons: [...new Set([...checks.flatMap(check => check.reasons), ...(truth === "UNKNOWN" ? ["INSUFFICIENT_EVIDENCE"] : [])])],
      evidenceRefs: [...checks.flatMap(check => check.evidenceRefs), ...item.evidence_refs] } };
}

function permittedRoles(config: ValidatedRuntimeConfig, topic: Statement["domain"]): DomainRole[] {
  const entry = at(config.capture.value, "/confirmation_policy/role_matrix/" + topic);
  const allowed = Array.isArray(entry) ? entry : record(entry) ? entry.allowed_roles : undefined;
  if (!Array.isArray(allowed)) throw new TypeError("Unbound confirmation role matrix.");
  return roles.filter(role => allowed.includes(role));
}

function policyAllows(record: Checked<typeof policy>, proposed: Statement, picked: Checked<typeof basis>): boolean {
  const bases = new Set(record.allowed_basis);
  const allowsHuman = record.mode !== "SOURCE_ATTESTATION";
  const allowsSource = record.mode === "SOURCE_ATTESTATION" || record.mode === "AUTHORITATIVE_SOURCE_OR_ROLE";
  return record.domain === proposed.domain && covers(record.scope, proposed.scope)
    && bases.size === record.allowed_basis.length && bases.has(picked)
    && (!bases.has("HUMAN_CONFIRMATION") || allowsHuman) && (!bases.has("AUTHORITATIVE_SOURCE_ATTESTATION") || allowsSource)
    && (bases.has("HUMAN_CONFIRMATION") ? record.distinct_actor_required !== null : !record.role_groups.length)
    && (!bases.has("AUTHORITATIVE_SOURCE_ATTESTATION") || record.source_authority_requirements !== null);
}

function checkAuthorityStore(config: ValidatedRuntimeConfig, store: ReturnType<typeof bindAuthorityRecordsV2>) {
  if (!isValidatedRuntimeConfig(config) || !issuedStores.has(store)) throw new TypeError("Expected an issued scoring v2 config and authority store.");
}

export function evaluateConfirmationAuthorityV2(
  config: ValidatedRuntimeConfig, store: ReturnType<typeof bindAuthorityRecordsV2>,
  pointer: TypedRef<"ConfirmationRecord">, budget = new EvaluationBudget(),
) {
  checkAuthorityStore(config, store);
  budget.visit();
  const lookup = store.lookup;
  const confirmation = lookup(pointer);
  const proposed = confirmation && lookup(confirmation.proposition_ref);
  if (!confirmation || !proposed) return immutable({
    eligible: false, reasons: [store.invalid(pointer) ? "INVALID_INPUT" : "MISSING_REQUIRED_INPUT"],
    confirmationRef: { ...pointer }, trace: null,
  });
  const authorityPolicy = lookup(confirmation.policy_ref);
  const allowed = authorityPolicy && policyAllows(authorityPolicy, proposed, confirmation.basis);
  const contextMatches = sameRef(proposed.context_ref, confirmation.context_ref);
  const confirmed = confirmation.decision === "CONFIRMED" && contextMatches;
  const support = availableEvidence(lookup, confirmation.evidence_refs);
  const policyFailure = !authorityPolicy ? outcome("UNKNOWN", "MISSING_REQUIRED_INPUT", confirmation.policy_ref)
    : outcome("FALSE", "INELIGIBLE_EVIDENCE", authorityPolicy.ref);
  let result;
  if (confirmation.basis === "HUMAN_CONFIRMATION") {
    const approvals = confirmation.approvals.map(item => evaluateApproval(lookup, item, proposed, confirmation.timestamp, "CONFIRM", budget));
    const groups = allowed && authorityPolicy.mode !== "SOURCE_ATTESTATION" && authorityPolicy.distinct_actor_required !== null
      ? evaluateHumanRoleGroups({ ...authorityPolicy, mode: authorityPolicy.mode, distinct_actor_required: authorityPolicy.distinct_actor_required },
        approvals.flatMap(approval => approval.role ? [{ actor: approval.item.actor_id, binding: approval.item.role_binding_ref,
          role: approval.role, gate: approval.gate }] : []), permittedRoles(config, proposed.domain), budget)
      : policyFailure;
    const assignment = "assignment" in groups ? groups.assignment as readonly EvidenceRef[] : [];
    const chosen = approvals.filter(approval => approval.gate.truth === "TRUE" && assignment.some(pointer => sameRef(pointer, approval.item.role_binding_ref)));
    const observed = chosen.length > 0 ? chosen : approvals;
    const collect = (key: keyof typeof approvals[number]["flags"]) => {
      const checks = observed.map(approval => approval.flags[key]);
      return {
        truth: checks.some(check => check.truth === "FALSE") ? "FALSE" as const
          : checks.length > 0 && checks.every(check => check.truth === "TRUE") ? "TRUE" as const : "UNKNOWN" as const,
        reasons: checks.length ? [...new Set(checks.flatMap(check => check.reasons))] : ["INSUFFICIENT_EVIDENCE"],
        evidenceRefs: checks.flatMap(check => check.evidenceRefs),
      };
    };
    result = finishConfirmationEligibilityV2(config, confirmation.basis, {
      capability_CONFIRM: collect("capability_CONFIRM"),
      binding_verified_authority_basis: collect("binding_verified_authority_basis"),
      binding_active_at_confirmation: collect("binding_active_at_confirmation"),
      binding_scope_match: collect("binding_scope_match"),
      policy_satisfied: groups,
    });
  } else {
    const authoritySource = lookup(confirmation.source_ref);
    const exact = lookup(confirmation.attestation_ref);
    const requirements = allowed ? authorityPolicy.source_authority_requirements : null;
    const authority = !authoritySource ? outcome("UNKNOWN", "MISSING_REQUIRED_INPUT", confirmation.source_ref)
      : outcome(authoritySource.authority_domain === proposed.domain ? "TRUE" : "FALSE", "INELIGIBLE_EVIDENCE", authoritySource.ref);
    const admissible = authoritySource && requirements
      ? outcome(requirements.source_types.includes(authoritySource.source_type) && requirements.issuer_ids.includes(authoritySource.issuer_id)
        ? lookup(authoritySource.source_ref)?.content.length ? "TRUE" : "UNKNOWN" : "FALSE", "INELIGIBLE_EVIDENCE", authoritySource.ref, authoritySource.source_ref)
      : outcome("UNKNOWN", "INSUFFICIENT_EVIDENCE", confirmation.source_ref);
    result = finishConfirmationEligibilityV2(config, confirmation.basis, {
      source_admissible: admissible, authority_domain_sufficient: authority,
      version_current_effective_for_content_period: authoritySource
        ? outcome(authoritySource.status === "UNKNOWN" ? "UNKNOWN" : authoritySource.status === "CURRENT"
          && containsPeriod(authoritySource.effective_period, proposed.period) ? "TRUE" : "FALSE", "INELIGIBLE_EVIDENCE", authoritySource.ref)
        : outcome("UNKNOWN", "MISSING_REQUIRED_INPUT", confirmation.source_ref),
      source_scope_match: authoritySource
        ? outcome(covers(authoritySource.scope_of_authority, proposed.scope) ? "TRUE" : "FALSE", "CONTEXT_MISMATCH", authoritySource.ref)
        : outcome("UNKNOWN", "MISSING_REQUIRED_INPUT", confirmation.source_ref),
      exact_attestation_verified: exact
        ? outcome(exact.extraction_kind === "VERIFIED_EXACT" && sameRef(exact.source_ref, confirmation.source_ref)
          && sameRef(exact.proposition_ref, proposed.ref) && exact.value_sha256 === proposed.value_sha256
          ? lookup(exact.content_ref)?.content.length ? "TRUE" : "UNKNOWN" : "FALSE",
        "INELIGIBLE_EVIDENCE", exact.ref, exact.content_ref)
        : outcome("UNKNOWN", "MISSING_REQUIRED_INPUT", confirmation.attestation_ref),
      policy_satisfied: allowed ? outcome("TRUE", "", authorityPolicy.ref) : policyFailure,
    });
  }
  const reasons = [...new Set([
    ...(confirmed ? [] : [contextMatches ? "UNCONFIRMED_INPUT" : "CONTEXT_MISMATCH"]),
    ...(support ? [] : ["INSUFFICIENT_EVIDENCE"]),
    ...result.trace.predicates.flatMap(predicate => predicate.reasons),
  ])].sort();
  budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(result.trace), "utf8"));
  return immutable({ eligible: confirmed && support && result.eligible, reasons,
    confirmationRef: confirmation.ref, evidenceRefs: confirmation.evidence_refs, trace: result.trace });
}

// The three exclusion purposes are coupled to the exact rule that authorizes them.
const exclusions = {
  F1_READINESS_DIMENSION: "#/derivations/rules/DERIVE_F1_READINESS_v2.0",
  F3_COMPARABILITY_DIMENSION: "#/criteria/F3/rules/F3_COMPARABILITY_v2.0",
  F4_DOMAIN: "#/criteria/F4/rules/F4_DOMAIN_REVIEW_v2.0",
} as const;

export function evaluateContextQualificationV2(
  config: ValidatedRuntimeConfig, store: ReturnType<typeof bindAuthorityRecordsV2>,
  propositionRef: TypedRef<"Proposition">, qualificationRef: TypedRef<"EvidenceQualification">,
  context: Readonly<{ ref: TypedRef<"AssessmentContext">; period: Checked<typeof period>; population: string; case_unit: string }>,
  purpose: Readonly<{ kind: "NORMAL" }> | Readonly<{ kind: "EXCLUSION"; subject_type: keyof typeof exclusions; rule_ref: string }>,
  assessmentTime: string, budget = new EvaluationBudget(),
) {
  checkAuthorityStore(config, store);
  budget.visit();
  const proposed = store.lookup(propositionRef);
  const q = store.lookup(qualificationRef);
  const refs: EvidenceRef[] = [propositionRef, qualificationRef];
  const reasons = new Set<string>();
  if (!q || !proposed) reasons.add(store.invalid(qualificationRef) ? "INVALID_INPUT" : "MISSING_REQUIRED_INPUT");
  if (q && proposed) {
    refs.push(...q.evidence_refs, q.policy_ref);
    if (!sameRef(q.proposition_ref, proposed.ref) || !sameRef(q.context_ref, context.ref)
      || !sameRef(proposed.context_ref, context.ref) || !containsPeriod(proposed.period, context.period)
      || !containsPeriod(q.period, context.period)
      || q.population !== context.population || q.case_unit !== context.case_unit
      || compareTime(q.timestamp, assessmentTime) > 0 || !covers(q.scope, proposed.scope)) reasons.add("CONTEXT_MISMATCH");
    if (!availableEvidence(store.lookup, q.evidence_refs)) reasons.add("INSUFFICIENT_EVIDENCE");
    if (q.validity !== "VALID_FOR_CONTEXT") reasons.add(q.validity === "UNKNOWN" ? "CONTEXT_UNDEFINED" : "CONTEXT_MISMATCH");
    if (purpose.kind === "NORMAL" ? q.applicability !== "APPLIES"
      : q.applicability !== "CONFIRMED_NOT_APPLICABLE" || exclusions[purpose.subject_type] !== purpose.rule_ref
        || q.subject_type !== purpose.subject_type) reasons.add(q.applicability === "UNKNOWN" ? "CONTEXT_UNDEFINED" : "INELIGIBLE_EVIDENCE");

    const rule = store.lookup(q.policy_ref);
    if (!rule || !policyAllows(rule, proposed, "HUMAN_CONFIRMATION")
      || rule.mode === "SOURCE_ATTESTATION" || rule.distinct_actor_required === null) {
      reasons.add("INELIGIBLE_EVIDENCE");
    } else {
      const results = q.qualifiers.map(item => evaluateApproval(store.lookup, item, proposed, q.timestamp, "CONFIRM", budget));
      const gate = evaluateHumanRoleGroups({ ...rule, mode: rule.mode, distinct_actor_required: rule.distinct_actor_required },
        results.flatMap(result => result.role ? [{ actor: result.item.actor_id, binding: result.item.role_binding_ref,
          role: result.role, gate: result.gate }] : []), permittedRoles(config, proposed.domain), budget);
      refs.push(...gate.evidenceRefs);
      if (gate.truth !== "TRUE") for (const reason of gate.reasons) reasons.add(reason);
    }
  }
  const result = { outcome: reasons.size ? "INELIGIBLE" as const
    : purpose.kind === "EXCLUSION" ? "EXCLUSION_ELIGIBLE" as const : "NORMAL_ELIGIBLE" as const,
    qualificationRef: { ...qualificationRef }, reasons: [...reasons].sort(),
    evidenceRefs: [...new Map(refs.map(ref => [refKey(ref), { ...ref }])).values()],
    sourcePath: "/applicability_policy/rules/EVIDENCE_CONTEXT_ELIGIBILITY_v2.0",
    qualification: q ? { applicability: q.applicability, validity: q.validity } : null };
  budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(result), "utf8"));
  return immutable(result);
}

export function assessConflictDispositionsV2(
  config: ValidatedRuntimeConfig, store: ReturnType<typeof bindAuthorityRecordsV2>,
  contextRef: TypedRef<"AssessmentContext">, contenders: readonly Readonly<{
    ref: TypedRef;
    propositionRef: TypedRef<"Proposition">;
  }>[], pointers: readonly TypedRef<"ConflictDisposition">[], assessmentTime: string, budget: EvaluationBudget,
) {
  checkAuthorityStore(config, store);
  const candidateKeys = new Set(contenders.map(item => refKey(item.ref)));
  const traces = pointers.map(pointer => {
    budget.visit();
    const resolution = store.lookup(pointer);
    const evidence = resolution?.evidence_refs ?? [];
    const examined = resolution?.reviewed_fact_refs.map(refKey) ?? [];
    const applicable = resolution?.applicable_fact_refs.map(refKey) ?? [];
    const reasons = new Set<string>();
    const statement = resolution && store.lookup(resolution.proposition_ref);
    if (!resolution || !statement) reasons.add("MISSING_REQUIRED_INPUT");
    else {
      if (!sameRef(resolution.context_ref, contextRef) || !sameRef(statement.context_ref, contextRef)
        || !contenders.every(item => item.propositionRef.id === resolution.proposition_ref.id
          && store.lookup(item.propositionRef)?.domain === statement.domain)) reasons.add("CONTEXT_MISMATCH");
      if (new Set(examined).size !== candidateKeys.size || examined.length !== candidateKeys.size
        || !examined.every(key => candidateKeys.has(key)) || !applicable.length || new Set(applicable).size !== applicable.length
        || !applicable.every(key => candidateKeys.has(key))) reasons.add("INVALID_INPUT");
      if (!availableEvidence(store.lookup, evidence)) reasons.add("INSUFFICIENT_EVIDENCE");
      if (compareTime(resolution.resolver.timestamp, assessmentTime) > 0) reasons.add("INELIGIBLE_EVIDENCE");
      const resolver = evaluateApproval(store.lookup, resolution.resolver, statement, resolution.resolver.timestamp, "RESOLVE_CONFLICT", budget);
      if (!resolver.role || !permittedRoles(config, statement.domain).includes(resolver.role)) reasons.add("INELIGIBLE_EVIDENCE");
      for (const reason of resolver.gate.reasons) reasons.add(reason);
    }
    const dependencies = store.dependencyClosure([pointer], budget, [contextRef, ...contenders.map(item => item.ref)]);
    return { ref: pointer, kind: resolution?.kind ?? null, reasons: [...reasons].sort(),
      applicable: applicable.sort(), evidenceRefs: evidence, dependencies, valid: reasons.size === 0 };
  });
  const distinct = new Map(traces.filter(trace => trace.valid).map(trace => [JSON.stringify(trace.applicable), trace.applicable]));
  const result = { selectedKeys: distinct.size === 1 ? [...distinct.values()][0] : null,
    sourcePath: "/evidence_policy/rules/COMMON_CONFLICT_NULL_v2.0", dispositions: traces };
  budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(result), "utf8"));
  return immutable(result);
}

type QualificationContext = Parameters<typeof evaluateContextQualificationV2>[4] & ScopeTarget;
type AuthorityStore = ReturnType<typeof bindAuthorityRecordsV2>;
type EvaluationStage = "PRE_SCORE" | "INTERVIEW_SCORE" | "VERIFIED_SCORE";

export function stageAdmitsConfirmation(store: AuthorityStore, confirmation: AuthorityRecord<"ConfirmationRecord"> | undefined,
  stage: EvaluationStage): boolean {
  if (!confirmation) return false;
  if (confirmation.basis === "HUMAN_CONFIRMATION") return stage !== "PRE_SCORE";
  const source = store.lookup(confirmation.source_ref);
  return !!source && (stage !== "PRE_SCORE" || source.source_type === "registry");
}

const ownerDomains: Record<Checked<typeof ownerOrOther>, readonly Statement["domain"][]> = {
  F1: ["data_existence_coverage_availability_quality"],
  F2: ["integration_interface_system"], F3: ["technical_maturity_validation"],
  F4: ["legal_regulatory_mandatory", "information_security_personal_data", "external_authority_requirement"],
  F5: ["measurement_design_comparability_attribution", "measurement_baseline_source"],
  PROJECT_READINESS: ["business_requirement_scope_criticality"],
  UNKNOWN: ["business_requirement_scope_criticality", "data_existence_coverage_availability_quality", "integration_interface_system"],
};

function matchesCauseContext(proposition: Statement | undefined, context: QualificationContext, exactScope: boolean) {
  if (!proposition || !sameRef(proposition.context_ref, context.ref) || !containsPeriod(proposition.period, context.period)) return false;
  const scope = proposition.scope;
  return scope.process_id === context.process_id && scope.system_ids.every(id => context.system_ids.includes(id))
    && scope.organization_ids.every(id => context.organization_ids.includes(id))
    && (!exactScope || context.system_ids.every(id => scope.system_ids.includes(id))
      && context.organization_ids.every(id => scope.organization_ids.includes(id)));
}

export function evaluateCauseProof(config: ValidatedRuntimeConfig, store: AuthorityStore, context: QualificationContext,
  record: AuthorityRecord<"AtomicRootCause">, assessmentTime: string, budget: EvaluationBudget, stage: EvaluationStage) {
  const proposition = store.lookup(record.proposition_ref);
  const confirmation = evaluateConfirmationAuthorityV2(config, store, record.confirmation_ref, budget);
  const confirmationRecord = store.lookup(record.confirmation_ref);
  const qualification = evaluateContextQualificationV2(config, store, record.proposition_ref, record.qualification_ref,
    context, { kind: "NORMAL" }, assessmentTime, budget);
  const reasons = new Set([...confirmation.reasons, ...qualification.reasons]);
  if (!stageAdmitsConfirmation(store, confirmationRecord, stage)) reasons.add("INELIGIBLE_EVIDENCE");
  const owner = record.details.primary_scoring_owner;
  const valueHash = captureInputData(record.details).sha256;
  if (!proposition || !ownerDomains[owner].includes(proposition.domain)) reasons.add("OWNER_CLASSIFICATION_REQUIRED");
  if (proposition && proposition.value_sha256 !== valueHash) reasons.add("INVALID_INPUT");
  if (!sameRef(record.context_ref, context.ref) || !matchesCauseContext(proposition, context, owner === "F4" || owner === "F5")) {
    reasons.add("CONTEXT_MISMATCH");
  }
  if (!confirmationRecord || !sameRef(confirmationRecord.proposition_ref, record.proposition_ref)
    || compareTime(confirmationRecord.timestamp, assessmentTime) > 0) reasons.add("UNCONFIRMED_INPUT");
  const proof = { proposition_ref: record.proposition_ref, confirmation_ref: record.confirmation_ref,
    qualification_ref: record.qualification_ref, evidence_refs: record.evidence_refs };
  const closure = store.dependencyClosure([proof.proposition_ref, proof.confirmation_ref, proof.qualification_ref,
    ...proof.evidence_refs], budget, [context.ref]);
  if (closure.missing.length || !availableEvidence(store.lookup, proof.evidence_refs)) reasons.add("INSUFFICIENT_EVIDENCE");
  const effects = record.details.affected_propositions.filter(effect => {
    const criterion = effect.criterion_id;
    const exactScope = criterion === "F4" || criterion === "F5";
    if (!matchesCauseContext(store.lookup(effect.proposition_ref), context, exactScope)) return false;
    if (exactScope) {
      if (!matchesCauseContext(proposition, context, true)) return false;
      if (effect.input_descriptor_ref !== (criterion === "F4" ? f4Descriptors.constraints : f5Descriptors.designs)) return false;
      if (owner !== criterion && effect.relation === "PRIMARY_SCORING_EFFECT") return false;
    }
    return owner !== criterion || effect.relation === "PRIMARY_SCORING_EFFECT";
  });
  const atomic = record.details.atomicity_status === "ATOMIC" && record.details.unresolved_residual_refs.length === 0;
  if (atomic && effects.length === 0) reasons.add("OWNER_CLASSIFICATION_REQUIRED");
  return { eligible: reasons.size === 0 && confirmation.eligible && qualification.outcome === "NORMAL_ELIGIBLE",
    atomic, effects, reasons: [...reasons].sort(), dependency_closure: closure.refs,
    trace: { record_ref: record.ref, value_hash: valueHash, proof, authority: confirmation, qualification, missing_refs: closure.missing } };
}

function scopedCauses(config: ValidatedRuntimeConfig, store: AuthorityStore, context: QualificationContext,
  roots: readonly TypedRef<"AtomicRootCause">[], assessmentTime: string, budget: EvaluationBudget, stage: EvaluationStage) {
  const pending = [...roots];
  const entries = new Map<string, { pointer: TypedRef<"AtomicRootCause">;
    record: AuthorityRecord<"AtomicRootCause"> | undefined; proof: ReturnType<typeof evaluateCauseProof> | null }>();
  for (let i = 0; i < pending.length; i++) {
    budget.visit();
    const pointer = pending[i], key = refKey(pointer);
    if (entries.has(key)) continue;
    const record = store.lookup(pointer);
    const proof = record ? evaluateCauseProof(config, store, context, record, assessmentTime, budget, stage) : null;
    entries.set(key, { pointer, record, proof });
    if (record?.details.atomicity_status === "PARTIALLY_DECOMPOSED" && proof?.eligible) {
      pending.push(...record.details.confirmed_atomic_piece_refs);
    }
  }
  return [...entries.values()];
}

export function createAtomicOwnerConflictCheckV2(config: ValidatedRuntimeConfig, store: AuthorityStore, context: QualificationContext,
  roots: readonly TypedRef<"AtomicRootCause">[], assessmentTime: string, budget: EvaluationBudget, stage: EvaluationStage = "INTERVIEW_SCORE") {
  checkAuthorityStore(config, store);
  const groups = new Map<string, AdmittedCause[]>();
  for (const { record, proof } of scopedCauses(config, store, context, roots, assessmentTime, budget, stage)) {
    if (!record || !proof?.eligible || !proof.atomic) continue;
    const group = groups.get(record.ref.id);
    const candidate = { record, effects: proof.effects };
    if (group) group.push(candidate);
    else groups.set(record.ref.id, [candidate]);
  }
  return (id: string) => evaluateAtomicOwnerConflict(groups.get(id) ?? [], store, context, budget);
}

type AdmittedCause = Pick<ReturnType<typeof evaluateCauseProof>, "effects"> & { record: AuthorityRecord<"AtomicRootCause"> };

function evaluateAtomicOwnerConflict(candidates: readonly AdmittedCause[],
  store: AuthorityStore, context: QualificationContext, budget: EvaluationBudget) {
  if (candidates.length < 2) return null;
  const owners = new Set(candidates.map(item => item.record.details.primary_scoring_owner));
  if (owners.size < 2) return null;
  const refs = candidates.map(item => item.record.ref);
  const effects = candidates.flatMap(item => item.effects);
  const dependencies = store.dependencyClosure(refs, budget, [context.ref]);
  return immutable({ refs, effects, dependencies });
}

export function filterOwnerPropositionsV2(
  config: ValidatedRuntimeConfig, store: ReturnType<typeof bindAuthorityRecordsV2>,
  context: QualificationContext, criterion: Checked<typeof owner>,
  causeRefs: readonly TypedRef<"AtomicRootCause">[], mandatoryInputs: ReadonlySet<string>,
  assessmentTime: string, budget = new EvaluationBudget(),
  relatedCauseRefs: readonly TypedRef<"AtomicRootCause">[] = [], stage: EvaluationStage = "INTERVIEW_SCORE",
) {
  const conflictScope = createAtomicOwnerConflictCheckV2(config, store, context, [...causeRefs, ...relatedCauseRefs], assessmentTime, budget, stage);
  const included: TypedRef<"Proposition">[] = [];
  const affected = new Set<string>();
  const trace = [];
  const conflicts = new Map<string, ReturnType<typeof conflictScope>>();
  let missingCause = false;
  for (const { pointer, record, proof } of scopedCauses(config, store, context, causeRefs, assessmentTime, budget, stage)) {
    if (!record || !proof) {
      // The required cause exists in the assessment universe, but its candidate owners and effects are unavailable.
      missingCause = true;
      trace.push({ ref: pointer, reasons: ["MISSING_REQUIRED_INPUT"] });
      continue;
    }
    const detail = record.details;
    if (!conflicts.has(pointer.id)) conflicts.set(pointer.id, conflictScope(pointer.id));
    const conflict = proof.eligible && proof.atomic ? conflicts.get(pointer.id) : null;
    const owner = detail.primary_scoring_owner;
    const ownEffects = detail.affected_propositions.filter(item => item.criterion_id === criterion);
    const relevant = ownEffects.filter(item => item.relation === "PRIMARY_SCORING_EFFECT");
    const compound = detail.atomicity_status !== "ATOMIC" || detail.unresolved_residual_refs.length > 0;
    if (conflict) {
      for (const effect of conflict.effects) {
        if (effect.criterion_id === criterion && effect.relation === "PRIMARY_SCORING_EFFECT"
          && mandatoryInputs.has(effect.input_descriptor_ref)) affected.add(effect.input_descriptor_ref);
      }
    } else if (!proof.eligible || compound || owner === "UNKNOWN") {
      if (owner === criterion || owner === "UNKNOWN" && (detail.candidate_scoring_owners.includes(criterion) || relevant.length > 0)
        || compound && detail.candidate_scoring_owners.includes(criterion)) {
        for (const item of relevant) if (mandatoryInputs.has(item.input_descriptor_ref)) affected.add(item.input_descriptor_ref);
      }
    } else if (owner === criterion) {
      included.push(...proof.effects.filter(item => item.criterion_id === criterion && item.relation === "PRIMARY_SCORING_EFFECT")
        .map(item => item.proposition_ref));
    }
    trace.push({ ref: pointer, primaryOwner: owner, candidates: detail.candidate_scoring_owners,
      unresolvedResidualRefs: detail.unresolved_residual_refs, effects: ownEffects, conflict: conflict ?? null,
      reasons: [...new Set([...proof.reasons,
        ...(!proof.eligible ? ["INSUFFICIENT_EVIDENCE"] : []),
        ...(conflict ? ["UNRESOLVED_SCORING_CONFLICT"] : []),
        ...(owner === "UNKNOWN" ? ["OWNER_CLASSIFICATION_REQUIRED"] : []),
        ...(compound ? ["UNRESOLVED_CAUSE_DECOMPOSITION"] : [])])].sort() });
  }
  const result = { included: [...new Map(included.map(ref => [refKey(ref), ref])).values()],
    unresolvedMandatoryInputs: [...affected].sort(), missingCause, trace,
    sourcePath: "/owner_filtering/rules/COMMON_OWNER_FILTER_v2.0" };
  budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(result), "utf8"));
  return immutable(result);
}
