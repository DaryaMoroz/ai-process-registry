import { F1_DESCRIPTORS, f1RecordSchemas, isF1StructuredValue, qualified, reviewSchema, truthSchema } from "./f1-inputs";
import { evaluateF1Kernel, type F1CauseUse, f1ValueHash, normalizeF1Value, verifyF1Derived } from "./f1-kernel";
import { createF1EvidenceChecks } from "./f1-evidence";
import { structuredSchemas, type StructuredDescriptor } from "./structured";
import { visitSchemaRecords } from "./input-data";
import { EvaluationBudget, KernelFailure, evaluateExactBinary, evaluateExactCollection } from "./arithmetic";
import { assessConflictDispositionsV2, bindAuthorityRecordsV2, createAtomicOwnerConflictCheckV2, evaluateConfirmationAuthorityV2, evaluateContextQualificationV2, filterOwnerPropositionsV2 } from "./authority";
import { anyRef, captureInputData, codePointOrder, compareTime, containsPeriod, hash, id, idSet, list,
  nullable, oneOf, period, plain, refKey, sameRef, shape, timestamp, typedRef, type Check, type TypedRef } from "./input-data";
import { at, immutable, record } from "./model";
import { compareDecimal, decodeDecimal, decodeRational, decimalRational, encodeRational, isExactDecimal, isInteger, NumericFailure } from "./numeric";
import type { Truth } from "./confirmation-eligibility";
import type { AuthorityRecord } from "./authority";
import { NUMERIC_PROFILE } from "./profile";
import { roles } from "./role-policy";
import { isValidatedRuntimeConfig, type ValidatedRuntimeConfig } from "./validator";

import { f2Descriptors, f2Schemas, f2RecordSchemas } from "./f2-inputs";
import { evaluateF2Kernel, verifyF2Derived } from "./f2-kernel";
import { f5AlternativeRecordSchemas, f5Descriptors, f5Schemas, f5RecordSchemas } from "./f5-inputs";
import { bindF5AlternativeEvidence } from "./f5-alternatives";
import { evaluateF5Kernel, verifyF5Derived } from "./f5-kernel";
import { f4Descriptors, f4Schemas, f4RecordSchemas } from "./f4-inputs";
import { evaluateF4Kernel, verifyF4Derived } from "./f4-kernel";
import { f3Descriptors, f3Schemas, f3RecordSchemas } from "./f3-inputs";
import { evaluateF3Kernel, verifyF3Derived } from "./f3-kernel";
const f5Structured = (descriptor: string): descriptor is keyof typeof f5Schemas => Object.hasOwn(f5Schemas, descriptor);
const f4Structured = (descriptor: string): descriptor is keyof typeof f4Schemas => Object.hasOwn(f4Schemas, descriptor);
const f3Structured = (descriptor: string): descriptor is keyof typeof f3Schemas => Object.hasOwn(f3Schemas, descriptor);
const f2Structured = (descriptor: string): descriptor is keyof typeof f2Schemas => Object.hasOwn(f2Schemas, descriptor);

function isStructuredDescriptor(descriptor: string) {
  return Object.values(F1_DESCRIPTORS).some(path => path === descriptor)
    || f2Structured(descriptor) || f3Structured(descriptor) || f4Structured(descriptor) || f5Structured(descriptor);
}

const legacyInputVersion = "registry.scoring-v2.input.v1";
export const ASSESSMENT_INPUT_VERSION = "registry.scoring-v2.input.v2";
const canonicalization = "registry.scoring-v2.input-c14n.v1";
const mode = oneOf("SCREENING", "VALUE", "FEASIBILITY");
const valueCriterion = oneOf("V1", "V2", "V3", "V4", "V5");
const absenceCriteria = ["F1", "F2", "F3"] as const;
const absenceDomains = {
  F1: "data_existence_coverage_availability_quality",
  F2: "integration_interface_system",
  F3: "technical_maturity_validation",
} as const;
const businessDomain = "business_requirement_scope_criticality";
type AbsenceCriterion = (typeof absenceCriteria)[number];
const v4Impossibility = "#/criteria/V4/rules/V4_REPEATABILITY_v2.0/definition/local_input_types/facts/fields/percent_cannot_be_determined";
const annualLaborRule = "DERIVE_ANNUAL_LABOR_HOURS_v2.0";
const problemProxyRule = "DERIVE_PROBLEM_PROXY_v2.0";
type NumericProducer = typeof annualLaborRule | typeof problemProxyRule;
const unresolvedConflict = "UNRESOLVED_SCORING_CONFLICT";
const stage = oneOf("PRE_SCORE", "INTERVIEW_SCORE", "VERIFIED_SCORE");
const ref = typedRef;
const records: Check<readonly unknown[]> = Array.isArray;
const versions = shape({
  methodology_version: id, config_version: id, config_schema_version: id, evidence_policy_version: id,
  confirmation_policy_version: id, engine_version: id, input_contract_version: id, result_contract_version: id,
  numeric_profile_version: id, binding_catalog_version: id, canonicalization_version: id,
});
const contextFields = {
  ref: ref("AssessmentContext"), process_id: id, primary_analysis_unit_id: id,
  period, population: id, case_unit: id, system_ids: idSet, organization_ids: idSet,
};
const valueContext = shape({ ...contextFields, baseline_ref: ref("ProcessValueBaseline"),
  fact_snapshot_ref: ref("FactSnapshot"), origin: oneOf("PROCESS", "MANUAL") });
const feasibilityContext = shape({ ...contextFields, hypothesis_ref: ref("Hypothesis"), scope_ref: ref("AssessmentScope"),
  process_context_ref: ref("ProcessContext"), included_actions: idSet, excluded_actions: idSet,
  included_stages: idSet, excluded_stages: idSet, included_cases: idSet, excluded_cases: idSet });
const context: Check<Checked<typeof valueContext> | Checked<typeof feasibilityContext>> =
  (value): value is Checked<typeof valueContext> | Checked<typeof feasibilityContext> =>
    valueContext(value) || feasibilityContext(value);
const registry = shape({ registry_version: ref("RegistryVersion"), source_row: ref("SourceRow"), source_cell: ref("SourceCell"),
  mapping_version: id, fingerprint_version: id, original_file_sha256: hash });
const derivedFields = { rule_ref: id, rule_version: id, input_fact_refs: list(ref("Fact")),
  input_evidence_refs: list(ref("Evidence")), dependency_closure: list(anyRef) };
const legacyDerived = shape(derivedFields);
const registeredDerived = shape({ ...derivedFields, rule_id: id, input_fact_versions: list(ref("Fact")) });
const derived = (value: unknown): value is Checked<typeof legacyDerived> | Checked<typeof registeredDerived> =>
  legacyDerived(value) || registeredDerived(value);
const factFields = {
  ref: ref("Fact"), descriptor_ref: id, context_ref: ref("AssessmentContext"), unit: id, period, population: id, case_unit: id,
  source_type: oneOf("registry", "interview", "document", "system_data", "calculated"),
  source_ref: anyRef, proposition_ref: ref("Proposition"), evidence_refs: list(ref("Evidence")),
  qualification_ref: ref("EvidenceQualification"), registry: nullable(registry),
};
const scalar = (value: unknown): value is null | boolean | string | { readonly kind: "decimal"; readonly token: string } =>
  value === null || typeof value === "boolean" || typeof value === "string" || shape({ kind: oneOf("decimal"), token: id })(value);
const fact = shape({ ...factFields, value: (value): value is FactValue => scalar(value) || plain(value), status: oneOf("Confirmed", "Derived", "Inferred", "Unknown"),
  currentness_basis: ref("Evidence"), confirmation_ref: nullable(ref("ConfirmationRecord")), derivation_provenance: nullable(derived) });
