import { allowsV2, type Capability } from "../contracts";
import { fixturePreviewDetail, fixtureProcesses, fixtureRegistryId } from "./fixtures";
import type { CommandOutcome, DisplayAction, PreviewQuery, QuickPreview, Read, SaveWorkingView, SetShortlistInclusion, ShortlistState, WorkingView, WorkspaceQuery, WorkspaceView } from "./model";

const baseViews: WorkingView[] = [
  { id: "all", label: "Все процессы", revision: null, filters: {}, sort: "" },
  { id: "shortlist", label: "Рабочий список", revision: null, filters: {}, sort: "" },
];
const fail = (code: string, message: string): Read<never> => ({ readState: code === "STALE_CONTEXT" ? "STALE" : "ERROR", error: { code, message } });
const ready = <T>(value: T): Read<T> => ({ readState: "READY", value });
const staleMessage = "Контекст изменился. Обновите данные и повторите действие.";
const includes = (filter: string | string[] | undefined, value: string) => !filter || filter.includes(value) && (typeof filter !== "string" || filter === value);
const outcome = (status: CommandOutcome["status"], code: string, message: string, fieldErrors: CommandOutcome["fieldErrors"] = []): CommandOutcome =>
  ({ status, entityRef: null, refreshTargets: [], error: { code, message }, fieldErrors });
const success = (id: string, version: string, targets: CommandOutcome["refreshTargets"]): CommandOutcome =>
  ({ status: "SUCCEEDED", entityRef: { id, version }, refreshTargets: targets, error: null, fieldErrors: [] });

