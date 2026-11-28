import { f5Domains, f5RecordDomains, f5TerminalAssertion, f5TerminalDomain } from "./f5-inputs";
import { f4ReviewRule } from "./f4-inputs";
import { f1RecordSchemas } from "./f1-inputs";
import { EvaluationBudget } from "./arithmetic";
import { assessConflictDispositionsV2, bindAuthorityRecordsV2, createAtomicOwnerConflictCheckV2,
  evaluateCauseProof, evaluateConfirmationAuthorityV2, evaluateContextQualificationV2, stageAdmitsConfirmation } from "./authority";
import { anyRef, compareTime, plain, refKey, sameRef, type TypedRef } from "./input-data";
import { f1ValueHash, type F1Check, type F1Record, type F1CheckRecord, type F1Context, type F1CauseCheck, type F1CauseUse } from "./f1-kernel";
import { immutable } from "./model";
import type { ValidatedRuntimeConfig } from "./validator";

export function createF1EvidenceChecks(config: ValidatedRuntimeConfig, store: ReturnType<typeof bindAuthorityRecordsV2>,
  context: F1Context & { case_unit: string; process_id: string; system_ids: readonly string[]; organization_ids: readonly string[] },
  assessmentTime: string, stage: "PRE_SCORE" | "INTERVIEW_SCORE" | "VERIFIED_SCORE", candidates: readonly unknown[], scanBudget: EvaluationBudget, dispositions: readonly TypedRef<"ConflictDisposition">[],
  ownerConflict: ReturnType<typeof createAtomicOwnerConflictCheckV2>,
  criterion: "F1" | "F2" | "F3" | "F4" | "F5" = "F1", recordSchemas: Readonly<Record<string, (value: unknown) => boolean>> = f1RecordSchemas, include?: F1CauseUse) {
  const originals = new WeakMap<F1Record, F1Record>();

  const checkBase: F1CheckRecord = (projected, domain, purpose, budget): F1Check => {
    budget.visit();
    const item = originals.get(projected) ?? projected;
    const reasons = new Set<string>();
    const proof = item.proof;
    if (!proof) return { eligible: false, reasons: ["UNCONFIRMED_INPUT"], dependency_closure: [item.ref, context.ref], trace: null };
    const proposition = store.lookup(proof.proposition_ref);
    const confirmation = store.lookup(proof.confirmation_ref);
    const qualification = store.lookup(proof.qualification_ref);
    const exclusion = purpose === true || (purpose === "READINESS" || purpose === "COMPARABILITY") && qualification?.applicability === "CONFIRMED_NOT_APPLICABLE";
    if (!proposition || !confirmation || !qualification) reasons.add("MISSING_REQUIRED_INPUT");
    if (!sameRef(item.context_ref, context.ref) || proposition && (!sameRef(proposition.context_ref, context.ref)
      || proposition.scope.process_id !== context.process_id
      || proposition.scope.system_ids.some(id => !context.system_ids.includes(id))
      || proposition.scope.organization_ids.some(id => !context.organization_ids.includes(id)))) reasons.add("CONTEXT_MISMATCH");
    if ((criterion === "F4" || criterion === "F5") && proposition && (context.system_ids.some(id => !proposition.scope.system_ids.includes(id))
      || context.organization_ids.some(id => !proposition.scope.organization_ids.includes(id)))) reasons.add("CONTEXT_MISMATCH");
    if (proposition && (proposition.domain !== domain || proposition.value_sha256 !== f1ValueHash(item.value))) reasons.add("INVALID_INPUT");
    if (confirmation && (!sameRef(confirmation.proposition_ref, proof.proposition_ref)
      || compareTime(confirmation.timestamp, assessmentTime) > 0)) reasons.add("UNCONFIRMED_INPUT");
    const exclusionSubject = criterion === "F4" ? "F4_DOMAIN" : criterion === "F3" ? "F3_COMPARABILITY_DIMENSION" : "F1_READINESS_DIMENSION";
    if (exclusion && qualification?.subject_type !== exclusionSubject) reasons.add("INELIGIBLE_EVIDENCE");
    if (!proof.evidence_refs.length || proof.evidence_refs.some(ref => !store.lookup(ref)?.content.length)) reasons.add("INSUFFICIENT_EVIDENCE");
    if (!stageAdmitsConfirmation(store, confirmation, stage)) reasons.add("INELIGIBLE_EVIDENCE");
    function inspectEvidence(value: unknown) {
      budget.visit();
      if (Array.isArray(value)) { value.forEach(inspectEvidence); return; }
      if (!plain(value) || Object.hasOwn(value, "proof")) return;
      if (anyRef(value) && value.record_type === "Evidence"
        && !store.lookup({ ...value, record_type: "Evidence" })?.content.length) reasons.add("INSUFFICIENT_EVIDENCE");
      for (const [key, item] of Object.entries(value)) {
        if (key === "evidence_refs" || key === "completeness_evidence_refs") {
          if (!Array.isArray(item) || !item.length || item.some(pointer => !anyRef(pointer)
            || pointer.record_type !== "Evidence" || !store.lookup({ ...pointer, record_type: "Evidence" })?.content.length)) {
            reasons.add("INSUFFICIENT_EVIDENCE");
          }
        } else inspectEvidence(item);
      }
    }
    inspectEvidence(item.value);
    const authority = evaluateConfirmationAuthorityV2(config, store, proof.confirmation_ref, budget);
    const qualified = evaluateContextQualificationV2(config, store, proof.proposition_ref, proof.qualification_ref, context,
      exclusion ? { kind: "EXCLUSION", subject_type: exclusionSubject,
        rule_ref: criterion === "F4" ? f4ReviewRule : criterion === "F3" ? "#/criteria/F3/rules/F3_COMPARABILITY_v2.0" : "#/derivations/rules/DERIVE_F1_READINESS_v2.0" } : { kind: "NORMAL" }, assessmentTime, budget);
    authority.reasons.forEach(reason => reasons.add(reason));
    qualified.reasons.forEach(reason => reasons.add(reason));
    const closure = store.dependencyClosure([proof.proposition_ref, proof.confirmation_ref, proof.qualification_ref,
      ...proof.evidence_refs], budget, [context.ref]);
    if (closure.missing.length) reasons.add("INSUFFICIENT_EVIDENCE");
    return immutable({ branch: qualified.outcome, eligible: authority.eligible && qualified.outcome !== "INELIGIBLE" && reasons.size === 0,
      reasons: [...reasons].sort(), dependency_closure: closure.refs,
      trace: { record_ref: item.ref, value_hash: f1ValueHash(item.value), proof, authority, qualification: qualified,
        missing_refs: closure.missing } });
  };

  const pending: F1Record[] = [];
  function gather(value: unknown) {
    if (Array.isArray(value)) { value.forEach(gather); return; }
    if (!plain(value)) return;
    if (anyRef(value.ref) && anyRef(value.context_ref) && value.context_ref.record_type === "AssessmentContext"
      && Object.hasOwn(recordSchemas, value.ref.record_type)
      && recordSchemas[value.ref.record_type](value)) pending.push(value as unknown as F1Record);
    Object.values(value).forEach(gather);
  }
  candidates.forEach(gather);
  const domains = new Set(["F1RequirementGroups", "F1SourcingPlans", "DataRequirementGroup", "SourcingPlan", "AxisPairQualification",
    "F1CriticalAnalysis", "F1RelevanceQualification", "F2Requirements", "IntegrationRequirement", "F3Capabilities", "TechnicalCapability"]);
  type Candidate = { ref: TypedRef; propositionRef: TypedRef<"Proposition">; fingerprint: string; dependencies: readonly TypedRef[] };
  const qualified = new Map<string, Candidate>();
  for (const candidate of pending) {
    const key = refKey(candidate.ref);
    if (qualified.has(key) || !candidate.proof) continue;
    const domain = store.lookup(candidate.proof.proposition_ref)?.domain;
    const result = checkBase(candidate, criterion === "F5" ? (f5TerminalAssertion(candidate)
      ? f5TerminalDomain(candidate.value.terminal_type) : candidate.ref.record_type === "AlternativeReview" ? f5Domains.design
        : f5RecordDomains[candidate.ref.record_type])
      : criterion === "F4" && domain ? domain : domains.has(candidate.ref.record_type)
      ? "business_requirement_scope_criticality" : criterion === "F3" ? "technical_maturity_validation" : criterion === "F2" ? "integration_interface_system" : "data_existence_coverage_availability_quality",
    (candidate.ref.record_type === "ReadinessDimension" || candidate.ref.record_type === "F3ComparabilityDimension" || candidate.ref.record_type === "ConstraintDomainReview")
      && store.lookup(candidate.proof.qualification_ref)?.applicability === "CONFIRMED_NOT_APPLICABLE",
    scanBudget);
    if (result.eligible) qualified.set(key, {
      ref: candidate.ref, propositionRef: candidate.proof.proposition_ref,
      fingerprint: JSON.stringify([result.branch, f1ValueHash(candidate.value)]),
      dependencies: result.dependency_closure,
    });
  }
  const conflicts = new Set<string>();
  const excluded = new Set<string>();
  const conflictTrace: { contenders: Candidate[]; resolution: ReturnType<typeof assessConflictDispositionsV2>; resolved: boolean }[] = [];
  function evaluateGroups(key: (item: Candidate) => string) {
    const groups = new Map<string, Candidate[]>();
    for (const item of qualified.values()) {
      scanBudget.visit();
      if (excluded.has(refKey(item.ref))) continue;
      const id = key(item);
      const group = groups.get(id);
      if (group) group.push(item);
      else groups.set(id, [item]);
    }
    for (const contenders of groups.values()) {
      if (new Set(contenders.map(item => item.fingerprint)).size < 2
        || contenders.every(item => conflicts.has(refKey(item.ref)))) continue;
      const resolution = assessConflictDispositionsV2(config, store, context.ref, contenders, dispositions, assessmentTime, scanBudget);
      const selected = new Set(resolution.selectedKeys);
      const remaining = contenders.filter(item => selected.has(refKey(item.ref)));
      const resolved = remaining.length > 0 && new Set(remaining.map(item => item.fingerprint)).size === 1;
      for (const item of contenders) {
        const key = refKey(item.ref);
        if (!resolved) conflicts.add(key);
        else if (!selected.has(key)) excluded.add(key);
      }
      conflictTrace.push({ contenders, resolution, resolved });
    }
  }
  evaluateGroups(item => item.propositionRef.id);
  evaluateGroups(item => JSON.stringify([item.ref.record_type, item.ref.id]));

  function project(value: unknown): unknown {
    if (excluded.size === 0) return value;
    scanBudget.visit();
    if (Array.isArray(value)) return value.filter(item =>
      !plain(item) || !anyRef(item.ref) || !excluded.has(refKey(item.ref))).map(project);
    if (!plain(value)) return value;
    const projected = Object.fromEntries(Object.entries(value).map(([key, child]) => [key, project(child)]));
    if (anyRef(value.ref) && Object.hasOwn(recordSchemas, value.ref.record_type) && recordSchemas[value.ref.record_type](value)) {
      // Evidence still authenticates the captured record, including all reviewed alternatives.
      originals.set(projected as F1Record, value as F1Record);
    }
    return projected;
  }

  const check: F1CheckRecord = (item, domain, exclusion, budget) => {
    const result = checkBase(item, domain, exclusion, budget);
    const key = refKey(item.ref);
    const reason = conflicts.has(key) ? "UNRESOLVED_SCORING_CONFLICT"
      : excluded.has(key) ? "CONFLICT_DISPOSITION_EXCLUDED" : null;
    return reason ? { ...result, eligible: false, reasons: [...new Set([...result.reasons, reason])].sort() } : result;
  };
  const checkCause: F1CauseCheck = (pointer: TypedRef<"AtomicRootCause">, subject: TypedRef<"Proposition">, budget: EvaluationBudget) => {
    const cause = store.lookup(pointer);
    if (!cause) return { owner: null, eligible: false, reasons: ["MISSING_REQUIRED_INPUT"], dependency_closure: [pointer], trace: null };
    const checked = evaluateCauseProof(config, store, context, cause, assessmentTime, budget, stage);
    const applicable = checked.eligible && checked.effects.some(effect =>
      effect.criterion_id === criterion && sameRef(effect.proposition_ref, subject));
    if (applicable) include?.(pointer, subject);
    const locallyEligible = applicable && checked.atomic;
    const conflict = locallyEligible ? ownerConflict(pointer.id) : null;
    const valid = locallyEligible && !conflict;
    return { owner: cause.details.primary_scoring_owner, eligible: valid,
      reasons: [...checked.reasons, ...(conflict ? ["UNRESOLVED_SCORING_CONFLICT"] : []),
        ...(valid ? [] : ["OWNER_CLASSIFICATION_REQUIRED"])],
      dependency_closure: [pointer, ...checked.dependency_closure, ...(conflict?.dependencies.refs ?? [])],
      trace: { proof: checked.trace, owner_conflict: conflict } };
  };
  return { check, checkCause, project, conflictTrace };
}
