import { randomUUID } from "node:crypto";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Confirmation, FeasibilityFact, HypothesisAssessment, HypothesisSummary, HypothesisWorkspace, Opportunity, Scope } from "@/v2/preview/contract";
import { ApplicationError } from "../errors";
import { badInput, calculateFeasibility, inputCatalog } from "./feasibility";
import { previewConfig } from "./scoring";
import { checkedId, date, directory, field, object, read, readOpportunity, readScreenedOpportunity } from "./service";

type History = HypothesisAssessment["history"];
type Entry = { summary: HypothesisSummary; revision: string; facts: FeasibilityFact[]; history: History; valueId: string | null; stale: boolean };
type Saved = Pick<Entry, "summary" | "facts" | "valueId"> & {
  screening?: Opportunity["screening"]; screeningHistory?: Opportunity["screeningHistory"] };
const listFile = (id: string) => path.join(directory(id), "hypotheses.json");
const entries = (id: string) => read<Entry[]>(listFile(id)) ?? [];
const scopeFields = ["includedActions", "excludedActions", "includedStages", "excludedStages", "includedCases", "excludedCases", "systems", "organizations"] as const;

function write(file: string, data: unknown, immutable = false) {
  const folder = path.dirname(file);
  mkdirSync(folder, { recursive: true });
  const target = immutable ? file : path.join(folder, randomUUID() + ".tmp");
  writeFileSync(target, JSON.stringify(data), { flag: "wx", flush: true });
  if (!immutable) renameSync(target, file);
}

function changeScope(raw: unknown): Scope {
  const input = object(raw);
  const from = date(input.from, "Начало периода"), through = date(input.through, "Конец периода");
  if (from > through) throw badInput("Конец периода должен быть не раньше начала.");
  const lists = Object.fromEntries(scopeFields.map(key => {
    const value = input[key];
    if (typeof value !== "string" || value.length > 2500) throw badInput("Проверьте границы оценки.");
    return [key, [...new Set(value.split(/\r?\n/).map(item => item.trim()).filter(Boolean))]];
  })) as Pick<Scope, typeof scopeFields[number]>;
  for (const [included, excluded] of [[lists.includedActions, lists.excludedActions], [lists.includedStages, lists.excludedStages], [lists.includedCases, lists.excludedCases]]) {
    if (included.some(item => excluded.includes(item))) throw badInput("Один элемент указан одновременно во включённых и исключённых границах.");
  }
  if (!lists.includedActions.length || !lists.includedStages.length || !lists.includedCases.length) {
    throw badInput("Укажите включённые действия, этапы и случаи.");
  }
  return { id: randomUUID(), target: field(input.target, "Целевое изменение", 1000), from, through,
    population: field(input.population, "Совокупность", 200), caseUnit: field(input.caseUnit, "Единица случая", 200), ...lists };
}

export function parseConfirmation(raw: unknown, roles: Record<string, string[]>, recordedAt: string): Confirmation {
  const form = object(raw);
  const domain = field(form.domain, "Область полномочий", 120);
  const role = field(form.role, "Роль", 100);
  if (form.accepted !== true || !Object.hasOwn(roles, domain) || !roles[domain].includes(role)) {
    throw badInput("Подтвердите применимость данных и укажите допустимые полномочия.");
  }
  return { actor: field(form.actor, "Подтверждающий", 300), issuer: field(form.issuer, "Кто предоставил полномочия", 300),
    authority: field(form.authority, "Основание полномочий", 1500), domain, role, recordedAt };
}