const snapshotFields = {
  ref: ref("InputSnapshot"), mode, process_id: id, primary_analysis_unit_id: id, versions,
  config_sha256: hash, context, captured_at: timestamp, authority_records: records, facts: records,
  conflict_disposition_refs: list(ref("ConflictDisposition")), atomic_cause_refs: list(ref("AtomicRootCause")),
};
const baseSnapshot = shape(snapshotFields);
const f5AlternativeEvidence = shape({ reviews: records, terminal_assertions: records });
const pairQualification = qualified("AxisPairQualification", shape({
  value_snapshot_ref: ref("AxisSnapshot"), feasibility_snapshot_ref: ref("AxisSnapshot"),
  value_context_ref: ref("AssessmentContext"), value_baseline_ref: ref("ProcessValueBaseline"),
  process_context_ref: ref("ProcessContext"), hypothesis_ref: ref("Hypothesis"), scope_ref: ref("AssessmentScope"),
  proved_context_mismatch: truthSchema, previous_compatibility_lost_after_relevant_change: truthSchema,
  compatible_process_baseline_context: truthSchema, hypothesis_assumptions_apply: truthSchema,
}));
const riskCandidate = shape({ ref: ref("RiskCandidate"), context_ref: ref("AssessmentContext"),
  scope: ref("AssessmentScope"), grounds: id, potential_constraint: id,
  affected_propositions_criteria: list(shape({ criterion_id: oneOf("F1", "F2", "F3", "F4", "F5"),
    proposition_ref: nullable(ref("Proposition")) })),
  required_verification: id, domain_role: oneOf(...roles), confirmation_status: oneOf("UNCONFIRMED", "UNKNOWN"),
});
type Snapshot = Checked<typeof baseSnapshot> & {
  readonly f5_alternative_evidence?: Checked<typeof f5AlternativeEvidence>;
  readonly f3_alternative_reviews?: readonly unknown[];
  readonly pair_qualifications?: readonly unknown[];
  readonly risk_candidates?: readonly unknown[];
};
const snapshot: Check<Snapshot> = (value): value is Snapshot => {
  if (!plain(value)) return false;
  const { f5_alternative_evidence, f3_alternative_reviews, pair_qualifications, risk_candidates, ...base } = value;
  return baseSnapshot(base)
    && (!Object.hasOwn(value, "f5_alternative_evidence") || f5AlternativeEvidence(f5_alternative_evidence))
    && (!Object.hasOwn(value, "f3_alternative_reviews") || records(f3_alternative_reviews))
    && (!Object.hasOwn(value, "pair_qualifications") || records(pair_qualifications))
    && (!Object.hasOwn(value, "risk_candidates") || records(risk_candidates));
};
const envelope = shape({
  request_id: id, mode, context_ref: ref("AssessmentContext"),
  input_snapshot_ref: ref("InputSnapshot"), input_snapshot_sha256: hash,
  expected_versions: versions, assessment_time: timestamp, calculation_time: timestamp,
  proposed_snapshot_identity: anyRef, reuse_candidate_refs: list(anyRef), input_snapshot: snapshot,
});
type Checked<S> = S extends Check<infer T> ? T : never;
type FactValue = null | boolean | string | Readonly<Record<string, unknown>>;
type Fact = Checked<typeof fact>;

function canonicalRecords(records: readonly unknown[]): unknown[] {
  const indexed = new Map<string, unknown>();
  for (const entry of records) {
    if (!plain(entry) || !anyRef(entry.ref)) throw new TypeError("Snapshot record identity is invalid.");
    const key = refKey(entry.ref);
    if (indexed.has(key)) throw new TypeError("Duplicate snapshot record identity.");
    indexed.set(key, entry);
  }
  return [...indexed].sort(([a], [b]) => codePointOrder(a, b)).map(([, value]) => value);
}

function canonicalFact(entry: unknown) {
  return plain(entry) && typeof entry.descriptor_ref === "string" && isStructuredDescriptor(entry.descriptor_ref)
    ? normalizeF1Value(entry) : entry;
}



type AssessmentInput = Checked<typeof snapshot>;

function indexRecordIdentities(input: AssessmentInput, identities: Map<string, string>): boolean {
  function register(entry: unknown): boolean {
    if (!plain(entry) || !anyRef(entry.ref)) return false;
    const key = refKey(entry.ref);
    const digest = captureInputData(entry).sha256;
    const prior = identities.get(key);
    if (prior !== undefined && prior !== digest) return false;
    identities.set(key, digest);
    return true;
  }


  if (!register(input.context) || !input.authority_records.every(register)) return false;
  const alternative = input.f5_alternative_evidence;
  if ([...(alternative?.reviews ?? []), ...(alternative?.terminal_assertions ?? []), ...(input.f3_alternative_reviews ?? []),
    ...(input.pair_qualifications ?? []), ...(input.risk_candidates ?? [])].some(raw =>
    plain(raw) && anyRef(raw.ref) && !register(normalizeF1Value(raw)))) return false;
  return input.facts.every(raw => {
    const entry = canonicalFact(raw);
    return register(entry) && (!plain(entry) || typeof entry.descriptor_ref !== "string"
      || !Object.hasOwn(structuredSchemas, entry.descriptor_ref)
      || visitSchemaRecords(structuredSchemas[entry.descriptor_ref as StructuredDescriptor], entry.value, register));
  });
}

/** Hash the captured snapshot with record collections ordered by typed identity. */
export function assessmentSnapshotHash(input: unknown): string {
  const captured: unknown = captureInputData(input).captured;
  if (!snapshot(captured)) throw new TypeError("Invalid input snapshot.");
  return captureInputData({ ...captured, authority_records: canonicalRecords(captured.authority_records), facts: canonicalRecords(captured.facts).map(canonicalFact),
    ...(captured.f5_alternative_evidence ? { f5_alternative_evidence: normalizeF1Value(captured.f5_alternative_evidence) } : {}),
    ...(captured.f3_alternative_reviews ? { f3_alternative_reviews: normalizeF1Value(captured.f3_alternative_reviews) } : {}),
    ...(captured.pair_qualifications ? { pair_qualifications: normalizeF1Value(captured.pair_qualifications) } : {}),
    ...(captured.risk_candidates ? { risk_candidates: normalizeF1Value(captured.risk_candidates) } : {}) }).sha256;
}

function matchingVersions(config: ValidatedRuntimeConfig, value: Checked<typeof versions>, inputVersion: string): boolean {
  const metadata = at(config.capture.value, "#/metadata");
  return record(metadata) && value.methodology_version === metadata.methodology_version
    && value.config_version === metadata.config_version && value.config_schema_version === metadata.schema_version
    && value.evidence_policy_version === metadata.evidence_policy_version
    && value.confirmation_policy_version === metadata.confirmation_policy_version
    && value.numeric_profile_version === NUMERIC_PROFILE.version
    && value.binding_catalog_version === config.profile.version
    && value.input_contract_version === inputVersion && value.canonicalization_version === canonicalization;
}

export function validFactValue(value: Fact["value"], descriptor: ReturnType<typeof at>, descriptorRef: string): boolean {
  if (!record(descriptor) || value === null) return false;
  const domain = descriptor.domain;
  if (record(domain) && (domain.type === "collection" || domain.type === "qualified_record")) return f5Structured(descriptorRef) ? f5Schemas[descriptorRef](value) : f4Structured(descriptorRef) ? f4Schemas[descriptorRef](value) : f3Structured(descriptorRef) ? f3Schemas[descriptorRef](value) : f2Structured(descriptorRef) ? f2Schemas[descriptorRef](value) : isF1StructuredValue(descriptorRef, value);
  if (record(domain) && Array.isArray(domain.enum)) return domain.enum.includes(value as never);
  if (record(domain) && (domain.type === "number" || domain.type === "integer")) {
    try {
      const exact = decodeDecimal(value);
      return (domain.type !== "integer" || isInteger(exact))
        && (!isExactDecimal(domain.minimum) || compareDecimal(exact, domain.minimum) >= 0)
        && (!isExactDecimal(domain.maximum) || compareDecimal(exact, domain.maximum) <= 0);
    } catch (error) {
      if (error instanceof NumericFailure && error.code === "NUMERIC_RESOURCE") throw new KernelFailure("EXECUTION_LIMIT_EXCEEDED", error.message);
      return false;
    }
  }
  return typeof value === "boolean" && (record(domain) && domain.type === "boolean"
    || descriptor.type_ref === "#/methodology/type_catalog/primitives/boolean");
}

function comparableValue(value: Fact["value"]): string {
  return f1ValueHash(value);
}

const acceptedStage = {
  PRE_SCORE: new Set(["registry"]),
  INTERVIEW_SCORE: new Set(["registry", "interview", "document", "system_data"]),
  VERIFIED_SCORE: new Set(["registry", "interview", "document", "system_data"]),
};

