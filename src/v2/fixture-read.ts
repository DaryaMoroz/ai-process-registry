import { allowsV2, contractVersion, validSnapshot, type AxisContext, type AxisSnapshot, type Capability, type CriterionId, type SafeError } from "./contracts";
import { fixtureProcesses } from "./workspace/fixtures";
import type { Route } from "./routes";

export const localCapability = (flag: string | undefined): Capability =>
  ({ enabled: flag === "1", contractVersion, transport: "fixture" });

const processId = "v2-fixture-process";
const hypothesisId = "v2-fixture-hypothesis";
export const registryVersion = "v2-fixture-registry";
export const processPath = "/processes/" + processId;
const valueContext = {
  kind: "VALUE", processId, primaryAnalysisUnitId: "v2-fixture-au",
  baselineRef: { id: "baseline-current", version: "1", label: "Базовый сценарий" },
} satisfies AxisContext;
const feasibilityContext = {
  kind: "FEASIBILITY", processId, primaryAnalysisUnitId: "v2-fixture-au", hypothesisId,
  hypothesisVersionRef: { id: "hypothesis-current", version: "2" },
  scopeRef: { id: "scope-current", version: "1" },
  assessmentRef: { id: "assessment-current", version: "1" },
} satisfies AxisContext;
function axisFixture(context: AxisContext, ids: CriterionId[]): AxisSnapshot {
  return {
    context, axis: context.kind === "VALUE" ? "PROCESS_VALUE" : "HYPOTHESIS_FEASIBILITY",
    snapshot: { id: "snapshot-" + context.kind, version: "1", methodologyVersion: "2.0", configVersion: "fixture-config", evidenceStage: "PRE_SCORE" },
    inputSnapshotRef: { id: "input-" + context.kind, version: "1" },
    intraAxisCompatibility: { status: "COMPATIBLE", aggregationAllowed: true, reason: null },
    resultState: "PARTIAL", maxScore: 25, fullScore: null, knownSum: null, coverage: null, range: null,
    criteria: ids.map(criterionId => ({ criterionId, label: criterionId, score: null, state: "UNKNOWN",
      reason: "Нет данных", missingInputs: [], evidence: [], attentionRefs: [], detailRef: "detail-" + criterionId })),
    freshness: { state: "CURRENT", reason: null },
  };
}
export type PageResult =
  | { readState: "READY"; registryVersionId: string; context: AxisContext | null; snapshot: AxisSnapshot | null }
  | { readState: "ERROR"; error: SafeError };
const problem = (code: string, message: string): PageResult => ({ readState: "ERROR", error: { code, message } });
const missing = () => problem("NOT_FOUND", "Контекст не найден в демонстрационных данных.");

type SnapshotSource = (context: AxisContext) => unknown;
const snapshotFixture: SnapshotSource = context => context.kind === "VALUE"
  ? axisFixture(valueContext, ["V1", "V2", "V3", "V4", "V5"])
  : axisFixture(feasibilityContext, ["F1", "F2", "F3", "F4", "F5"]);

export async function readFixture(capability: Capability, route: Route, source = snapshotFixture): Promise<PageResult> {
  if (!allowsV2(capability)) return problem("CAPABILITY_DISABLED", "Раздел недоступен.");
  const { query } = route;
  if ([route.processId, query.get("process")].some(id => id && !fixtureProcesses.some(row => row.processId === id)) ||
    [route.hypothesisId, query.get("hypothesis")].some(id => id && id !== hypothesisId) ||
    (query.has("registryVersion") && query.get("registryVersion") !== registryVersion)) return missing();

  if ((route.section === "assessment" || route.section === "hypotheses") && route.processId !== processId) return missing();
  const context = route.section === "assessment" ? feasibilityContext :
    route.section === "opportunity" && route.processId === processId ? valueContext : null;
  if ((query.has("baseline") && query.get("baseline") !== valueContext.baselineRef.id) ||
    (query.has("version") && query.get("version") !== feasibilityContext.hypothesisVersionRef.id) ||
    (query.has("scope") && query.get("scope") !== feasibilityContext.scopeRef.id)) return missing();
  try {
    const snapshot = context ? await source(context) : null;
    if (context && !validSnapshot(snapshot, context)) return problem("CONTRACT_ERROR", "Получены данные с несовместимым контекстом или версией.");
    return { readState: "READY", registryVersionId: registryVersion, context, snapshot: snapshot as AxisSnapshot | null };
  } catch {
    return problem("READ_ERROR", "Не удалось прочитать демонстрационные данные.");
  }
}

// Each request gets its own epoch, including when navigation returns to the same context.
export function latestRead<T>() {
  let epoch = 0;
  return {
    invalidate: () => { epoch++; },
    async run(read: () => Promise<T>, publish: (result: T) => void) {
      const ticket = ++epoch;
      const result = await read();
      if (ticket === epoch) publish(result);
    },
  };
}
