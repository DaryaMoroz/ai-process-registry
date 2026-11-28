import { randomUUID } from "node:crypto";
import { ASSESSMENT_INPUT_VERSION, assessmentSnapshotHash, bindAssessmentV2 } from "../scoring-v2/binder";
import { f1ValueHash } from "../scoring-v2/f1-kernel";
import { captureInputData } from "../scoring-v2/input-data";
import { at, record } from "../scoring-v2/model";
import { archiveSnapshotV2 } from "../scoring-v2/snapshot-runtime";
import { evaluateV2 } from "../scoring-v2/rule-engine";
import { ApplicationError } from "../errors";
import type { Confirmation, FeasibilityFact, FeasibilityInput, FeasibilityResult, HypothesisSummary, Scope } from "@/v2/preview/contract";
import type { previewConfig } from "./scoring";

type Runtime = Awaited<ReturnType<typeof previewConfig>>;
const ref = (record_type: string, id: string) => ({ record_type, id, version: "1" });
const business = "business_requirement_scope_criticality";
const profiles = { F1: "data_existence_coverage_availability_quality", F2: "integration_interface_system", F3: "technical_maturity_validation" };
export const badInput = (message: string) => new ApplicationError("PREVIEW_INVALID_INPUT", message, 400);

export function inputCatalog(runtime: Runtime): FeasibilityInput[] {
  const config = runtime.config.capture.value;
  const matrix = at(config, "/confirmation_policy/role_matrix");
  if (!record(matrix)) throw new Error("Missing role matrix");
  const roles: Record<string, string[]> = {};
  for (const [domain, entry] of Object.entries(matrix)) {
    const group = record(entry) ? entry.allowed_roles : entry;
    if (Array.isArray(group)) roles[domain] = group.filter((item): item is string => typeof item === "string" && item !== "other");
  }
  const result: FeasibilityInput[] = [];
  for (const criterion of ["F1", "F2", "F3", "F4", "F5"] as const) {
    const pointer = "#/criteria/" + criterion + "/inputs";
    const descriptors = at(config, pointer);
    if (!record(descriptors)) throw new Error("Missing criterion inputs");
    for (const [name, entry] of Object.entries(descriptors)) {
      if (!record(entry) || !record(entry.domain)) continue;
      const structured = entry.domain.type === "collection" || entry.domain.type === "qualified_record";
      const options = Array.isArray(entry.domain.enum) ? entry.domain.enum.map(String) : undefined;
      result.push({ descriptor: pointer + "/" + name, label: name, structured, options,
        roles: name.endsWith("requirement_status") ? { [business]: roles[business] } : roles });
    }
    if (criterion === "F4" || criterion === "F5") continue;
    const rule = runtime.config.rules.find(item => item.id === criterion + "_CONFIRMED_NOT_REQUIRED_v2.0");
    for (const binding of rule?.bindings ?? []) {
      if (binding.kind !== "qualified_proposition" || binding.type !== "truth") continue;
      const domain = binding.name === "absence_profile_dependency_confirmed" || binding.name === "absence_technical_uncertainty_confirmed"
        ? profiles[criterion] : business;
      result.push({ descriptor: "#" + binding.sourcePath, label: binding.name, roles: { [domain]: roles[domain] } });
    }
  }
  return result;
}