type InputFailureCode = "INPUT_ENVELOPE_INVALID" | "INPUT_VERSION_MISMATCH" | "SNAPSHOT_INTEGRITY_FAILURE"
  | "EXECUTION_LIMIT_EXCEEDED" | "REQUALIFICATION_IDENTITY_MISMATCH";
const failure = <Code extends InputFailureCode>(code: Code) => Object.freeze({ ok: false as const, code });

function captureAssessmentRequest(request: unknown, config: ValidatedRuntimeConfig, inputVersion: string) {
  if (!isValidatedRuntimeConfig(config)) return failure("INPUT_VERSION_MISMATCH");
  const captured: unknown = captureInputData(request).captured;
  if (!envelope(captured)) return failure("INPUT_ENVELOPE_INVALID");
  const input = captured.input_snapshot, context = input.context;
  if (!matchingVersions(config, input.versions, inputVersion) || Object.entries(input.versions).some(([key, value]) =>
    captured.expected_versions[key as keyof typeof input.versions] !== value)
    || input.config_sha256 !== config.packageIdentity.configSha256) return failure("INPUT_VERSION_MISMATCH");
  if (captured.mode !== input.mode || ((input.f5_alternative_evidence || input.f3_alternative_reviews || input.pair_qualifications || input.risk_candidates)
    && (input.mode !== "FEASIBILITY" || inputVersion !== ASSESSMENT_INPUT_VERSION))
    || !sameRef(captured.context_ref, context.ref)
    || !sameRef(captured.input_snapshot_ref, input.ref) || context.process_id !== input.process_id
    || context.primary_analysis_unit_id !== input.primary_analysis_unit_id
    || (captured.mode === "FEASIBILITY" ? !feasibilityContext(context) : !valueContext(context))
    || captured.mode === "SCREENING" && (!valueContext(context) || context.origin !== "PROCESS")
    || compareTime(input.captured_at, captured.calculation_time) > 0
    || compareTime(captured.assessment_time, captured.calculation_time) > 0
    || !containsPeriod(context.period, context.period)
    || feasibilityContext(context) && [[context.included_actions, context.excluded_actions],
      [context.included_stages, context.excluded_stages], [context.included_cases, context.excluded_cases]]
      .some(([included, excluded]) => included.some(item => excluded.includes(item)))) return failure("INPUT_ENVELOPE_INVALID");
  if (assessmentSnapshotHash(input) !== captured.input_snapshot_sha256) return failure("SNAPSHOT_INTEGRITY_FAILURE");

  const identities = new Map<string, string>();
  if (!indexRecordIdentities(input, identities)) return failure("INPUT_ENVELOPE_INVALID");
  return { ok: true as const, captured, recordIdentities: Object.freeze(Object.fromEntries(identities)) };
}

function inputFailure(error: unknown) {
  if (error instanceof KernelFailure && error.code === "EXECUTION_LIMIT_EXCEEDED") return failure(error.code);
  if (error instanceof TypeError) return failure("INPUT_ENVELOPE_INVALID");
  throw error;
}