export async function hypothesisOperation(processId: string, command: Record<string, unknown>): Promise<HypothesisWorkspace | HypothesisAssessment> {
  const runtime = command.operation === "ReadHypotheses" || command.operation === "CreateHypothesis" ? null : await previewConfig();
  const opportunity = await readScreenedOpportunity(processId);
  const list = entries(processId);
  if (command.operation === "CreateHypothesis") {
    const title = field(command.title, "Название", 200);
    const description = field(command.description, "Описание", 2500);
    const summary = { id: randomUUID(), version: randomUUID(), title, description, scope: null, result: null };
    list.push({ summary, revision: randomUUID(), facts: [], history: [], valueId: null, stale: false });
    write(listFile(processId), list);
  }
  if (!runtime) return { opportunity, hypotheses: list.map(item => item.summary) };
  const id = checkedId(command.hypothesisId);
  const entry = list.find(item => item.summary.id === id);
  if (!entry) throw new ApplicationError("HYPOTHESIS_NOT_FOUND", "Гипотеза не найдена для этого процесса.", 404);
  if (command.version !== undefined && checkedId(command.version) !== entry.summary.version) {
    throw new ApplicationError("HYPOTHESIS_VERSION_NOT_FOUND", "Версия гипотезы не найдена.", 404);
  }
  const catalog = inputCatalog(runtime);
  const folder = path.join(directory(processId), id);
  const current = entry.summary;
  const response = (saved: Saved, historical: boolean): HypothesisAssessment => {
    const base = historical && saved.valueId ? readOpportunity(processId, saved.valueId) : historical ? { ...opportunity, value: null } : opportunity;
    const historicalScreening = !historical ? base.screening : Object.hasOwn(saved, "screening")
      ? saved.screening ?? null : saved.valueId ? base.screening : null;
    const historicalHistory = !historical ? base.screeningHistory : saved.screeningHistory ?? (historicalScreening ? [historicalScreening] : []);
    return { opportunity: { ...base, screening: historicalScreening, screeningHistory: historicalHistory },
      hypothesis: saved.summary, facts: saved.facts, revision: entry.revision, inputs: catalog, history: entry.history, historical, stale: !historical && entry.stale };
  };

  if (command.operation === "ReadHypothesis") {
    const scopeId = command.scope === undefined ? undefined : checkedId(command.scope);
    const snapshot = command.snapshot === undefined ? undefined : checkedId(command.snapshot);
    const savedId = snapshot ?? (scopeId && scopeId !== current.scope?.id ? [...entry.history].reverse().find(item => item.scopeId === scopeId)?.id : undefined);
    if (!savedId && (!scopeId || scopeId === current.scope?.id)) return response(entry, false);
    const summary = entry.history.find(item => item.id === savedId && (!scopeId || item.scopeId === scopeId));
    const saved = summary && read<Saved>(path.join(folder, summary.id + ".json"));
    if (!saved) throw new ApplicationError("SNAPSHOT_NOT_FOUND", "Снимок или границы оценки не найдены.", 404);
    return response(saved, true);
  }
  if (command.expectedRevision !== entry.revision) {
    throw new ApplicationError("STALE_CONTEXT", "Оценка изменилась. Обновите страницу перед повторным вводом.", 409);
  }
  if (command.operation === "DefineScope") {
    if (current.scope && !current.result) throw badInput("Сначала сохраните расчёт для текущих границ, чтобы его можно было открыть в истории.");
    current.scope = changeScope(command.scope);
    current.result = null;
    entry.facts = [];
    entry.stale = false;
  } else {
    if (!current.scope) throw badInput("Сначала задайте границы оценки.");
    const process = { processId, unitId: opportunity.unitId };
    if (command.operation === "AddFeasibilityFact") {
      const input = object(command.fact);
      const descriptor = catalog.find(item => item.descriptor === input.descriptor);
      if (!descriptor) throw badInput("Выберите вход критерия.");
      const value = input.value;
      if (descriptor.options ? typeof value !== "string" || !descriptor.options.includes(value)
        : descriptor.structured ? value === null || typeof value !== "object" || Array.isArray(value) : typeof value !== "boolean") {
        throw badInput("Тип значения не соответствует выбранному входу.");
      }
      entry.facts.push({ id: randomUUID(), descriptor: descriptor.descriptor, value,
        source: field(input.source, "Источник", 2500), confirmation: null });
      entry.stale = !!current.result;
    } else if (command.operation === "ConfirmFeasibilityFact") {
      const fact = entry.facts.find(item => item.id === checkedId(command.factId));
      const descriptor = catalog.find(item => item.descriptor === fact?.descriptor);
      if (!fact || !descriptor || fact.confirmation && !descriptor.structured) throw badInput("Выберите сохранённое неподтверждённое значение.");
      const declaration = parseConfirmation(command.declaration, descriptor.roles, new Date().toISOString());
      if (!fact.confirmation) fact.confirmation = declaration;
      else {
        const previous = fact.additionalConfirmations ?? [];
        if ([fact.confirmation, ...previous].some(item => item.domain === declaration.domain)) throw badInput("Эта область уже подтверждена.");
        fact.additionalConfirmations = [...previous, declaration];
      }
      entry.stale = !!current.result;
    } else if (command.operation === "CalculateFeasibility") {
      const calculation = calculateFeasibility(runtime, process, current, current.scope, entry.facts);
      if (!calculation) throw new Error("Missing FEASIBILITY snapshot");
      current.result = calculation.result;
      entry.valueId = opportunity.value?.id ?? null;
      entry.stale = false;
      const { id: snapshot, assessmentTime } = calculation.result;
      write(path.join(folder, snapshot + ".json"), { summary: current, facts: entry.facts, valueId: entry.valueId,
        screening: opportunity.screening, screeningHistory: opportunity.screeningHistory, archive: calculation.archive }, true);
      entry.history.push({ id: snapshot, assessmentTime, scopeId: current.scope.id });
    }
    if (command.operation !== "CalculateFeasibility") calculateFeasibility(runtime, process, current, current.scope, entry.facts, false);
  }
  entry.revision = randomUUID();
  write(listFile(processId), list);
  return response(entry, false);
}