type LocalState = {
  shortlist: [string, Pick<ShortlistState, "included" | "revision">][];
  saved: WorkingView[];
  generation: number;
};
type FixtureStore = { read: () => LocalState | null; write: (state: LocalState) => void };
export function createWorkspaceTransport(store?: FixtureStore) {
  const initial = store?.read();
  const shortlist = new Map(initial?.shortlist ?? fixtureProcesses.map((row, index) =>
    [row.processId, { included: index < 2, revision: "1" }]));
  const saved: WorkingView[] = initial?.saved ?? [];
  const commands = new Map<string, CommandOutcome>();
  let generation = initial?.generation ?? 1;
  const persist = (state: LocalState) => {
    try { store?.write(state); return true; }
    catch { return false; }
  };
  const failedSave = () => outcome("FAILED", "COMMAND_FAILED", "Не удалось сохранить демонстрационные изменения.");
  const workspaceRefresh = { operation: "ReadProcessWorkspace", contextRef: fixtureRegistryId } as const;
  const authorized = (capability: Capability, id: string | null) => allowsV2(capability) && id === fixtureRegistryId;
  const once = (operation: string, commandId: string, execute: () => CommandOutcome) => {
    const key = operation + ":" + commandId;
    const previous = commands.get(key);
    if (previous) return previous;
    const result = execute();
    commands.set(key, result);
    return result;
  };
  const withReturn = (action: DisplayAction | null, returnTo: string) => {
    if (!action?.target || action.target.route !== "/interviews") return action;
    return { ...action, target: { ...action.target, query: { ...action.target.query, returnTo } } };
  };

  return {
    async readWorkspace(capability: Capability, query: WorkspaceQuery, returnTo: string): Promise<Read<WorkspaceView | null>> {
      if (!allowsV2(capability)) return fail("DISABLED", "Раздел недоступен.");
      if (query.registryVersionId === null) return ready(null);
      if (!authorized(capability, query.registryVersionId)) return fail("STALE_CONTEXT", staleMessage);
      const views = [...baseViews, ...saved];
      const view = views.find(item => item.id === query.viewId);
      if (!view) return fail("STALE_CONTEXT", "Рабочий вид больше недоступен.");
      const filters = { ...view.filters, ...query.filters };
      const sort = query.sort || view.sort;
      const search = [filters.search ?? ""].flat().map(term => term.toLocaleLowerCase("ru"));
      let rows = fixtureProcesses.filter(row =>
        (view.id !== "shortlist" || shortlist.get(row.processId)?.included) &&
        search.every(term => (row.processName + " " + row.organizationLabel).toLocaleLowerCase("ru").includes(term)) &&
        includes(filters.priority, row.screening?.priority ?? "") &&
        (!filters.attention || Object.entries(row.attention).some(([key, count]) => count > 0 && includes(filters.attention, key))));
      if (sort === "name" || sort === "name-desc") rows = [...rows].sort((a, b) =>
        a.processName.localeCompare(b.processName, "ru") * (sort === "name" ? 1 : -1));
      const size = 5;
      const index = Math.max(1, Math.min(query.page, Math.ceil(rows.length / size)));
      return ready({
        registry: { registryVersionId: fixtureRegistryId, label: "Демонстрационный реестр", status: "Обработан с замечаниями", selectable: true, source: "fixture.xlsx" },
        availableViews: views.map(item => ({ ...item, selected: item.id === view.id })),
        appliedFilters: filters, sort, page: { index, size, total: rows.length },
        rows: rows.slice((index - 1) * size, index * size).map(row => ({ ...row, nextAction: withReturn(row.nextAction, returnTo) })),
        requestContextRevision: JSON.stringify([generation, query]),
      });
    },
    async readPreview(capability: Capability, query: PreviewQuery, returnTo: string): Promise<Read<QuickPreview>> {
      if (!authorized(capability, query.registryVersionId)) return fail("STALE_CONTEXT", staleMessage);
      if (!query.requestContextRevision.startsWith("[" + generation + ",")) return fail("STALE_CONTEXT", staleMessage);
      const row = fixtureProcesses.find(item => item.processId === query.processId);
      if (!row) return fail("NOT_FOUND", "Процесс недоступен для просмотра.");
      return ready({ ...query, ...fixturePreviewDetail(query.processId),
        screening: row.screening, nextAction: withReturn(row.nextAction, returnTo),
      });
    },
    async readShortlistState(capability: Capability, id: string, processId: string): Promise<Read<ShortlistState>> {
      const state = authorized(capability, id) ? shortlist.get(processId) : undefined;
      if (!state) return fail("NOT_FOUND", "Рабочий список недоступен.");
      return ready({ ...state, action: { id: "shortlist", kind: "COMMAND", enabled: true,
        label: state.included ? "Убрать из рабочего списка" : "Добавить в рабочий список",
        commandRef: { operation: "SetShortlistInclusion", contextRef: processId },
      } });
    },
    async setShortlistInclusion(capability: Capability, data: SetShortlistInclusion): Promise<CommandOutcome> {
      if (!authorized(capability, data.registryVersionId)) return outcome("REJECTED", "FORBIDDEN", "Операция недоступна.");
      return once("shortlist", data.commandId, () => {
        const current = shortlist.get(data.processId);
        if (!current || current.revision !== data.expectedRevision) return outcome("STALE_CONTEXT", "STALE_CONTEXT", staleMessage);
        const revision = String(generation + 1);
        const next = new Map(shortlist).set(data.processId, { included: data.included, revision });
        if (!persist({ shortlist: [...next], saved, generation: generation + 1 })) return failedSave();
        generation++;
        shortlist.set(data.processId, { included: data.included, revision });
        return success(data.processId, revision, [workspaceRefresh, { operation: "ReadShortlistState", contextRef: data.processId }]);
      });
    },
    async saveWorkingView(capability: Capability, data: SaveWorkingView): Promise<CommandOutcome> {
      if (!authorized(capability, data.registryVersionId)) return outcome("REJECTED", "FORBIDDEN", "Операция недоступна.");
      return once("view", data.commandId, () => {
        const name = data.name.trim();
        if (!name || name.length > 80) return outcome("REJECTED", "INVALID_NAME", "Проверьте название вида.",
          [{ field: "name", message: "Введите название длиной от 1 до 80 символов." }]);
        const index = saved.findIndex(item => item.label.toLocaleLowerCase("ru") === name.toLocaleLowerCase("ru"));
        const current = saved[index];
        if ((current?.revision ?? null) !== data.expectedRevision) return outcome("STALE_CONTEXT", "STALE_CONTEXT", staleMessage);
        const revision = String(generation + 1);
        const view = { id: current?.id ?? "saved-" + revision, label: name, revision, filters: structuredClone(data.filters), sort: data.sort };
        const next = current ? saved.map((item, position) => position === index ? view : item) : [...saved, view];
        if (!persist({ shortlist: [...shortlist], saved: next, generation: generation + 1 })) return failedSave();
        generation++;
        if (current) saved[index] = view;
        else saved.push(view);
        return success(view.id, revision, [workspaceRefresh]);
      });
    },
  };
}

export type WorkspaceTransport = ReturnType<typeof createWorkspaceTransport>;
const sessionKey = "registry-v2-workspace-fixtures-v0.3";
export const fixtureWorkspaceTransport = createWorkspaceTransport(typeof window === "undefined" ? undefined : {
  read() {
    try {
      const data = sessionStorage.getItem(sessionKey);
      return data ? JSON.parse(data) as LocalState : null;
    } catch { return null; }
  },
  write(state) { sessionStorage.setItem(sessionKey, JSON.stringify(state)); },
});