export function bindAssessmentV2(request: unknown, config: ValidatedRuntimeConfig) {
  try {
    const validated = captureAssessmentRequest(request, config, ASSESSMENT_INPUT_VERSION);
    if (!validated.ok) return validated;
    const captured = validated.captured, input = captured.input_snapshot, context = input.context;
    const assessmentTime = captured.assessment_time, inputHash = captured.input_snapshot_sha256;
    const authority = bindAuthorityRecordsV2(canonicalRecords(input.authority_records));
    const facts = canonicalRecords(input.facts);
    const descriptors = new Map<string, unknown[]>();
    for (const entry of facts) {
      if (!plain(entry) || !anyRef(entry.ref) || entry.ref.record_type !== "Fact" || !id(entry.descriptor_ref)) {
        return failure("INPUT_ENVELOPE_INVALID");
      }
      const group = descriptors.get(entry.descriptor_ref);
      if (group) group.push(entry);
      else descriptors.set(entry.descriptor_ref, [entry]);
    }

    const absenceByCriterion = new Map(absenceCriteria.map(criterion => {
      const rule = config.rules.find(candidate => candidate.id === criterion + "_CONFIRMED_NOT_REQUIRED_v2.0");
      if (!rule) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing registered absence rule.");
      const bindings = rule.bindings.filter(binding => binding.kind === "qualified_proposition" && binding.type === "truth");
      return [criterion, bindings] as const;
    }));
    const absenceBindings = new Map(absenceCriteria.flatMap(criterion => absenceByCriterion.get(criterion)!.map(binding => {
      const domain: AuthorityRecord<"Proposition">["domain"] = binding.name === "absence_profile_dependency_confirmed"
        || binding.name === "absence_technical_uncertainty_confirmed" ? absenceDomains[criterion] : businessDomain;
      return ["#" + binding.sourcePath, { ...binding, domain }] as const;
    })));

    function factAuthorityRefs(entry: Fact): TypedRef[] {
      return [entry.context_ref, entry.proposition_ref, entry.qualification_ref, entry.source_ref,
        entry.currentness_basis, ...entry.evidence_refs, ...(entry.confirmation_ref ? [entry.confirmation_ref] : []),
        ...(entry.registry ? [entry.registry.registry_version, entry.registry.source_row, entry.registry.source_cell] : [])];
    }

    function valueDependencies(descriptorRefs: readonly string[], dispositionRefs: readonly TypedRef[], budget: EvaluationBudget) {
      if (!valueContext(context)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Expected a captured VALUE context.");
      const external = [context.ref, context.baseline_ref, context.fact_snapshot_ref];
      const entries = descriptorRefs.flatMap(pointer => descriptors.get(pointer) ?? []);
      const factRefs = entries.flatMap(entry => plain(entry) && anyRef(entry.ref) ? [entry.ref] : []);
      const authorityRefs = entries.filter(fact).flatMap(factAuthorityRefs);
      const closure = authority.dependencyClosure([...external, ...factRefs, ...authorityRefs, ...dispositionRefs],
        budget, [...external, ...factRefs]);
      return { descriptorRefs, ...closure };
    }

    function evaluateFactInput(descriptorRef: string, evaluationStage: Checked<typeof stage>, budget = new EvaluationBudget()) {
      const configured = at(config.capture.value, descriptorRef);
      const absence = absenceBindings.get(descriptorRef);
      const descriptor: ReturnType<typeof at> = absence
        ? { fact_id: absence.name, domain: { type: "boolean" }, unit: "not_applicable", allowed_statuses: ["Confirmed"] }
        : descriptorRef === v4Impossibility && record(configured)
          ? { ...configured, fact_id: "percent_cannot_be_determined", domain: { type: "boolean" }, unit: "not_applicable" }
          : configured;
      if ((!/^#\/criteria\/[VF][1-5]\/inputs\/[^/]+$/u.test(descriptorRef) && descriptorRef !== v4Impossibility && !absence)
        || !record(descriptor) || !Object.hasOwn(descriptor, "fact_id") || !stage(evaluationStage)) {
        throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Unsupported characteristic or stage binding.");
      }
      if (input.mode === "FEASIBILITY" && descriptorRef.startsWith("#/criteria/V")
        || input.mode !== "FEASIBILITY" && descriptorRef.startsWith("#/criteria/F")
        || input.mode === "SCREENING" && !/^#\/criteria\/V[12]\//u.test(descriptorRef)) {
        throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Input descriptor belongs to another assessment mode.");
      }
      const outcomes = (descriptors.get(descriptorRef) ?? []).map(entry => {
        budget.visit();
        if (!fact(entry)) return { accepted: false as const, ref: (entry as { ref: TypedRef }).ref, reasons: ["INVALID_INPUT"] };
        const reasons = new Set<string>();
        let derivedTrace: unknown = null;
        const confirmed = entry.confirmation_ref && authority.lookup(entry.confirmation_ref);
        const proposition = authority.lookup(entry.proposition_ref);
        if (entry.status === "Unknown") reasons.add("UNKNOWN_INPUT");
        else if (entry.status === "Inferred") reasons.add("UNCONFIRMED_INPUT");
        else if (entry.status === "Derived") {
          const producerId = descriptor.derivation_ref === "#/derivations/rules/" + annualLaborRule ? annualLaborRule
            : descriptor.derivation_ref === "#/derivations/rules/" + problemProxyRule ? problemProxyRule : null;
          const provenance = entry.derivation_provenance;
          if (!producerId || !provenance || provenance.rule_ref !== descriptor.derivation_ref
            || provenance.rule_version !== "2.0" || entry.source_type !== "calculated"
            || entry.confirmation_ref !== null || entry.registry !== null || entry.unit !== descriptor.unit
            || !sameRef(entry.context_ref, context.ref) || !containsPeriod(entry.period, context.period)
            || entry.population !== context.population || entry.case_unit !== context.case_unit) {
            reasons.add("INVALID_INPUT");
          } else {
            const calculated = evaluateNumericProducer(producerId, evaluationStage, budget);
            derivedTrace = calculated;
            const exactSet = (actual: readonly TypedRef[], expected: readonly TypedRef[]) => {
              const actualKeys = new Set(actual.map(refKey));
              return actualKeys.size === actual.length && actual.length === expected.length
                && expected.every(pointer => actualKeys.has(refKey(pointer)));
            };
            const expected = calculated.provenance;
            let numericMatch = false;
            if (calculated.value !== null) {
              try {
                const supplied = plain(entry.value) && entry.value.kind === "rational"
                  ? decodeRational(entry.value) : decimalRational(decodeDecimal(entry.value));
                numericMatch = supplied.numerator.toString() === calculated.value.numerator
                  && supplied.denominator.toString() === calculated.value.denominator;
              } catch (error) {
                if (!(error instanceof NumericFailure)) throw error;
                if (error.code === "NUMERIC_RESOURCE") throw new KernelFailure("EXECUTION_LIMIT_EXCEEDED", error.message);
                reasons.add("INVALID_INPUT");
              }
            }
            if (!numericMatch || !expected || !exactSet(provenance.input_fact_refs, expected.input_fact_refs)
              || !exactSet(provenance.input_evidence_refs, expected.input_evidence_refs)
              || !exactSet(provenance.dependency_closure, expected.dependency_closure)
              || "rule_id" in provenance && (provenance.rule_id !== producerId
                || !exactSet(provenance.input_fact_versions, expected.input_fact_versions))) {
              reasons.add("UNVERIFIED_DERIVED_PRODUCER");
            }
          }
        }
        else {
          if (!validFactValue(entry.value, descriptor, descriptorRef) || entry.unit !== descriptor.unit
            || !Array.isArray(descriptor.allowed_statuses) || !descriptor.allowed_statuses.includes(entry.status)
            || entry.derivation_provenance !== null) reasons.add("INVALID_INPUT");

          if (!acceptedStage[evaluationStage].has(entry.source_type) || entry.source_type === "registry" && entry.registry === null
            || entry.source_type !== "registry" && entry.registry !== null) reasons.add("INELIGIBLE_EVIDENCE");
          const original = entry.registry && authority.lookup(entry.registry.registry_version);
          const row = entry.registry && authority.lookup(entry.registry.source_row);
          const cell = entry.registry && authority.lookup(entry.registry.source_cell);
          if (entry.source_type === "registry" && (!original || !row || !cell || !entry.registry
            || original.original_file_sha256 !== entry.registry.original_file_sha256
            || original.mapping_version !== entry.registry.mapping_version
            || original.fingerprint_version !== entry.registry.fingerprint_version
            || !sameRef(row.registry_version_ref, original.ref) || !sameRef(cell.row_ref, row.ref)
            || !sameRef(entry.source_ref, cell.ref) || row.row_type !== "PROCESS"
            || row.analysis_unit_id !== context.primary_analysis_unit_id
            || !authority.lookup(original.evidence_ref)?.content.length)) reasons.add("INVALID_INPUT");
          if (entry.source_type !== "registry" && (entry.source_ref.record_type !== "Evidence"
            || !authority.lookup({ ...entry.source_ref, record_type: "Evidence" })?.content.length)) reasons.add("INSUFFICIENT_EVIDENCE");
          if (confirmed?.basis === "AUTHORITATIVE_SOURCE_ATTESTATION") {
            const origin = authority.lookup(confirmed.source_ref);
            if (!origin || origin.source_type !== entry.source_type
              || entry.source_type !== "registry" && !sameRef(origin.source_ref, entry.source_ref)
              || original && !sameRef(original.evidence_ref, origin.source_ref)) reasons.add("INELIGIBLE_EVIDENCE");
          }
          if (!sameRef(entry.context_ref, context.ref) || !containsPeriod(entry.period, context.period)
            || valueContext(context) && proposition && !containsPeriod(proposition.period, context.period)
            || entry.population !== context.population || entry.case_unit !== context.case_unit
            || proposition && (proposition.scope.process_id !== context.process_id
              || proposition.scope.system_ids.some(system => !context.system_ids.includes(system))
              || proposition.scope.organization_ids.some(organization => !context.organization_ids.includes(organization)))) reasons.add("CONTEXT_MISMATCH");

          if (!proposition || !("fact_binding" in proposition)
            || proposition.fact_binding.descriptor_ref !== descriptorRef || proposition.fact_binding.unit !== entry.unit
            || absence && proposition.domain !== absence.domain) reasons.add("UNCONFIRMED_INPUT");
          if (!proposition || proposition.value_sha256 !== ((Object.values(F1_DESCRIPTORS).some(path => path === descriptorRef) || f2Structured(descriptorRef) || f3Structured(descriptorRef) || f4Structured(descriptorRef) || f5Structured(descriptorRef)) ? f1ValueHash(entry.value) : captureInputData(entry.value).sha256)
            || !confirmed || !sameRef(confirmed.proposition_ref, entry.proposition_ref)
            || compareTime(confirmed.timestamp, assessmentTime) > 0) reasons.add("UNCONFIRMED_INPUT");
          if (entry.evidence_refs.length === 0 || entry.evidence_refs.some(pointer => !authority.lookup(pointer)?.content.length)
            || !authority.lookup(entry.currentness_basis)?.content.length) reasons.add("INSUFFICIENT_EVIDENCE");
        }
        const confirmation = entry.status === "Confirmed" && entry.confirmation_ref
          ? evaluateConfirmationAuthorityV2(config, authority, entry.confirmation_ref, budget) : null;
        const qualification = entry.status === "Confirmed" ? evaluateContextQualificationV2(config, authority, entry.proposition_ref,
          entry.qualification_ref, context, { kind: "NORMAL" }, assessmentTime, budget) : null;
        if (entry.status === "Confirmed" && authority.lookup(entry.qualification_ref)?.subject_type !== "FACT") {
          reasons.add("INELIGIBLE_EVIDENCE");
        }
        for (const reason of [...(confirmation?.reasons ?? []), ...(qualification?.reasons ?? [])]) reasons.add(reason);
        const dependencies = authority.dependencyClosure(factAuthorityRefs(entry), budget, [context.ref]);
        if (entry.status === "Confirmed" && dependencies.missing.length > 0) reasons.add("INSUFFICIENT_EVIDENCE");
        return { accepted: reasons.size === 0, ref: entry.ref, propositionRef: entry.proposition_ref,
          reasons: [...reasons].sort(), value: entry.value, confirmation, qualification, derivedTrace, dependencies };
      });
      const eligible = outcomes.filter(outcome => outcome.propositionRef !== undefined).filter(outcome => outcome.accepted);
      function distinctValues(candidates: typeof eligible) {
        return new Set(candidates.map(outcome => {
          if (valueContext(context) && plain(outcome.value)) {
            if (outcome.value.kind === "decimal") return JSON.stringify(encodeRational(decimalRational(decodeDecimal(outcome.value))));
            if (outcome.value.kind === "rational") return JSON.stringify(encodeRational(decodeRational(outcome.value)));
          }
          return comparableValue(outcome.value!);
        })).size;
      }
      const conflict = distinctValues(eligible) > 1;
      const disposition = conflict
        ? assessConflictDispositionsV2(config, authority, context.ref, eligible, input.conflict_disposition_refs, assessmentTime, budget) : null;
      const remaining = disposition?.selectedKeys
        ? eligible.filter(outcome => disposition.selectedKeys!.includes(refKey(outcome.ref))) : eligible;
      const unresolved = distinctValues(remaining) > 1;
      const result = { descriptorRef, contextRef: context.ref, stage: evaluationStage,
        value: unresolved || remaining.length === 0 ? null : remaining[0].value,
        reasons: [...new Set([...outcomes.flatMap(item => item.reasons),
          ...(disposition?.dispositions.flatMap(item => item.reasons) ?? []),
          ...(unresolved ? [unresolvedConflict] : outcomes.length === 0 ? ["MISSING_REQUIRED_INPUT"] : [])])].sort(),
        outcomes, conflict: disposition, selectedFactRefs: unresolved ? [] : remaining.map(outcome => outcome.ref) };
      budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(result), "utf8"));
      return immutable(result);
    }
    function evaluateAbsenceInputs(criterion: AbsenceCriterion, evaluationStage: Checked<typeof stage>, budget = new EvaluationBudget()) {
      if (!feasibilityContext(context)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Absence requires a hypothesis assessment.");
      const bindings = absenceByCriterion.get(criterion);
      if (!bindings?.length) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing qualified absence bindings.");
      const inputs = bindings.map(binding => {
        const evidence = evaluateFactInput("#" + binding.sourcePath, evaluationStage, budget);
        const truth: Truth = evidence.value === true ? "TRUE" : evidence.value === false ? "FALSE" : "UNKNOWN";
        return { binding, evidence, truth };
      });
      return immutable({
        predicates: Object.fromEntries(inputs.map(item => [item.binding.name, item.truth])),
        affecting_conflict: inputs.some(item => item.evidence.reasons.includes(unresolvedConflict)),
        inputs,
      });
    }

    function evaluateNumericProducer(ruleId: NumericProducer, evaluationStage: Checked<typeof stage>, budget = new EvaluationBudget()) {
      if (!valueContext(context) || (ruleId !== annualLaborRule && ruleId !== problemProxyRule)
        || (input.mode === "SCREENING" && ruleId !== annualLaborRule)) {
        throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Unsupported VALUE producer for this assessment.");
      }
      const rule = config.rules.find(candidate => candidate.id === ruleId);
      if (!rule) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "VALUE producer is not registered.");
      const multiply = ruleId === annualLaborRule;
      const inputs = rule.inputRefs.map(descriptor => evaluateFactInput(descriptor, evaluationStage, budget));
      const known = inputs.filter(item => item.value !== null);
      const conflict = inputs.some(item => item.reasons.includes(unresolvedConflict));
      const enough = multiply ? known.length === inputs.length : known.length > 0;
      let value = null;
      if (enough && !conflict) {
        const values = known.map(item => decimalRational(decodeDecimal(item.value)));
        const computed = multiply ? evaluateExactBinary(budget, "multiply", values[0], values[1]).result
          : evaluateExactCollection(budget, "max", values).result;
        if (typeof computed === "number" || computed === null) {
          throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Unexpected numeric producer output.");
        }
        value = encodeRational(computed);
      }
      const dependencies = valueDependencies(rule.inputRefs,
        inputs.flatMap(item => item.conflict?.dispositions.map(disposition => disposition.ref) ?? []), budget);
      const inputFactRefs = value === null ? [] : known.flatMap(item => item.selectedFactRefs);
      const provenance = value === null ? null : {
        rule_id: ruleId, rule_ref: "#" + rule.sourcePath, rule_version: "2.0",
        input_fact_refs: inputFactRefs,
        input_fact_versions: inputFactRefs,
        input_evidence_refs: dependencies.refs.filter(pointer => pointer.record_type === "Evidence"),
        dependency_closure: dependencies.refs,
      };
      const trace = { ruleId, ruleVersion: "2.0", ruleRef: "#" + rule.sourcePath, specRefs: rule.specRefs,
        configSha256: config.packageIdentity.configSha256, versions: input.versions, assessmentTime,
        contextRef: context.ref, baselineRef: context.baseline_ref, stage: evaluationStage,
        inputSnapshotRef: input.ref, inputSnapshotSha256: inputHash, inputs, value, dependencies,
        status: value === null ? "Unknown" : "Derived", unit: multiply ? "person_hours_per_year" : "percent",
        inputFactRefs, provenance,
        reasons: [...new Set(inputs.flatMap(item => item.reasons))].sort() };
      budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(trace), "utf8"));
      return immutable(trace);
    }

    function evaluateValueInputs(criterion: Checked<typeof valueCriterion>, evaluationStage: Checked<typeof stage>, budget = new EvaluationBudget()) {
      if (!valueContext(context) || !valueCriterion(criterion)
        || input.mode === "SCREENING" && criterion !== "V1" && criterion !== "V2") {
        throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Unsupported VALUE consumer for this assessment.");
      }
      type Input = ReturnType<typeof evaluateFactInput>;
      type Producer = ReturnType<typeof evaluateNumericProducer>;
      const inputs: Input[] = [];
      const read = (name: string) => {
        const trace = evaluateFactInput(name.startsWith("#/") ? name : "#/criteria/" + criterion + "/inputs/" + name,
          evaluationStage, budget);
        inputs.push(trace);
        return trace;
      };
      const conflicted = (item: Input) => item.reasons.includes(unresolvedConflict);
      const reasons = new Set<string>();
      const missingFacts: string[] = [];
      let selected: { descriptorRef: string; value: FactValue | NonNullable<Producer["value"]> } | null = null;
      const select = (item: Input) => item.value === null ? null : { descriptorRef: item.descriptorRef, value: item.value };
      let producer: Producer | null = null;
      let producerOutput: string | null = null;
      let verifiedGate: boolean | null = null;
      let semanticWarning: boolean | null = null;
      let percentCannotBeDetermined: boolean | null = null;
      let affectingConflict = false;
      const crossConflicts: ReturnType<typeof assessConflictDispositionsV2>[] = [];

      switch (criterion) {
        case "V1": {
          const frequency = read("annual_instances");
          affectingConflict = conflicted(frequency);
          if (frequency.value !== null && decodeDecimal(frequency.value).coefficient === 0n) {
            reasons.add("ZERO_OR_INACTIVE_PROCESS");
          } else {
            selected = select(frequency);
          }
          if (frequency.value === null) missingFacts.push("annual_instances");
          break;
        }
        case "V2": {
          producer = evaluateNumericProducer(annualLaborRule, evaluationStage, budget);
          producerOutput = "#/criteria/V2/inputs/annual_labor_hours";
          if (descriptors.has(producerOutput)) read(producerOutput);
          const warning = read("hours_per_instance_semantic_verification_required");
          const active = read("active_person_hours_confirmed");
          semanticWarning = warning.value === true ? true : warning.value === false ? false : null;
          if (evaluationStage === "VERIFIED_SCORE" && typeof active.value === "boolean") verifiedGate = active.value;
          affectingConflict = producer.reasons.includes(unresolvedConflict);
          if (producer.value !== null) selected = { descriptorRef: producerOutput, value: producer.value };
          break;
        }
        case "V3": {
          const share = read("manual_work_share_percent");
          affectingConflict = conflicted(share);
          selected = select(share);
          if (share.value === null) missingFacts.push("manual_work_share_percent");
          break;
        }
        case "V4": {
          const quantitative = read("standard_scenario_share_percent");
          const qualitative = read("repeatability_level");
          const impossible = read(v4Impossibility);
          if (typeof impossible.value === "boolean") percentCannotBeDetermined = impossible.value;
          const candidates = (item: Input) => {
            const keys = new Set(item.selectedFactRefs.map(refKey));
            return item.outcomes.flatMap(outcome => outcome.propositionRef && keys.has(refKey(outcome.ref))
              ? [{ ref: outcome.ref, propositionRef: outcome.propositionRef }] : []);
          };
          const percentCandidates = candidates(quantitative);
          const enumCandidates = candidates(qualitative);
          const excluded = new Set<string>();
          // Different representations only establish a contradiction when tied to the same proposition.
          const groupClaims = (claims: typeof percentCandidates) => {
            const groups = new Map<string, typeof claims>();
            for (const claim of claims) {
              const group = groups.get(claim.propositionRef.id);
              if (group) group.push(claim);
              else groups.set(claim.propositionRef.id, [claim]);
            }
            return groups;
          };
          const percentByProposition = groupClaims(percentCandidates);
          const enumByProposition = groupClaims(enumCandidates);
          for (const [propositionId, percentClaims] of percentByProposition) {
            const enumClaims = enumByProposition.get(propositionId);
            if (!enumClaims) continue;
            const contenders = [...percentClaims, ...enumClaims];
            const conflict = assessConflictDispositionsV2(config, authority, context.ref, contenders,
              input.conflict_disposition_refs, assessmentTime, budget);
            crossConflicts.push(conflict);
            const keys = new Set(conflict.selectedKeys);
            if (keys.size === 0 || (percentClaims.some(item => keys.has(refKey(item.ref)))
              && enumClaims.some(item => keys.has(refKey(item.ref))))) {
              affectingConflict = true;
            } else {
              for (const contender of contenders) if (!keys.has(refKey(contender.ref))) excluded.add(refKey(contender.ref));
            }
          }
          const percent = percentCandidates.some(item => !excluded.has(refKey(item.ref))) ? select(quantitative) : null;
          const level = enumCandidates.some(item => !excluded.has(refKey(item.ref))) ? select(qualitative) : null;
          affectingConflict ||= conflicted(quantitative) || percent === null && (conflicted(impossible) || conflicted(qualitative));
          selected = percent ?? (percentCannotBeDetermined === true ? level : null);
          break;
        }
        case "V5": {
          const direct = read("problem_case_share_percent");
          const qualitative = read("problematicity_level");
          producerOutput = "#/criteria/V5/inputs/problem_proxy";
          if (descriptors.has(producerOutput)) read(producerOutput);
          producer = evaluateNumericProducer(problemProxyRule, evaluationStage, budget);
          affectingConflict = conflicted(direct) || direct.value === null
            && (producer.reasons.includes(unresolvedConflict) || producer.value === null && conflicted(qualitative));
          selected = select(direct) ?? (producer.value === null
            ? select(qualitative) : { descriptorRef: producerOutput, value: producer.value });
          break;
        }
      }
      if (affectingConflict) {
        selected = null;
        reasons.add(unresolvedConflict);
      }
      const allInputs = [...inputs, ...(producer?.inputs ?? [])];
      const dispositionRefs = allInputs.flatMap(item => item.conflict?.dispositions.map(disposition => disposition.ref) ?? []);
      dispositionRefs.push(...crossConflicts.flatMap(conflict => conflict.dispositions.map(disposition => disposition.ref)));
      const descriptorRefs = allInputs.map(item => item.descriptorRef);
      if (producerOutput && !descriptorRefs.includes(producerOutput)) descriptorRefs.push(producerOutput);
      const dependencies = valueDependencies(descriptorRefs, dispositionRefs, budget);
      const result = { criterion, selected, value: selected?.value ?? null, inputs, producer, dependencies, crossConflicts,
        affectingConflict, missing_facts: missingFacts,
        percent_cannot_be_determined: percentCannotBeDetermined,
        hours_per_instance_semantic_verification_required: semanticWarning,
        verified_gate: verifiedGate, stage: evaluationStage, assessmentTime, versions: input.versions,
        contextRef: context.ref, baselineRef: context.baseline_ref,
        inputSnapshotRef: input.ref, inputSnapshotSha256: inputHash,
        reasons: [...new Set([...reasons, ...allInputs.flatMap(item => item.reasons),
          ...crossConflicts.flatMap(conflict => conflict.dispositions.flatMap(disposition => disposition.reasons))])].sort() };
      budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(result), "utf8"));
      return immutable(result);
    }
    function projectApplicableCauses(evaluationStage: Checked<typeof stage>, budget: EvaluationBudget) {
      const roots = new Map(input.atomic_cause_refs.map(pointer => [refKey(pointer), pointer]));
      const include: F1CauseUse = pointer => { roots.set(refKey(pointer), pointer); };
      // Run the same qualified branches as the consumers with owner conflicts disabled.
      // Their local cause checks register only evidence bound to the current proposition.
      for (const evaluate of [evaluateF1Inputs, evaluateF2Inputs, evaluateF3Inputs, evaluateF4Inputs, evaluateF5Inputs]) {
        evaluate(evaluationStage, budget, include);
      }
      return [...roots.values()];
    }

    function ownerConflictFor(evaluationStage: Checked<typeof stage>, budget: EvaluationBudget, include?: F1CauseUse) {
      let check: ReturnType<typeof createAtomicOwnerConflictCheckV2> | undefined;
      return (id: string) => {
        if (include) return null;
        check ??= createAtomicOwnerConflictCheckV2(config, authority, context,
          projectApplicableCauses(evaluationStage, budget), assessmentTime, budget, evaluationStage);
        return check(id);
      };
    }

    function withNestedConflictTrace(traces: readonly unknown[], checks: ReturnType<typeof createF1EvidenceChecks>) {
      return checks.conflictTrace.length ? [...traces, { nested_conflicts: checks.conflictTrace }] : traces;
    }

    function evaluateF1Inputs(evaluationStage: Checked<typeof stage>, budget = new EvaluationBudget(), include?: F1CauseUse) {
      if (input.mode !== "FEASIBILITY" || !feasibilityContext(context)) {
        throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "F1 requires a captured hypothesis assessment.");
      }
      const requirement = evaluateFactInput("#/criteria/F1/inputs/data_requirement_status", evaluationStage, budget);
      const groups = evaluateFactInput(F1_DESCRIPTORS.groups, evaluationStage, budget);
      const plans = evaluateFactInput(F1_DESCRIPTORS.plans, evaluationStage, budget);
      const critical = evaluateFactInput(F1_DESCRIPTORS.critical, evaluationStage, budget);
      const candidates = [groups.value, plans.value, critical.value].map(normalizeF1Value);
      const checks = createF1EvidenceChecks(config, authority, context, assessmentTime, evaluationStage,
        candidates, budget, input.conflict_disposition_refs, ownerConflictFor(evaluationStage, budget, include), "F1", f1RecordSchemas, include);
      const [groupValues, planValues, criticalValue] = candidates.map(checks.project);
      const result = evaluateF1Kernel(config, context, {
        requirement: requirement.value, groups: groupValues, plans: planValues, critical: criticalValue,
        traces: withNestedConflictTrace([requirement, groups, plans, critical], checks),
        reasons: [...requirement.reasons, ...groups.reasons, ...plans.reasons, ...critical.reasons],
      }, checks.check, checks.checkCause, budget);
      const identity = { input_snapshot_ref: input.ref, input_snapshot_sha256: inputHash };
      const absence_bindings = requirement.value === "CONFIRMED_NOT_REQUIRED"
        ? evaluateAbsenceInputs("F1", evaluationStage, budget) : null;
      return Object.freeze({ ...result, ...identity, versions: input.versions, assessment_time: assessmentTime, absence_bindings,
        verifyDerived: (candidate: unknown) => verifyF1Derived(result, candidate, identity) });
    }
    function evaluateF2Inputs(evaluationStage: Checked<typeof stage>, budget = new EvaluationBudget(), include?: F1CauseUse) {
      if (input.mode !== "FEASIBILITY" || !feasibilityContext(context)) {
        throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "F2 requires a captured hypothesis assessment.");
      }
      const requirement = evaluateFactInput("#/criteria/F2/inputs/integration_requirement_status", evaluationStage, budget);
      const required = evaluateFactInput(f2Descriptors.required, evaluationStage, budget);
      const paths = evaluateFactInput(f2Descriptors.paths, evaluationStage, budget);
      const architecture = evaluateFactInput(f2Descriptors.architecture, evaluationStage, budget);
      const candidates = [required.value, paths.value, architecture.value].map(normalizeF1Value);
      const traces = [requirement, required, paths, architecture];
      const checks = createF1EvidenceChecks(config, authority, context, assessmentTime, evaluationStage,
        candidates, budget, input.conflict_disposition_refs, ownerConflictFor(evaluationStage, budget, include), "F2", f2RecordSchemas, include);
      const result = evaluateF2Kernel(config, context, {
        requirement: requirement.value, required: checks.project(candidates[0]), paths: checks.project(candidates[1]),
        architecture: checks.project(candidates[2]), traces: withNestedConflictTrace(traces.map(normalizeF1Value), checks), reasons: traces.flatMap(item => item.reasons),
      }, checks.check, checks.checkCause, budget);
      const identity = { input_snapshot_ref: input.ref, input_snapshot_sha256: inputHash };
      const absence_bindings = requirement.value === "CONFIRMED_NOT_REQUIRED"
        ? evaluateAbsenceInputs("F2", evaluationStage, budget) : null;
      return Object.freeze({ ...result, ...identity, versions: input.versions, assessment_time: assessmentTime, absence_bindings,
        verifyDerived: (candidate: unknown) => verifyF2Derived(result, identity, candidate) });
    }
    function evaluateF3Inputs(evaluationStage: Checked<typeof stage>, budget = new EvaluationBudget(), include?: F1CauseUse) {
      if (input.mode !== "FEASIBILITY" || !feasibilityContext(context)) {
        throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "F3 requires a captured hypothesis assessment.");
      }
      const read = (name: string) => evaluateFactInput("#/criteria/F3/inputs/" + name, evaluationStage, budget);
      const requirement = read("technical_solution_requirement_status");
      const approach = read("solution_approach_defined");
      const defined = read("technical_success_criteria_defined");
      const assessments = Object.values(f3Descriptors).map(pointer => evaluateFactInput(pointer, evaluationStage, budget));
      const [capabilities, components, criteria, uncertainties] = assessments.map(item => normalizeF1Value(item.value));
      const candidates = [capabilities, components, criteria, uncertainties];
      const traces = [requirement, approach, defined, ...assessments];
      const checks = createF1EvidenceChecks(config, authority, context, assessmentTime, evaluationStage,
        candidates, budget, input.conflict_disposition_refs, ownerConflictFor(evaluationStage, budget, include), "F3", f3RecordSchemas, include);
      const result = evaluateF3Kernel(config, context, {
        requirement: requirement.value, approach: approach.value, defined: defined.value,
        capabilities: checks.project(capabilities), components: checks.project(components), criteria: checks.project(criteria),
        uncertainties: checks.project(uncertainties), traces: withNestedConflictTrace(traces.map(normalizeF1Value), checks),
        reasons: traces.flatMap(item => item.reasons),
      }, checks.check, checks.checkCause, pointer => {
        const proposition = authority.lookup(pointer);
        return !!proposition && sameRef(proposition.context_ref, context.ref)
          && proposition.scope.process_id === context.process_id && containsPeriod(proposition.period, context.period)
          && proposition.scope.system_ids.every(id => context.system_ids.includes(id))
          && proposition.scope.organization_ids.every(id => context.organization_ids.includes(id));
      }, budget);
      const identity = { input_snapshot_ref: input.ref, input_snapshot_sha256: inputHash,
        evaluation_stage: evaluationStage, assessment_time: assessmentTime };
      const absence_bindings = requirement.value === "CONFIRMED_NOT_REQUIRED"
        ? evaluateAbsenceInputs("F3", evaluationStage, budget) : null;
      const alternatives = include ? [] : evaluateF3Alternatives(input.f3_alternative_reviews ?? [], evaluationStage, budget);
      return Object.freeze({ ...result, ...identity, versions: input.versions, absence_bindings, alternatives,
        verifyDerived: (candidate: unknown) => verifyF3Derived(result, identity, candidate) });
    }
    function evaluateF3Alternatives(raw: readonly unknown[], evaluationStage: Checked<typeof stage>, budget: EvaluationBudget) {
      if (!raw.length) return [];
      if (!feasibilityContext(context)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "F3 requires a captured hypothesis assessment.");
      const reviews = (normalizeF1Value(raw) as readonly unknown[]).filter(reviewSchema);
      const checks = createF1EvidenceChecks(config, authority, context, assessmentTime, evaluationStage,
        reviews, budget, input.conflict_disposition_refs, () => null, "F3", { AlternativeReview: reviewSchema });
      return immutable(reviews.map(review => {
        const evidence = checks.check(review, "technical_maturity_validation", false, budget);
        const details = review.value;
        const options = details.admissible_options;
        const scoped = evidence.eligible && details.subject_ref.record_type === "TechnicalCapability"
          && sameRef(details.scope, context.scope_ref) && details.preserves_hypothesis_and_scope === "TRUE";
        const validOptions = options.every(option => option.option_ref.record_type === "TechnicalApproach")
          && new Set(options.map(option => option.option_ref.id)).size === options.length;
        const complete = scoped && validOptions && details.completeness === "COMPLETE" && !!review.proof
          && sameRef(details.completeness_confirmation_ref, review.proof.confirmation_ref) && details.reviewed_classes.length > 0
          && details.inclusion_exclusion_rationales.length > 0 && details.evidence_dispositions.length > 0;
        return { review, evidence, scoped, complete,
          viable: scoped && validOptions && options.some(option => option.viable === "TRUE"),
          no_viable: complete && options.length > 0 && options.every(option => option.viable === "FALSE") };
      }));
    }
    function evaluateF4Inputs(evaluationStage: Checked<typeof stage>, budget = new EvaluationBudget(), include?: F1CauseUse) {
      if (input.mode !== "FEASIBILITY" || !feasibilityContext(context)) {
        throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "F4 requires a captured hypothesis assessment.");
      }
      const reviewFact = evaluateFactInput(f4Descriptors.reviews, evaluationStage, budget);
      const constraintFact = evaluateFactInput(f4Descriptors.constraints, evaluationStage, budget);
      const traces = [reviewFact, constraintFact];
      const [reviews, constraints] = traces.map(item => normalizeF1Value(item.value));
      const checks = createF1EvidenceChecks(config, authority, context, assessmentTime, evaluationStage,
        [reviews, constraints], budget, input.conflict_disposition_refs, ownerConflictFor(evaluationStage, budget, include), "F4", f4RecordSchemas, include);
      const result = evaluateF4Kernel(config, context, {
        reviews: checks.project(reviews), constraints: checks.project(constraints), constraints_present: constraintFact.outcomes.length > 0,
        fact_dependencies: [context.process_context_ref, ...authority.dependencyClosure(Object.values(f4Descriptors).flatMap(pointer =>
          (descriptors.get(pointer) ?? []).filter(fact).flatMap(factAuthorityRefs)), budget, [context.ref]).refs],
        traces: withNestedConflictTrace(traces.map(normalizeF1Value), checks), reasons: [...reviewFact.reasons, ...constraintFact.reasons.filter(
          reason => reason !== "MISSING_REQUIRED_INPUT" || constraintFact.outcomes.length > 0)],
      }, checks.check, checks.checkCause, (pointer, expected) => {
        const source = authority.lookup(pointer);
        return source?.authority_domain === expected && source.status === "CURRENT"
          && (evaluationStage !== "PRE_SCORE" || source.source_type === "registry")
          && containsPeriod(source.effective_period, context.period)
          && source.scope_of_authority.process_ids.includes(context.process_id)
          && context.system_ids.every(id => source.scope_of_authority.system_ids.includes(id))
          && context.organization_ids.every(id => source.scope_of_authority.organization_ids.includes(id))
          && !!authority.lookup(source.source_ref)?.content.length ? source : null;
      }, budget);
      const identity = { input_snapshot_ref: input.ref, input_snapshot_sha256: inputHash,
        evaluation_stage: evaluationStage, assessment_time: assessmentTime };
      return Object.freeze({ ...result, ...identity, versions: input.versions,
        verifyDerived: (candidate: unknown) => verifyF4Derived(result, identity, candidate) });
    }
    function evaluateF5Inputs(evaluationStage: Checked<typeof stage>, budget = new EvaluationBudget(), include?: F1CauseUse) {
      if (input.mode !== "FEASIBILITY" || !feasibilityContext(context)) {
        throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "F5 requires a captured hypothesis assessment.");
      }
      const pointers = [f5Descriptors.effects, f5Descriptors.designs, f5Descriptors.freeze, f5Descriptors.completeness];
      const traces = pointers.map(pointer => evaluateFactInput(pointer, evaluationStage, budget));
      const [effects, designs, freeze, completeness] = traces.map(item => normalizeF1Value(item.value));
      const checks = createF1EvidenceChecks(config, authority, context, assessmentTime, evaluationStage,
        [effects, designs, freeze], budget, input.conflict_disposition_refs, ownerConflictFor(evaluationStage, budget, include), "F5", f5RecordSchemas, include);
      const entries = pointers.flatMap(pointer => (descriptors.get(pointer) ?? []).filter(fact));
      const factRefs = entries.flatMap(factAuthorityRefs);
      const factDependencies = authority.dependencyClosure(factRefs, budget, [context.ref]).refs;
      const result = evaluateF5Kernel(config, context, {
        effects: checks.project(effects), designs: checks.project(designs), freeze: checks.project(freeze), completeness,
        assessmentTime, traces: withNestedConflictTrace(traces.map(normalizeF1Value), checks),
        reasons: traces.flatMap(item => item.reasons), factDependencies: [context.process_context_ref, ...factDependencies],
      }, checks.check, checks.checkCause, (item, time) => {
        const confirmation = item.proof ? authority.lookup(item.proof.confirmation_ref) : undefined;
        const qualification = item.proof ? authority.lookup(item.proof.qualification_ref) : undefined;
        return !!confirmation && !!qualification && compareTime(confirmation.timestamp, time) <= 0
          && compareTime(qualification.timestamp, time) <= 0;
      }, budget);
      const identity = { input_snapshot_ref: input.ref, input_snapshot_sha256: inputHash,
        evaluation_stage: evaluationStage, assessment_time: assessmentTime };
      const alternative_evidence = !include && input.f5_alternative_evidence
        ? evaluateF5Alternatives(input.f5_alternative_evidence, effects, evaluationStage, budget) : null;
      return Object.freeze({ ...result, ...identity, versions: input.versions, alternative_evidence,
        verifyDerived: (candidate: unknown) => verifyF5Derived(result, identity, candidate) });
    }
    function evaluateF5Alternatives(raw: Checked<typeof f5AlternativeEvidence>, effects: unknown,
      evaluationStage: Checked<typeof stage>, budget: EvaluationBudget) {
      if (!feasibilityContext(context)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "F5 requires a captured hypothesis assessment.");
      const alternatives = normalizeF1Value(raw) as Checked<typeof f5AlternativeEvidence>;
      const roots = new Map<string, TypedRef<"AtomicRootCause">>();
      const ownerCheck: { check?: ReturnType<typeof createAtomicOwnerConflictCheckV2> } = {};
      const checks = createF1EvidenceChecks(config, authority, context, assessmentTime, evaluationStage,
        [effects, alternatives], budget, input.conflict_disposition_refs, id => ownerCheck.check?.(id) ?? null,
        "F5", { ...f5RecordSchemas, ...f5AlternativeRecordSchemas }, pointer => roots.set(refKey(pointer), pointer));
      const projected = { reviews: checks.project(alternatives.reviews) as readonly unknown[],
        terminal_assertions: checks.project(alternatives.terminal_assertions) as readonly unknown[] };
      const projectedEffects = checks.project(effects);
      const initial = bindF5AlternativeEvidence(context, projectedEffects, projected, checks.check, checks.checkCause, budget);
      // Terminal-only causes participate in the independent owner check.
      if (roots.size) ownerCheck.check = createAtomicOwnerConflictCheckV2(config, authority, context,
        [...projectApplicableCauses(evaluationStage, budget), ...roots.values()], assessmentTime, budget, evaluationStage);
      const qualified = ownerCheck.check
        ? bindF5AlternativeEvidence(context, projectedEffects, projected, checks.check, checks.checkCause, budget) : initial;
      budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(checks.conflictTrace), "utf8"));
      return immutable({ ...qualified, conflicts: checks.conflictTrace });
    }
    function evaluateOwnerInputs(criterion: Parameters<typeof filterOwnerPropositionsV2>[3], mandatoryInputs: ReadonlySet<string>,
      budget = new EvaluationBudget(), evaluationStage: Checked<typeof stage> = "INTERVIEW_SCORE") {
      if (input.mode !== "FEASIBILITY") throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Owner filtering needs a feasibility context.");
      return filterOwnerPropositionsV2(config, authority, context, criterion,
        projectApplicableCauses(evaluationStage, budget), mandatoryInputs, assessmentTime, budget, [], evaluationStage);
    }
    function evaluatePairQualifications(budget: EvaluationBudget) {
      if (!feasibilityContext(context)) return [];
      const candidates = (normalizeF1Value(input.pair_qualifications ?? []) as readonly unknown[]).filter(pairQualification);
      const checks = createF1EvidenceChecks(config, authority, context, assessmentTime, "INTERVIEW_SCORE", candidates,
        budget, input.conflict_disposition_refs, () => null, "F3", { AxisPairQualification: pairQualification });
      return immutable(candidates.map(item => ({
        item, evidence: checks.check(item, businessDomain, false, budget),
        scope_matches: sameRef(item.value.hypothesis_ref, context.hypothesis_ref)
          && sameRef(item.value.scope_ref, context.scope_ref) && sameRef(item.value.process_context_ref, context.process_context_ref),
      })));
    }
    function bindRiskCandidates() {
      if (!feasibilityContext(context)) return [];
      return (normalizeF1Value(input.risk_candidates ?? []) as readonly unknown[]).filter(riskCandidate)
        .filter(item => sameRef(item.context_ref, context.ref) && sameRef(item.scope, context.scope_ref)
          && item.affected_propositions_criteria.length > 0 && item.affected_propositions_criteria.every(target => {
            if (!target.proposition_ref) return true;
            const proposition = authority.lookup(target.proposition_ref);
            return !!proposition && sameRef(proposition.context_ref, context.ref);
          }));
    }
    return Object.freeze({ ok: true as const, bound: Object.freeze({ snapshot: input, authority, request: captured,
      recordIdentityHashes: validated.recordIdentities, evaluateFactInput, evaluateNumericProducer, evaluateValueInputs, evaluateAbsenceInputs, evaluateOwnerInputs,
      evaluatePairQualifications, bindRiskCandidates,
      evaluateF1Inputs: (evaluationStage: Checked<typeof stage>, budget?: EvaluationBudget) => evaluateF1Inputs(evaluationStage, budget),
      evaluateF2Inputs: (evaluationStage: Checked<typeof stage>, budget?: EvaluationBudget) => evaluateF2Inputs(evaluationStage, budget),
      evaluateF3Inputs: (evaluationStage: Checked<typeof stage>, budget?: EvaluationBudget) => evaluateF3Inputs(evaluationStage, budget),
      evaluateF4Inputs: (evaluationStage: Checked<typeof stage>, budget?: EvaluationBudget) => evaluateF4Inputs(evaluationStage, budget),
      evaluateF5Inputs: (evaluationStage: Checked<typeof stage>, budget?: EvaluationBudget) => evaluateF5Inputs(evaluationStage, budget),
    }) });
  } catch (error) {
    return inputFailure(error);
  }
}


