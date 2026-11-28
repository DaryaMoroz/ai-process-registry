import { createHash, randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import type { ProcessRecord, SourceRow } from "../domain";
import { ApplicationError } from "../errors";
import { ASSESSMENT_INPUT_VERSION, assessmentSnapshotHash } from "../scoring-v2/binder";
import { captureInputData } from "../scoring-v2/input-data";
import { loadConfigFileV2 } from "../scoring-v2/loader";
import { captureBinary64, decimal, encodeDecimal } from "../scoring-v2/numeric";
import { at, record } from "../scoring-v2/model";
import { FROZEN_PACKAGE, NUMERIC_PROFILE } from "../scoring-v2/profile";
import { evaluateV2 } from "../scoring-v2/rule-engine";
import { archiveSnapshotV2 } from "../scoring-v2/snapshot-runtime";
import { validateConfigV2 } from "../scoring-v2/validator";
import type { Baseline, Declaration, ManualFact, ManualField, Opportunity, Screening } from "@/v2/preview/contract";

const ref = <T extends string>(record_type: T, id: string) => ({ record_type, id, version: "1" });
const domain = "business_requirement_scope_criticality";
const resultVersion = "registry.preview.v2";
const manualDescriptors: Record<ManualField, string> = {
  V3: "#/criteria/V3/inputs/manual_work_share_percent",
  V4: "#/criteria/V4/inputs/standard_scenario_share_percent",
  V5: "#/criteria/V5/inputs/problem_case_share_percent",
};
const registryDescriptors = [
  ["annual_instances", "#/criteria/V1/inputs/annual_instances", "instances_per_year"],
  ["annual_instances", "#/criteria/V2/inputs/annual_instances", "instances_per_year"],
  ["hours_per_instance", "#/criteria/V2/inputs/hours_per_instance", "person_hours_per_instance"],
] as const;

async function initialize() {
  const root = process.cwd();
  const loaded = await loadConfigFileV2(path.join(root, "scoring_config_v2.0.yaml"),
    FROZEN_PACKAGE.sources.map(({ name }) => ({ name, file: path.join(root, name) })));
  if (!loaded.ok) throw new Error("V2 package pin check failed: " + loaded.diagnostics.map(item => item.code).join(", "));
  const checked = validateConfigV2(loaded.candidate);
  if (!checked.ok) throw new Error("V2 package validation failed: " + checked.diagnostics.map(item => item.code).join(", "));
  const metadata = at(checked.config.capture.value, "#/metadata");
  if (!record(metadata)) throw new Error("Missing V2 package metadata.");
  const code = path.join(root, "src/server/scoring-v2");
  const hash = createHash("sha256");
  for (const name of readdirSync(code).filter(name => /\.(?:ts|json)$/.test(name)).sort()) {
    hash.update(name).update("\0").update(readFileSync(path.join(code, name))).update("\0");
  }
  const build_sha256 = hash.digest("hex");
  const build = { engine_version: "v2-preview-" + build_sha256.slice(0, 12), build_sha256 };
  const versions = {
    methodology_version: metadata.methodology_version, config_version: metadata.config_version,
    config_schema_version: metadata.schema_version, evidence_policy_version: metadata.evidence_policy_version,
    confirmation_policy_version: metadata.confirmation_policy_version, engine_version: build.engine_version,
    input_contract_version: ASSESSMENT_INPUT_VERSION, result_contract_version: resultVersion,
    numeric_profile_version: NUMERIC_PROFILE.version, binding_catalog_version: checked.config.profile.version,
    canonicalization_version: "registry.scoring-v2.input-c14n.v1",
  };
  return { config: checked.config, versions, build };
}

let configPromise: ReturnType<typeof initialize> | undefined;
export function previewConfig() {
  return configPromise ??= initialize().catch(error => { configPromise = undefined; throw error; });
}

export function calculate(runtime: Awaited<ReturnType<typeof previewConfig>>, process: ProcessRecord, row: SourceRow,
  registry: { checksum: string; fileName: string }, baseline: Baseline | null, manual: ManualFact[]) {
  const id = randomUUID(), now = new Date().toISOString();
  const unit = process.analysisUnit.analysisUnitId;
  const period = baseline
    ? { from: baseline.from + "T00:00:00.000Z", until: baseline.through + "T23:59:59.999Z" }
    : { from: now, until: null };
  const scope = { process_id: process.processId, system_ids: [], organization_ids: [] };
  const authorization = { process_ids: [scope.process_id], system_ids: [], organization_ids: [] };
  const context = {
    ref: ref("AssessmentContext", id), ...scope, primary_analysis_unit_id: unit, period,
    population: baseline?.population ?? "UNDECLARED", case_unit: baseline?.caseUnit ?? "UNDECLARED",
    baseline_ref: ref("ProcessValueBaseline", id), fact_snapshot_ref: ref("FactSnapshot", id), origin: "PROCESS",
  };
  const authority_records: unknown[] = [];
  const facts: unknown[] = [];
  const cellByFact = new Map<string, string>();
  const evidenceByFact = new Map<string, string>();

  function evidence(key: string, content: string) {
    const pointer = ref("Evidence", key);
    authority_records.push({ ref: pointer, content });
    return pointer;
  }
  function approval(key: string, declaration: Declaration) {
    const proof = evidence(key + "-authority", JSON.stringify(declaration));
    const refs = [proof];
    const capability = ref("CapabilityGrant", key);
    const grant = ref("AuthorityGrant", key);
    const binding = ref("ActorRoleBinding", key);
    const actor_id = declaration.owner;
    const active = { from: now, until: null };
    authority_records.push(
      { ref: capability, actor_id, capability: "CONFIRM", period: active, scope: authorization,
        status: "VERIFIED_ACTIVE", verified_at: now, revoked_at: null, evidence_refs: refs },
      { ref: grant, actor_id, issuer_id: declaration.owner, domain, domain_role: "process_owner",
        authorization_scope: authorization, period: active, verified_at: now, status: "VERIFIED_ACTIVE",
        revoked_at: null, delegated_from_ref: null, evidence_refs: refs },
      { ref: binding, actor_id, domain, domain_role: "process_owner", authorization_scope: authorization,
        authority_basis_ref: grant, binding_status: "VERIFIED_ACTIVE", period: active, verified_at: now, revoked_at: null },
    );
    return { actor_id, role_binding_ref: binding, capability_ref: capability, timestamp: now, evidence_refs: refs };
  }
  const registryEvidence = baseline && evidence(id + "-workbook", registry.fileName + " · SHA-256 " + registry.checksum);
  const registryRef = ref("RegistryVersion", process.registryVersionId);
  const rowRef = ref("SourceRow", row.sourceRowId);
  const registrySources = new Set<string>();
  if (registryEvidence) authority_records.push(
    { ref: registryRef, original_file_sha256: registry.checksum, mapping_version: row.mappingVersion,
      fingerprint_version: row.fingerprintVersion, evidence_ref: registryEvidence },
    { ref: rowRef, registry_version_ref: registryRef, analysis_unit_id: unit, row_type: "PROCESS",
      sheet: row.sheetName, address: String(row.excelRowNumber) },
  );
  function add(key: string, descriptor_ref: string, unit: string, value: ReturnType<typeof encodeDecimal>,
    proof: ReturnType<typeof evidence>, confirmation: ReturnType<typeof approval> | null, cellId?: string) {
    const sourceCell = cellId ? ref("SourceCell", cellId) : null;
    const proposition_ref = ref("Proposition", key);
    const confirmation_ref = confirmation ? ref("ConfirmationRecord", key) : null;
    const qualification_ref = ref("EvidenceQualification", key);
    const policy_ref = ref("ConfirmationPolicy", key);
    const evidence_refs = [proof, ...(confirmation?.evidence_refs ?? [])];
    if (confirmation) {
      authority_records.push(
        { ref: proposition_ref, context_ref: context.ref, domain, period, scope, fact_binding: { descriptor_ref, unit },
          value_sha256: captureInputData(value).sha256 },
        { ref: policy_ref, domain, mode: "ANY_OF_ROLE_GROUP", scope: authorization, role_groups: [["process_owner"]],
          allowed_basis: ["HUMAN_CONFIRMATION"], distinct_actor_required: false, source_authority_requirements: null },
        { ref: confirmation_ref, decision: "CONFIRMED", basis: "HUMAN_CONFIRMATION", proposition_ref, context_ref: context.ref,
          policy_ref, timestamp: now, evidence_refs, approvals: [confirmation] },
        { ref: qualification_ref, proposition_ref, context_ref: context.ref, period, population: context.population,
          case_unit: context.case_unit, scope: authorization, evidence_refs, applicability: "APPLIES", validity: "VALID_FOR_CONTEXT",
          subject_type: "FACT", policy_ref, qualifiers: [confirmation], timestamp: now },
      );
    }
    facts.push({
      ref: ref("Fact", key), descriptor_ref, context_ref: context.ref, unit, period, population: context.population,
      case_unit: context.case_unit, source_type: sourceCell ? "registry" : "document", source_ref: sourceCell ?? proof,
      proposition_ref, evidence_refs, qualification_ref, currentness_basis: proof, confirmation_ref,
      status: confirmation ? "Confirmed" : "Inferred", value, derivation_provenance: null,
      registry: sourceCell ? { source_cell: sourceCell, source_row: rowRef, registry_version: registryRef,
        original_file_sha256: registry.checksum, mapping_version: row.mappingVersion, fingerprint_version: row.fingerprintVersion } : null,
    });
    if (sourceCell) cellByFact.set(key, sourceCell.id);
  }

  if (baseline && registryEvidence) {
    const confirm = approval(id + "-baseline", baseline.declaration);
    for (const [field, descriptor, unit] of registryDescriptors) {
      const cell = row.cells.find(candidate => candidate.canonicalField === field);
      if (!cell || typeof cell.normalizedValue !== "number") continue;
      if (!registrySources.has(cell.sourceCellId)) {
        authority_records.push({ ref: ref("SourceCell", cell.sourceCellId), row_ref: rowRef, address: cell.coordinate });
        registrySources.add(cell.sourceCellId);
      }
      add(id + "-" + descriptor, descriptor, unit, encodeDecimal(captureBinary64(cell.normalizedValue)), registryEvidence, confirm, cell.sourceCellId);
    }
  }
  for (const item of manual) {
    const key = id + "-" + item.id;
    const proof = evidence(key, item.source);
    const confirm = item.declaration && baseline ? approval(key, item.declaration) : null;
    add(key, manualDescriptors[item.field], "percent", encodeDecimal(decimal(item.percent)), proof, confirm);
    evidenceByFact.set(key, item.source);
  }
  const { config, versions, build } = runtime;
  function request(mode: "VALUE" | "SCREENING") {
    const input_snapshot = { ref: ref("InputSnapshot", mode + "-" + id), mode, process_id: process.processId,
      primary_analysis_unit_id: unit, versions, config_sha256: config.packageIdentity.configSha256, context,
      captured_at: now, authority_records, facts, conflict_disposition_refs: [], atomic_cause_refs: [] };
    return { request_id: mode + "-" + id, mode, context_ref: context.ref, input_snapshot_ref: input_snapshot.ref,
      input_snapshot_sha256: assessmentSnapshotHash(input_snapshot), expected_versions: versions,
      assessment_time: now, calculation_time: now, proposed_snapshot_identity: ref(mode === "VALUE" ? "AxisSnapshot" : "ScreeningResult", id),
      reuse_candidate_refs: [], input_snapshot };
  }
  const screened = evaluateV2(request("SCREENING"), config);
  const archived = archiveSnapshotV2(request("VALUE"), config, build);
  if (!screened.ok || !("triage" in screened) || !archived.ok || !("intra_axis_compatibility" in archived.result) || archived.result.mode !== "VALUE") {
    throw new ApplicationError("V2_CALCULATION_FAILED", "Движок V2 не завершил расчёт.", 500);
  }
  const screening: Screening = { priority: screened.triage, v1: screened.criteria[0].score, v2: screened.criteria[1].score, warnings: screened.warnings };
  // The archive's non-distributive Omit erases the axis-specific fields from its TypeScript type.
  type ValueResult = Extract<ReturnType<typeof evaluateV2>, { ok: true; mode: "VALUE" }>;
  const result = archived.result as typeof archived.result &
    Pick<ValueResult, "aggregate" | "evidence_stage" | "intra_axis_compatibility">;
  const aggregate = result.aggregate;
  const value: NonNullable<Opportunity["value"]> = {
    id, baselineId: context.baseline_ref.id, stage: result.evidence_stage, compatibility: result.intra_axis_compatibility,
    assessmentTime: now, configHash: config.packageIdentity.configSha256, engineVersion: build.engine_version,
    resultHash: result.semantic_result_hash,
    criteria: result.criteria.map(item => ({
      id: item.criterion_id, score: item.score, rule: item.root_rule_id, conflict: item.affecting_conflict,
      reasons: item.reasons, missing: "missing_inputs" in item ? item.missing_inputs as readonly string[] : [],
      cells: [...new Set(item.used_fact_refs.flatMap(pointer => cellByFact.get(pointer.id) ?? []))],
      evidence: [...new Set(item.used_fact_refs.flatMap(pointer => evidenceByFact.get(pointer.id) ?? []))],
    })),
    aggregate: aggregate && { knownCount: aggregate.known_count, knownSum: aggregate.known_sum, coverage: aggregate.coverage,
      range: [aggregate.range_min, aggregate.range_max], fullScore: aggregate.full_score },
  };
  return { value, screening, archive: archived.archive };
}
