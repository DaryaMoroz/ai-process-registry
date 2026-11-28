import type { AxisSnapshot, SafeError, VersionRef, WorkContext } from "../contracts";

export type Filters = Record<string, string | string[]>;
export type DisplayAction = {
  id: string; label: string; kind: "NAVIGATE" | "COMMAND" | "OPEN_PANEL";
  target?: { route: string; query?: Record<string, string> } | null;
  commandRef?: { operation: string; contextRef: string } | null;
  panelRef?: { panelId: string; contextRef: string } | null;
  enabled: boolean; disabledReason?: string | null;
};
export type ProcessWorkspaceRow = {
  processId: string; processName: string; organizationLabel: string;
  screening: { priority: "A" | "B" | "INSUFFICIENT_DATA"; label: string; reason: string; v1?: number; v2?: number } | null;
  opportunitySignals: { count: number; summary?: string };
  hypothesisCount: number;
  attention: { missing: number; conflicts: number; blockers: number; risks: number };
  workflow: { code: string; label: string } | null;
  nextAction: DisplayAction | null;
};
export type WorkingView = { id: string; label: string; revision: string | null; filters: Filters; sort: string };
export type ShortlistState = { included: boolean; revision: string; action: DisplayAction };
export type WorkspaceQuery = { registryVersionId: string | null; viewId: string; filters: Filters; sort: string; page: number };
export type WorkspaceView = {
  registry: { registryVersionId: string; label: string; status: string; selectable: boolean; source: string };
  availableViews: (WorkingView & { selected: boolean })[];
  appliedFilters: Filters;
  sort: string;
  rows: ProcessWorkspaceRow[];
  page: { index: number; size: number; total: number };
  requestContextRevision: string;
};
type AssessmentState = {
  exists: boolean; assessmentRef: VersionRef | null; scope: VersionRef | null;
  calculation: {
    state: "NOT_REQUESTED" | "PENDING" | "RUNNING" | "AVAILABLE" | "FAILED";
    attemptRef: VersionRef | null;
    error: (SafeError & { retryable: boolean; retryAction: DisplayAction | null }) | null;
  };
  result: AxisSnapshot | null;
};
export type HypothesisSummary = {
  hypothesisId: string; title: string; description?: string | null; version: VersionRef;
  origin: { type: "PATTERN" | "MANUAL"; label?: string | null; patternVersionId?: string | null; catalogReleaseId?: string | null };
  lifecycle: { code: string; label: string };
  assessment: AssessmentState;
  attention: { risks: number; conflicts: number; blockers: number; missing?: number | null };
  nextAction: DisplayAction | null;
};
export type AttentionItem = {
  id: string; kind: string; label: string; description?: string | null;
  status: { code: string; label: string }; context: WorkContext;
  affectedCriterionIds: string[]; evidence: (VersionRef & { state?: string | null })[];
  allowedActions: DisplayAction[];
};
export type QuickPreview = {
  registryVersionId: string; processId: string; requestContextRevision: string;
  screening: ProcessWorkspaceRow["screening"];
  valueContext: { baseline: (VersionRef & { compatibilityContextId: string }) | null; value: AxisSnapshot | null };
  signals: { id: string; label: string }[];
  hypotheses: HypothesisSummary[];
  attention: AttentionItem[];
  nextAction: DisplayAction | null;
};
export type Read<T> = { readState: "READY"; value: T } | { readState: "ERROR" | "STALE"; error: SafeError };
export type CommandOutcome = {
  status: "SUCCEEDED" | "REJECTED" | "STALE_CONTEXT" | "FAILED";
  entityRef: VersionRef | null;
  refreshTargets: { operation: "ReadProcessWorkspace" | "ReadShortlistState"; contextRef: string }[];
  error: SafeError | null;
  fieldErrors: { field: string; message: string }[];
};
export type SetShortlistInclusion = { commandId: string; registryVersionId: string; processId: string; expectedRevision: string; included: boolean };
export type SaveWorkingView = { commandId: string; registryVersionId: string; expectedRevision: string | null; name: string; filters: Filters; sort: string };
export type PreviewQuery = { registryVersionId: string; processId: string; requestContextRevision: string };
export function matchesPreview(preview: QuickPreview, request: PreviewQuery) {
  return preview.registryVersionId === request.registryVersionId && preview.processId === request.processId &&
    preview.requestContextRevision === request.requestContextRevision;
}
export const filterKeys = ["search", "priority", "attention"] as const;
export function workspaceQuery(params: URLSearchParams): WorkspaceQuery {
  const filters: Filters = {};
  for (const key of filterKeys) {
    const values = params.getAll(key);
    if (values.length) filters[key] = values.length === 1 ? values[0] : values;
  }
  return { registryVersionId: params.get("registryVersion"), viewId: params.get("view") ?? "all",
    filters, sort: params.get("sort") ?? "", page: Number(params.get("page") ?? "1") };
}
