import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ApplicationError } from "../errors";
import { ownValue } from "../lookup";
import { service } from "../runtime";
import { calculate, previewConfig } from "./scoring";
import { refreshScreening, screenRegistryRow, semanticWarning } from "./screening";
import { readWorkbook } from "../registry/parser";
import { restoreExtraHeaders } from "../registry/mapping";
import { sha256 } from "../identity";
import { screeningFields, type ScreeningField, type ScreeningCorrection, fields, type Baseline, type Declaration, type ManualFact, type Opportunity, type Workspace } from "@/v2/preview/contract";

type Snapshot = NonNullable<Opportunity["value"]>;
type Revision = { value: Snapshot; screening: Opportunity["screening"]; baseline: Baseline | null; manual: ManualFact[] };
type Index = { active: Revision; history: Opportunity["history"] };

const invalid = (message: string) => new ApplicationError("PREVIEW_INVALID_INPUT", message, 400);
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function checkedId(value: unknown) {
  if (typeof value !== "string" || !uuid.test(value)) throw invalid("Некорректный идентификатор.");
  return value;
}
export function object(value: unknown) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw invalid("Параметры операции некорректны.");
  return value as Record<string, unknown>;
}
export function field(value: unknown, name: string, limit: number) {
  if (typeof value !== "string" || !value.trim() || value.length > limit) throw invalid("Проверьте поле «" + name + "».");
  return value.trim();
}
export function date(value: unknown, label: string) {
  const input = field(value, label, 10);
  const time = Date.parse(input + "T00:00:00.000Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input) || !Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== input) throw invalid("Укажите корректную дату.");
  return input;
}
function declaration(value: unknown, owner: string | null): Declaration {
  const input = object(value);
  const name = field(input.owner, "Владелец процесса", 300);
  if (!owner || name.toLocaleLowerCase("ru") !== owner.trim().toLocaleLowerCase("ru") || input.accepted !== true) {
    throw invalid("Подтверждение требует имени владельца из реестра и явного заявления о полномочиях.");
  }
  return { owner, authority: field(input.authority, "Основание полномочий", 500) };
}

export function directory(id: string) {
  return path.join(service().store.directory, "preview-v2", checkedId(id));
}
export function read<T>(file: string): T | null {
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as T : null;
}
function index(id: string) { return read<Index>(path.join(directory(id), "index.json")); }

async function initializeScreening(registryId: string, ids: string[]) {
  const store = service().store;
  const current = store.read();
  if (ids.every(id => ownValue(current.processes, id)?.previewScreening?.signalsVersion === 1)) return;
  const runtime = await previewConfig();
  store.transaction(db => {
    const registry = ownValue(db.registries, registryId);
    if (!registry) return;
    const rowsBySheet = new Map<string, Map<string, (typeof registry.sheets)[string]["rows"][number]>>();
    let workbook: ReturnType<typeof readWorkbook> | undefined;
    for (const id of ids) {
      const process = ownValue(db.processes, id);
      if (!process || process.registryVersionId !== registryId || process.previewScreening?.signalsVersion === 1) continue;
      let rows = rowsBySheet.get(process.sheetName);
      if (!rows) {
        const sheet = ownValue(registry.sheets, process.sheetName);
        if (!sheet) continue;
        if (sheet.rows.some(row => row.cells.some(cell => cell.canonicalField === "unmapped" && !cell.officialHeader))) {
          if (!workbook) {
            const bytes = store.readOriginal(registryId);
            if (sha256(bytes) !== registry.view.checksum) throw new ApplicationError("SOURCE_CHECKSUM_MISMATCH", "Контрольная сумма сохранённого файла изменилась.", 409);
            workbook = readWorkbook(bytes, registry.view.fileName);
          }
          restoreExtraHeaders(sheet.rows, workbook.readSheet(process.sheetName));
        }
        rows = new Map(sheet.rows.map(row => [row.sourceRowId, row]));
        rowsBySheet.set(process.sheetName, rows);
      }
      const row = rows.get(process.sourceRowId);
      if (row?.rowType === "PROCESS" && row.scoringEligible) process.previewScreening = refreshScreening(runtime, row, registry.view, process);
    }
  });
}

export async function readWorkspace(id: string): Promise<Workspace> {
  const registry = service().readRegistry(id);
  await initializeScreening(id, registry.selectableProcesses.map(row => row.processId));
  const processes = service().store.read().processes;
  return { registryVersionId: id, fileName: registry.fileName, selectedSheet: registry.selectedSheet,
    state: registry.state, rows: registry.selectableProcesses.map(row => {
      const saved = ownValue(processes, row.processId)?.previewScreening;
      return { ...row, screening: saved?.revisions.at(-1) ?? null, registrySignals: saved?.signals ?? [] };
    }) };
}

function source(id: string) {
  const db = service().store.read();
  const process = ownValue(db.processes, id);
  const registry = process && ownValue(db.registries, process.registryVersionId);
  const row = process && registry && ownValue(registry.sheets, process.sheetName)?.rows.find(item => item.sourceRowId === process.sourceRowId);
  if (!process || !registry || !row || !row.scoringEligible) throw new ApplicationError("PROCESS_NOT_FOUND", "Процесс не найден.", 404);
  const owner = process.facts.find(fact => fact.field === "process_owner")?.value;
  const { processId, processName, sourceRegistry, sourceFacts, dataQualityIssues } = service().readProcess(id);
  return { record: process, registry: registry.view, row, owner: typeof owner === "string" ? owner : null,
    process: { processId, processName, sourceRegistry, sourceFacts, dataQualityIssues } };
}

function view(origin: ReturnType<typeof source>, revision: Revision | null, history: Opportunity["history"], historical = false): Opportunity {
  return { contract: "registry.preview.v2", process: origin.process, unitId: origin.record.analysisUnit.analysisUnitId,
    owner: origin.owner, baseline: revision?.baseline ?? null, manual: revision?.manual ?? [],
    screening: historical ? revision?.screening ?? null : origin.record.previewScreening?.revisions.at(-1) ?? null,
    screeningHistory: origin.record.previewScreening?.revisions ?? [], registrySignals: origin.record.previewScreening?.signals ?? [],
    value: revision?.value ?? null, history };
}
export function readOpportunity(id: string, snapshot?: string): Opportunity {
  const origin = source(id);
  const current = index(id);
  const history = current?.history ?? [];
  if (!snapshot) return view(origin, current?.active ?? null, history);
  const saved = history.some(item => item.id === snapshot) && read<Revision>(path.join(directory(id), checkedId(snapshot) + ".json"));
  if (!saved) throw new ApplicationError("SNAPSHOT_NOT_FOUND", "Снимок не найден.", 404);
  return view(origin, saved, history, true);
}

async function ensureProcessScreening(id: string) {
  const process = ownValue(service().store.read().processes, id);
  if (process && process.previewScreening?.signalsVersion !== 1) await initializeScreening(process.registryVersionId, [id]);
}

export async function readScreenedOpportunity(id: string, snapshot?: string): Promise<Opportunity> {
  if (!snapshot) await ensureProcessScreening(id);
  return readOpportunity(id, snapshot);
}

export async function recalculate(id: string, command: Record<string, unknown>): Promise<Opportunity> {
  await ensureProcessScreening(id);
  const runtime = await previewConfig();
  const origin = source(id);
  const previous = index(id);
  if (command.expectedSnapshot !== (previous?.active.value.id ?? null)) {
    throw new ApplicationError("STALE_CONTEXT", "Данные изменились. Обновите карточку перед повторным вводом.", 409);
  }
  let baseline = previous?.active.baseline ?? null;
  let manual = previous?.active.manual ?? [];
  if (command.operation === "SetBaseline") {
    if (baseline) throw new ApplicationError("BASELINE_EXISTS", "Контекст этого расчёта уже подтверждён.", 409);
    const input = object(command.baseline);
    const from = date(input.from, "Начало периода"), through = date(input.through, "Конец периода");
    if (from > through) throw invalid("Конец периода должен быть не раньше начала.");
    baseline = { from, through, population: field(input.population, "Совокупность", 200),
      caseUnit: field(input.caseUnit, "Единица случая", 200), declaration: declaration(input.declaration, origin.owner) };
  } else if (command.operation === "AddFact") {
    const input = object(command.fact);
    const name = input.field;
    const percent = field(input.percent, "Доля, %", 32).replace(",", ".");
    if (typeof name !== "string" || !Object.hasOwn(fields, name) || !/^\d{1,3}(?:\.\d+)?$/.test(percent) || Number(percent) > 100) {
      throw invalid("Введите долю от 0 до 100% для одного из критериев V3–V5.");
    }
    if (input.declaration && !baseline) throw invalid("Сначала укажите период и подтвердите контекст процесса.");
    const entry: ManualFact = { id: randomUUID(), recordedAt: new Date().toISOString(), field: name as ManualFact["field"],
      percent, source: field(input.source, "Источник значения", 1500),
      declaration: input.declaration == null ? null : declaration(input.declaration, origin.owner) };
    manual = [...manual.filter(item => item.declaration || item.field !== entry.field), entry];
  } else if (previous) {
    return view(origin, previous.active, previous.history);
  }
  const { value, archive } = calculate(runtime, origin.record, origin.row, origin.registry, baseline, manual);
  const revision = { value, screening: origin.record.previewScreening?.revisions.at(-1) ?? null, baseline, manual };
  const history = [...(previous?.history ?? []), { id: value.id, assessmentTime: value.assessmentTime }];
  const folder = directory(id);
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, value.id + ".json"), JSON.stringify({ ...revision, archive }), { flag: "wx", flush: true });
  const temporary = path.join(folder, randomUUID() + ".tmp");
  writeFileSync(temporary, JSON.stringify({ active: revision, history }), { flag: "wx", flush: true });
  renameSync(temporary, path.join(folder, "index.json"));
  return view(origin, revision, history);
}

