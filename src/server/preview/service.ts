import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ApplicationError } from "../errors";
import { ownValue } from "../lookup";
import { service } from "../runtime";
import { calculate, previewConfig } from "./scoring";
import { fields, type Baseline, type Declaration, type ManualFact, type Opportunity, type Workspace } from "@/v2/preview/contract";

type Snapshot = NonNullable<Opportunity["value"]>;
type Revision = { value: Snapshot; screening: NonNullable<Opportunity["screening"]>; baseline: Baseline | null; manual: ManualFact[] };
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

export function readWorkspace(id: string): Workspace {
  const registry = service().readRegistry(id);
  return { registryVersionId: id, fileName: registry.fileName, selectedSheet: registry.selectedSheet,
    state: registry.state, rows: registry.selectableProcesses.map(row => ({ ...row, screening: index(row.processId)?.active.screening ?? null })) };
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

function view(origin: ReturnType<typeof source>, revision: Revision | null, history: Opportunity["history"]): Opportunity {
  return { contract: "registry.preview.v2", process: origin.process, unitId: origin.record.analysisUnit.analysisUnitId,
    owner: origin.owner, baseline: revision?.baseline ?? null, manual: revision?.manual ?? [],
    screening: revision?.screening ?? null, value: revision?.value ?? null, history };
}
export function readOpportunity(id: string, snapshot?: string): Opportunity {
  const origin = source(id);
  const current = index(id);
  const history = current?.history ?? [];
  if (!snapshot) return view(origin, current?.active ?? null, history);
  const saved = history.some(item => item.id === snapshot) && read<Revision>(path.join(directory(id), checkedId(snapshot) + ".json"));
  if (!saved) throw new ApplicationError("SNAPSHOT_NOT_FOUND", "Снимок не найден.", 404);
  return view(origin, saved, history);
}

export async function recalculate(id: string, command: Record<string, unknown>): Promise<Opportunity> {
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
  const { value, screening, archive } = calculate(runtime, origin.record, origin.row, origin.registry, baseline, manual);
  const revision = { value, screening, baseline, manual };
  const history = [...(previous?.history ?? []), { id: value.id, assessmentTime: value.assessmentTime }];
  const folder = directory(id);
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, value.id + ".json"), JSON.stringify({ ...revision, archive }), { flag: "wx", flush: true });
  const temporary = path.join(folder, randomUUID() + ".tmp");
  writeFileSync(temporary, JSON.stringify({ active: revision, history }), { flag: "wx", flush: true });
  renameSync(temporary, path.join(folder, "index.json"));
  return view(origin, revision, history);
}
