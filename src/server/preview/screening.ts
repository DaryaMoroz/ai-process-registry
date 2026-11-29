import { randomUUID } from "node:crypto";
import type { ProcessRecord, SourceCell, SourceRow } from "../domain";
import { normalize } from "../registry/mapping";
import { evaluateRegistryScreeningV2 } from "../scoring-v2/rule-engine";
import { fields, screeningFields, type RegistrySignal, type RegistrySource, type Screening,
  type ScreeningCorrection, type ScreeningField, type ScreeningInput, type ScreeningRecord } from "@/v2/preview/contract";
import type { previewConfig } from "./scoring";

type Runtime = Awaited<ReturnType<typeof previewConfig>>;
type Registry = { fileName: string };

function source(row: SourceRow, registry: Registry, cell: SourceCell): RegistrySource {
  return { registryVersionId: row.registryVersionId, file: registry.fileName, sheet: row.sheetName,
    row: row.excelRowNumber, cell: cell.coordinate, sourceReferenceId: cell.sourceCellId };
}

const inputReasons: Record<string, string> = {
  MISSING: "нет данных в реестре",
  INVALID_NUMBER: "значение нельзя однозначно прочитать как число",
  NEGATIVE_NUMBER: "отрицательное значение недопустимо",
  UNSUPPORTED_CELL_TYPE: "недопустимый тип ячейки",
  EXCEL_ERROR_VALUE: "ошибка Excel",
  FORMULA_CACHE_MISSING: "нет сохранённого результата формулы",
  FORMULA_CACHE_ERROR: "сохранённый результат формулы содержит ошибку",
  FORMULA_CACHE_UNINTERPRETABLE: "сохранённый результат формулы неоднозначен",
};

function input(row: SourceRow, registry: Registry, field: ScreeningField): ScreeningInput {
  const cell = row.cells.find(candidate => candidate.canonicalField === field);
  const value = typeof cell?.normalizedValue === "number" ? cell.normalizedValue : null;
  const reason = value !== null ? null : inputReasons[cell?.normalizationStatus ?? "MISSING"] ?? "недопустимое значение";
  return { value, reason, source: cell ? source(row, registry, cell) : null };
}

export function screenRegistryRow(runtime: Runtime, row: SourceRow, registry: Registry,
  previous?: Screening, correction: ScreeningCorrection | null = null, requiresSemanticVerification = false): Screening {
  const inputs = previous ? { ...previous.inputs } : {
    annual_instances: input(row, registry, "annual_instances"),
    hours_per_instance: input(row, registry, "hours_per_instance"),
  };
  if (correction) inputs[correction.field] = { value: correction.value, reason: null, source: null };

  const frequency = inputs.annual_instances;
  const hours = inputs.hours_per_instance;
  const result = evaluateRegistryScreeningV2(runtime.config, frequency.value, hours.value);
  const explain = (field: ScreeningField) => inputs[field].reason ? screeningFields[field] + ": " + inputs[field].reason : null;
  const v1 = result.v1 !== null ? null : explain("annual_instances") ??
    (frequency.value === 0 ? "Частота равна нулю: V1 требует уточнения" : "Для V1 требуется целое число случаев в год");
  const v2 = result.v2 !== null ? null : [explain("annual_instances"), explain("hours_per_instance")].filter(Boolean).join("; ")
    || "Проверьте допустимость частоты и трудоёмкости";
  const annual = result.annualLabor;
  const warnings = [...new Set([...(previous?.warnings ?? []), ...(requiresSemanticVerification ? ["HOURS_PER_INSTANCE_SEMANTIC_VERIFICATION_REQUIRED"] : [])])];
  return { id: randomUUID(), priority: result.triage, v1: result.v1, v2: result.v2, warnings,
    annualLabor: annual && (annual.denominator === "1" ? annual.numerator : annual.numerator + "/" + annual.denominator),
    criteria: { v1, v2 }, inputs, correction,
    provenance: { methodologyVersion: String(runtime.versions.methodology_version), configVersion: String(runtime.versions.config_version),
      configHash: runtime.config.packageIdentity.configSha256, engineVersion: runtime.build.engine_version, buildHash: runtime.build.build_sha256,
      calculatedAt: new Date().toISOString(), mappingVersion: row.mappingVersion,
      trace: { criteria: result.criterionTrace, annualLabor: result.annualLaborTrace, triage: result.trace } } };
}

const directFields = { V3: "manual_work_share_percent", V4: "standard_scenario_share_percent", V5: "problem_case_share_percent" } as const;
const paperObservation: Record<string, string> = { paper: "Бумажный документооборот", paperless: "Безбумажный документооборот" };

function signals(row: SourceRow, registry: Registry): RegistrySignal[] {
  const result: RegistrySignal[] = [];
  for (const criterion of ["V3", "V4", "V5"] as const) {
    const label = fields[criterion];
    const field = directFields[criterion];
    const cells = row.cells.filter(cell => cell.canonicalField === field || (cell.canonicalField === "unmapped" &&
      [field, label.toLowerCase(), label.toLowerCase() + ", %"].includes(cell.officialHeader.toLowerCase())));
    if (cells.length !== 1) continue;
    const [cell] = cells;
    // Supplemental columns are observations only and never enter formal VALUE mapping.
    const value = normalize(cell, { field, header: label, numeric: true }).value;
    if (typeof value === "number" && value <= 100) result.push({
      criterion, label, value: value + "%", kind: "direct", source: source(row, registry, cell),
    });
  }
  const paper = row.cells.find(cell => cell.canonicalField === "paper_status");
  const label = typeof paper?.normalizedValue === "string" ? paperObservation[paper.normalizedValue] : undefined;
  if (paper && label) result.push({ criterion: "V3", label: "Тип процесса", value: label, kind: "observation", source: source(row, registry, paper) });
  return result;
}

/** Propagate an existing qualified semantic flag; do not invent a numeric threshold. */
export function semanticWarning(process: ProcessRecord): boolean {
  return process.issues.some(issue => issue.code.toUpperCase() === "HOURS_PER_INSTANCE_SEMANTIC_VERIFICATION_REQUIRED") ||
    process.facts.some(fact => fact.field === "hours_per_instance_semantic_verification_required" && fact.factStatus === "Confirmed" && fact.value === true);
}

export function refreshScreening(runtime: Runtime, row: SourceRow, registry: Registry, process: ProcessRecord): ScreeningRecord {
  const previous = process.previewScreening;
  if (previous?.signalsVersion === 1) return previous;
  return { revisions: previous?.revisions ?? [screenRegistryRow(runtime, row, registry, undefined, null, semanticWarning(process))],
    signals: signals(row, registry), signalsVersion: 1 };
}
