import type { ProcessWorkspaceRow, QuickPreview } from "./model";

export const fixtureRegistryId = "v2-fixture-registry";
export const fixtureProcesses: ProcessWorkspaceRow[] = [
  { processId: "v2-fixture-process", processName: "Согласование заявок", organizationLabel: "Операционный отдел",
    screening: { priority: "A", label: "Приоритет A", reason: "Повторяющиеся ручные этапы", v1: 4, v2: 5 },
    opportunitySignals: { count: 2, summary: "Ручной перенос и повторная проверка" }, hypothesisCount: 1,
    attention: { missing: 0, conflicts: 0, blockers: 0, risks: 0 }, workflow: { code: "REVIEW", label: "Готов к изучению" },
    nextAction: { id: "opportunity", label: "Изучить возможности", kind: "NAVIGATE", enabled: true, target: { route: "/processes/v2-fixture-process" } } },
  { processId: "v2-fixture-report", processName: "Подготовка отчётов", organizationLabel: "Аналитика",
    screening: { priority: "B", label: "Приоритет B", reason: "Регулярная сверка", v1: 3, v2: 3 },
    opportunitySignals: { count: 0 }, hypothesisCount: 0,
    attention: { missing: 0, conflicts: 0, blockers: 0, risks: 0 }, workflow: null, nextAction: null },
  { processId: "v2-fixture-archive", processName: "Архивирование документов", organizationLabel: "Делопроизводство",
    screening: { priority: "INSUFFICIENT_DATA", label: "Недостаточно данных", reason: "Нет частоты выполнения" },
    opportunitySignals: { count: 0 }, hypothesisCount: 0,
    attention: { missing: 1, conflicts: 0, blockers: 0, risks: 0 }, workflow: { code: "INCOMPLETE", label: "Нужны данные" }, nextAction: null },
  { processId: "v2-fixture-conflict", processName: "Сверка реестров", organizationLabel: "Контроль",
    screening: { priority: "B", label: "Приоритет B", reason: "Регулярное выполнение", v1: 3, v2: 2 },
    opportunitySignals: { count: 1, summary: "Дублирование сверки" }, hypothesisCount: 0,
    attention: { missing: 0, conflicts: 1, blockers: 0, risks: 0 }, workflow: { code: "CONFLICT", label: "Требуется сверка" },
    nextAction: { id: "conflict", label: "Уточнить источники", kind: "NAVIGATE", enabled: true,
      target: { route: "/interviews", query: { mode: "contexts", process: "v2-fixture-conflict" } } } },
  { processId: "v2-fixture-blocked", processName: "Проверка доступов", organizationLabel: "ИТ",
    screening: { priority: "A", label: "Приоритет A", reason: "Высокая повторяемость", v1: 4, v2: 4 },
    opportunitySignals: { count: 1, summary: "Повторяющиеся проверки" }, hypothesisCount: 1,
    attention: { missing: 0, conflicts: 0, blockers: 1, risks: 0 }, workflow: { code: "BLOCKED", label: "Ограничение доступа" },
    nextAction: { id: "blocked", label: "Продолжить оценку", kind: "NAVIGATE", enabled: false, disabledReason: "Доступ к источнику не подтверждён" } },
  { processId: "v2-fixture-interview", processName: "Обработка обращений", organizationLabel: "Поддержка",
    screening: { priority: "B", label: "Приоритет B", reason: "Нужно уточнить долю ручных операций", v1: 2, v2: 3 },
    opportunitySignals: { count: 1, summary: "Ручная маршрутизация" }, hypothesisCount: 0,
    attention: { missing: 1, conflicts: 0, blockers: 0, risks: 0 }, workflow: { code: "INTERVIEW", label: "Требуется интервью" },
    nextAction: { id: "interview", label: "Перейти к интервью", kind: "NAVIGATE", enabled: true,
      target: { route: "/interviews", query: { mode: "contexts", process: "v2-fixture-interview" } } } },
];


type PreviewDetail = Pick<QuickPreview, "valueContext" | "signals" | "hypotheses" | "attention">;
const emptyDetail: PreviewDetail = { valueContext: { baseline: null, value: null }, signals: [], hypotheses: [], attention: [] };
const hypothesis = (hypothesisId: string, title: string): PreviewDetail["hypotheses"][number] => ({
  hypothesisId, title, origin: { type: "MANUAL" }, lifecycle: { code: "DRAFT", label: "Черновик" },
  version: { id: hypothesisId + "-draft", version: "1" },
  assessment: { exists: false, assessmentRef: null, scope: null, calculation: { state: "NOT_REQUESTED", attemptRef: null, error: null }, result: null },
  attention: { risks: 0, conflicts: 0, blockers: 0 }, nextAction: null,
});
const attention = (processId: string, kind: string, label: string): PreviewDetail["attention"][number] => ({
  id: processId + "-" + kind, kind, label, status: { code: "OPEN", label: "Открыто" },
  context: { processId, primaryAnalysisUnitId: "fixture-au-" + processId, baselineRef: null, hypothesisId: null, hypothesisVersionRef: null,
    scopeRef: null, assessmentRef: null, criterionId: null },
  evidence: [], affectedCriterionIds: [], allowedActions: [],
});
const details: Record<string, PreviewDetail> = {
  "v2-fixture-process": { ...emptyDetail,
    valueContext: { baseline: { id: "baseline-current", version: "1", label: "Базовый сценарий", compatibilityContextId: "fixture-context" }, value: null },
    signals: [{ id: "duplicate-entry", label: "Ручной перенос и повторная проверка" }, { id: "repeat-review", label: "Повторная сверка перед согласованием" }],
    hypotheses: [hypothesis("v2-fixture-hypothesis", "Сократить ручные этапы")],
  },
  "v2-fixture-archive": { ...emptyDetail,
    attention: [attention("v2-fixture-archive", "missing", "Нет данных о частоте архивирования")],
  },
  "v2-fixture-conflict": { ...emptyDetail,
    signals: [{ id: "duplicate-check", label: "Дублирование сверки" }],
    attention: [attention("v2-fixture-conflict", "conflicts", "Источники дают разные объёмы операций")],
  },
  "v2-fixture-blocked": { ...emptyDetail,
    signals: [{ id: "repeated-checks", label: "Повторяющиеся проверки" }],
    hypotheses: [hypothesis("v2-fixture-blocked-hypothesis", "Упростить проверку доступов")],
    attention: [attention("v2-fixture-blocked", "blockers", "Доступ к источнику не подтверждён")],
  },
  "v2-fixture-interview": { ...emptyDetail,
    signals: [{ id: "manual-routing", label: "Ручная маршрутизация" }],
    attention: [attention("v2-fixture-interview", "missing", "Нужно уточнить долю ручных операций")],
  },
};
export const fixturePreviewDetail = (processId: string) => details[processId] ?? emptyDetail;