export function calculateFeasibility(runtime: Runtime, process: { processId: string; unitId: string },
  hypothesis: HypothesisSummary, scope: Scope, entries: FeasibilityFact[], archiveResult = true) {
  const id = randomUUID(), now = new Date().toISOString();
  const period = { from: scope.from + "T00:00:00.000Z", until: scope.through + "T23:59:59.999Z" };
  const target = { process_id: process.processId, system_ids: scope.systems, organization_ids: scope.organizations };
  const authorization = { process_ids: [process.processId], system_ids: scope.systems, organization_ids: scope.organizations };
  const context = { ref: ref("AssessmentContext", scope.id), ...target, primary_analysis_unit_id: process.unitId,
    period, population: scope.population, case_unit: scope.caseUnit,
    hypothesis_ref: ref("Hypothesis", hypothesis.version), scope_ref: ref("AssessmentScope", scope.id),
    process_context_ref: ref("ProcessContext", scope.id), included_actions: scope.includedActions, excluded_actions: scope.excludedActions,
    included_stages: scope.includedStages, excluded_stages: scope.excludedStages, included_cases: scope.includedCases, excluded_cases: scope.excludedCases };
  const authority_records: unknown[] = [];
  const atomic_cause_refs: ReturnType<typeof ref>[] = [];
  const f3_alternative_reviews: unknown[] = [];
  const f5_alternative_evidence = { reviews: [] as unknown[], terminal_assertions: [] as unknown[] };
  const risk_candidates: unknown[] = [];
  const catalog = inputCatalog(runtime);
  const sources = new Map<string, string>();

  function sign(key: string, value: unknown, proof: ReturnType<typeof ref>, declaration: Confirmation, structured: boolean,
    descriptor?: string, qualification: { subject: string; applicability: string } = { subject: "FACT", applicability: "APPLIES" }) {
    const { actor: actor_id, issuer: issuer_id, authority, domain, role: domain_role, recordedAt: timestamp } = declaration;
    const periodOfAuthority = { from: timestamp, until: null };
    const active = { period: periodOfAuthority, verified_at: timestamp, revoked_at: null };
    const capability = ref("CapabilityGrant", key), binding = ref("ActorRoleBinding", key), grant = ref("AuthorityGrant", key);
    const proposition_ref = ref("Proposition", key), confirmation_ref = ref("ConfirmationRecord", key);
    const policy_ref = ref("ConfirmationPolicy", key), qualification_ref = ref("EvidenceQualification", key);
    const authorityRef = ref("Evidence", key + "-authority");
    const evidence_refs = [proof, authorityRef];
    const approval = { actor_id, role_binding_ref: binding, capability_ref: capability, timestamp, evidence_refs };
    authority_records.push(
      { ref: authorityRef, content: authority },
      { ref: grant, actor_id, issuer_id, domain, domain_role, authorization_scope: authorization, ...active,
        status: "VERIFIED_ACTIVE", delegated_from_ref: null, evidence_refs },
      { ref: binding, actor_id, domain, domain_role, authorization_scope: authorization, authority_basis_ref: grant,
        binding_status: "VERIFIED_ACTIVE", ...active },
      { ref: capability, actor_id, capability: "CONFIRM", scope: authorization, ...active, status: "VERIFIED_ACTIVE", evidence_refs },
      { ref: proposition_ref, context_ref: context.ref, scope: target, domain, period,
        value_sha256: structured ? f1ValueHash(value) : captureInputData(value).sha256,
        ...(descriptor ? { fact_binding: { descriptor_ref: descriptor, unit: "not_applicable" } } : {}) },
      { ref: policy_ref, domain, scope: authorization, mode: "ANY_OF_ROLE_GROUP", allowed_basis: ["HUMAN_CONFIRMATION"],
        role_groups: [[domain_role]], distinct_actor_required: false, source_authority_requirements: null },
      { ref: confirmation_ref, proposition_ref, context_ref: context.ref, policy_ref, timestamp, evidence_refs,
        decision: "CONFIRMED", basis: "HUMAN_CONFIRMATION", approvals: [approval] },
      { ref: qualification_ref, proposition_ref, context_ref: context.ref, period, population: context.population,
        case_unit: context.case_unit, scope: authorization, evidence_refs, applicability: qualification.applicability,
        validity: "VALID_FOR_CONTEXT", subject_type: qualification.subject, policy_ref, qualifiers: [approval], timestamp },
    );
    return { proposition_ref, confirmation_ref, qualification_ref, evidence_refs };
  }
  const facts = entries.map(entry => {
    const descriptor = catalog.find(item => item.descriptor === entry.descriptor);
    if (!descriptor) throw badInput("Неизвестный вход FEASIBILITY.");
    const source_ref = ref("Evidence", entry.id);
    authority_records.push({ ref: source_ref, content: entry.source });
    sources.set(entry.id, entry.source);
    const declarations = [entry.confirmation, ...(entry.additionalConfirmations ?? [])];
    const signatures = new Map<string, { hash: string; proof: ReturnType<typeof sign> }>();
    function expand(input: unknown): unknown {
      if (Array.isArray(input)) return input.map(expand);
      if (!record(input)) return input;
      if (Object.keys(input).length === 1) {
        switch (input.$context) {
          case "scope": return context.scope_ref;
          case "hypothesis": return context.hypothesis_ref;
          case "assessment": return context.ref;
          case "evidence": return source_ref;
          case "period": return period;
          case "population": return context.population;
          case "case_unit": return context.case_unit;
        }
        if (typeof input.$proposition === "string") return ref("Proposition", entry.id + "-" + input.$proposition);
      }
      if (Object.hasOwn(input, "$qualified") || Object.hasOwn(input, "$proof")) {
        const spec = input.$qualified ?? input.$proof;
        if (!record(spec)) throw badInput("Проверьте структуру подтверждаемой записи.");
        if (typeof spec.kind !== "string" || typeof spec.id !== "string") throw badInput("В записи нужны kind и id.");
        const value = expand(spec.value);
        const pointer = ref(spec.kind, spec.id);
        const declaration = spec.domain === undefined ? entry.confirmation : declarations.find(item => item?.domain === spec.domain);
        const key = entry.id + "-" + spec.kind + "-" + spec.id;
        const hash = f1ValueHash({ value, domain: spec.domain ?? null, excluded: spec.excluded ?? false, subject: spec.subject ?? "FACT" });
        const previous = signatures.get(key);
        if (previous && previous.hash !== hash) throw badInput("Одна подтверждаемая запись содержит разные значения.");
        const proof = previous?.proof ?? (declaration ? sign(key, value, source_ref, declaration, true, undefined, {
          subject: typeof spec.subject === "string" ? spec.subject : "FACT",
          applicability: spec.excluded === true ? "CONFIRMED_NOT_APPLICABLE" : "APPLIES",
        }) : null);
        if (proof) signatures.set(key, { hash, proof });
        if (Object.hasOwn(input, "$proof")) return proof;
        return { ref: pointer, context_ref: context.ref, value, proof };
      }
      return Object.fromEntries(Object.entries(input).map(([key, value]) => [key, expand(value)]));
    }
    const data = descriptor.structured && record(entry.value) && Object.hasOwn(entry.value, "$value") ? entry.value : null;
    const value = descriptor.structured ? expand(data ? data.$value : entry.value) : entry.value;
    if (data) {
      function items(name: string) {
        const entries = data?.[name];
        if (entries === undefined) return [];
        if (!Array.isArray(entries) || entries.length > 100) throw badInput("Проверьте список " + name + ".");
        return entries;
      }
      for (const raw of items("authoritativeSources")) {
        if (!record(raw) || typeof raw.id !== "string" || typeof raw.domain !== "string" || typeof raw.issuer !== "string"
          || typeof raw.content !== "string" || !raw.content.trim() || !["document", "interview", "system_data"].includes(String(raw.sourceType))
          || !["CURRENT", "SUPERSEDED", "WITHDRAWN", "UNKNOWN"].includes(String(raw.status)) || !record(raw.effectivePeriod)) {
          throw badInput("Проверьте сведения об авторитетном источнике.");
        }
        if (!declarations.some(item => item?.domain === raw.domain)) continue;
        const source = ref("Evidence", entry.id + "-source-" + raw.id);
        authority_records.push({ ref: source, content: raw.content },
          { ref: ref("AuthoritativeSource", raw.id), source_type: raw.sourceType, authority_domain: raw.domain, issuer_id: raw.issuer,
            effective_period: raw.effectivePeriod, status: raw.status, scope_of_authority: authorization, source_ref: source });
      }
      for (const raw of items("atomicCauses")) {
        if (!record(raw) || typeof raw.id !== "string" || typeof raw.domain !== "string" || !record(raw.details)) throw badInput("Проверьте описание причины.");
        const declaration = declarations.find(item => item?.domain === raw.domain);
        if (!declaration) continue;
        const pointer = ref("AtomicRootCause", raw.id);
        const details = expand(raw.details);
        const proof = sign(entry.id + "-cause-" + raw.id, details, source_ref, declaration, false);
        authority_records.push({ ref: pointer, context_ref: context.ref, details, ...proof });
        atomic_cause_refs.push(pointer);
      }
      f3_alternative_reviews.push(...items("f3AlternativeReviews").map(expand));
      f5_alternative_evidence.reviews.push(...items("f5AlternativeReviews").map(expand));
      f5_alternative_evidence.terminal_assertions.push(...items("f5TerminalAssertions").map(expand));
      for (const raw of items("risks")) {
        if (!record(raw) || typeof raw.id !== "string" || typeof raw.grounds !== "string" || typeof raw.potentialConstraint !== "string"
          || typeof raw.requiredVerification !== "string" || typeof raw.domainRole !== "string") throw badInput("Проверьте описание риска.");
        risk_candidates.push({ ref: ref("RiskCandidate", raw.id), context_ref: context.ref, scope: context.scope_ref,
          grounds: raw.grounds, potential_constraint: raw.potentialConstraint, required_verification: raw.requiredVerification,
          domain_role: raw.domainRole, confirmation_status: "UNCONFIRMED",
          affected_propositions_criteria: [{ criterion_id: entry.descriptor.split("/")[2], proposition_ref: null }] });
      }
    }
    const proof = entry.confirmation ? sign(entry.id, value, source_ref, entry.confirmation, !!descriptor.structured, entry.descriptor) : null;
    return { ref: ref("Fact", entry.id), descriptor_ref: entry.descriptor, context_ref: context.ref, unit: "not_applicable",
      period, population: context.population, case_unit: context.case_unit, source_type: "document", source_ref,
      proposition_ref: proof?.proposition_ref ?? ref("Proposition", entry.id), evidence_refs: proof?.evidence_refs ?? [source_ref],
      qualification_ref: proof?.qualification_ref ?? ref("EvidenceQualification", entry.id), registry: null,
      currentness_basis: source_ref, confirmation_ref: proof?.confirmation_ref ?? null, derivation_provenance: null,
      status: proof ? "Confirmed" : "Inferred", value };
  });
  const { config, build, versions } = runtime;
  const input = { ref: ref("InputSnapshot", id), mode: "FEASIBILITY", process_id: process.processId, primary_analysis_unit_id: process.unitId,
    versions: { ...versions, input_contract_version: ASSESSMENT_INPUT_VERSION }, config_sha256: config.packageIdentity.configSha256,
    context, captured_at: now, authority_records, facts, conflict_disposition_refs: [], atomic_cause_refs,
    f3_alternative_reviews, f5_alternative_evidence, risk_candidates };
  const request = { request_id: id, mode: input.mode, context_ref: context.ref, input_snapshot_ref: input.ref,
    input_snapshot_sha256: assessmentSnapshotHash(input), expected_versions: input.versions, assessment_time: now, calculation_time: now,
    proposed_snapshot_identity: ref("AxisSnapshot", id), reuse_candidate_refs: [], input_snapshot: input };
  const bound = bindAssessmentV2(request, config);
  if (!bound.ok) throw badInput("Движок отклонил структуру входов FEASIBILITY (" + bound.code + ").");
  if (!archiveResult) return null;
  const archived = archiveSnapshotV2(request, config, build);
  if (!archived.ok || archived.result.mode !== "FEASIBILITY") {
    throw new ApplicationError("V2_CALCULATION_FAILED", "Движок V2 не завершил FEASIBILITY.", 422);
  }
  type Axis = Extract<ReturnType<typeof evaluateV2>, { ok: true; mode: "FEASIBILITY" }>;
  const axis = archived.result as typeof archived.result & Pick<Axis, "aggregate" | "evidence_stage" | "intra_axis_compatibility" | "blockers" | "risks" | "criteria">;
  const { aggregate } = axis;
  const result: FeasibilityResult = { id, assessmentTime: now, stage: axis.evidence_stage, compatibility: axis.intra_axis_compatibility,
    resultHash: axis.semantic_result_hash, configHash: config.packageIdentity.configSha256, engineVersion: build.engine_version,
    blockers: axis.blockers, risks: axis.risks,
    aggregate: aggregate && { knownCount: aggregate.known_count, knownSum: aggregate.known_sum, coverage: aggregate.coverage,
      range: [aggregate.range_min, aggregate.range_max], fullScore: aggregate.full_score },
    criteria: axis.criteria.map(item => ({ id: item.criterion_id, score: item.score, rule: item.root_rule_id,
      reasons: item.reasons, conflict: item.affecting_conflict,
      confirmedAbsence: "gate" in item.trace && item.trace.gate?.kind === "ABSENCE_SCORE_5",
      missing: "missing_inputs" in item && Array.isArray(item.missing_inputs) ? item.missing_inputs : [], cells: [],
      evidence: [...new Set(item.used_fact_refs.flatMap(pointer => sources.get(pointer.id) ?? []))] })),
  };
  return { result, archive: archived.archive };
}