export async function correctScreening(id: string, command: Record<string, unknown>): Promise<Opportunity> {
  await ensureProcessScreening(id);
  const runtime = await previewConfig();
  const origin = source(id);
  const input = object(command.correction);
  const key = input.field;
  if (typeof key !== "string" || !Object.hasOwn(screeningFields, key)) throw invalid("Выберите показатель скрининга.");
  const raw = field(input.value, "Новое значение", 32).replace(",", ".");
  const value = Number(raw);
  if (!/^\d+(?:\.\d+)?$/.test(raw) || !Number.isFinite(value) || value > Number.MAX_SAFE_INTEGER ||
      (key === "annual_instances" && !Number.isSafeInteger(value))) throw invalid("Введите допустимое неотрицательное число. Частота должна быть целой.");
  const correction: ScreeningCorrection = {
    field: key as ScreeningField, value, evidence: field(input.evidence, "Источник исправления", 1500),
    declaration: declaration(input.declaration, origin.owner), role: "process_owner", timestamp: new Date().toISOString(),
  };
  service().store.transaction(db => {
    const saved = ownValue(db.processes, id)?.previewScreening;
    const previous = saved?.revisions.at(-1);
    if (!saved || !previous || command.expectedScreening !== previous.id) {
      throw new ApplicationError("STALE_CONTEXT", "Данные скрининга изменились. Обновите карточку.", 409);
    }
    saved.revisions.push(screenRegistryRow(runtime, origin.row, origin.registry, previous, correction, semanticWarning(origin.record)));
  });
  return readOpportunity(id);
}