/**
 * Bind a fresh input.v2 capture and link it to the validated input.v1 source.
 * The caller supplies the new qualified records. The binder never adds semantic bindings to existing evidence.
 */
export function requalifyAssessmentInputV1(sourceRequest: unknown, newRequest: unknown, config: ValidatedRuntimeConfig) {
  try {
    const legacy = captureAssessmentRequest(sourceRequest, config, legacyInputVersion);
    if (!legacy.ok) return legacy;
    const current = bindAssessmentV2(newRequest, config);
    if (!current.ok) return current;

    const source = legacy.captured, target = current.bound.request;
    const oldInput = source.input_snapshot, newInput = target.input_snapshot;
    const oldContext = oldInput.context, newContext = newInput.context;
    const sameSubject = feasibilityContext(oldContext) && feasibilityContext(newContext)
      ? sameRef(oldContext.hypothesis_ref, newContext.hypothesis_ref) && sameRef(oldContext.scope_ref, newContext.scope_ref)
      : valueContext(oldContext) && valueContext(newContext)
        && oldContext.baseline_ref.id === newContext.baseline_ref.id && oldContext.origin === newContext.origin;
    if (!sameSubject || source.request_id === target.request_id || sameRef(oldInput.ref, newInput.ref)
      || sameRef(source.proposed_snapshot_identity, target.proposed_snapshot_identity)
      || source.mode !== target.mode || oldInput.process_id !== newInput.process_id
      || oldInput.primary_analysis_unit_id !== newInput.primary_analysis_unit_id
      || compareTime(target.assessment_time, source.assessment_time) < 0
      || compareTime(newInput.captured_at, oldInput.captured_at) < 0) return failure("REQUALIFICATION_IDENTITY_MISMATCH");

    const identities = new Map<string, string>();
    if (!indexRecordIdentities(oldInput, identities) || !indexRecordIdentities(newInput, identities)) {
      return failure("REQUALIFICATION_IDENTITY_MISMATCH");
    }
    return Object.freeze({ ...current, source: Object.freeze({
      input_snapshot_ref: oldInput.ref,
      input_snapshot_sha256: source.input_snapshot_sha256,
      input_contract_version: legacyInputVersion,
    }) });
  } catch (error) {
    return inputFailure(error);
  }
}
