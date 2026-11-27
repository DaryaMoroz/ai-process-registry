export const contractVersion = "ux-ui-v2.0.3";
export type Capability = { enabled: boolean; contractVersion: string; transport: "fixture" };
export type VersionRef = { id: string; version: string; label?: string | null };
export type EvidenceStage = "PRE_SCORE" | "INTERVIEW_SCORE" | "VERIFIED_SCORE" | null;
export type SafeError = { code: string; message: string; retryable?: boolean };
export type WorkContext = {
  processId: string; primaryAnalysisUnitId: string;
  baselineRef: VersionRef | null; hypothesisId: string | null;
  hypothesisVersionRef: VersionRef | null; scopeRef: VersionRef | null;
  assessmentRef: VersionRef | null; criterionId: string | null;
};
export type AxisContext =
  | { kind: "VALUE"; processId: string; primaryAnalysisUnitId: string; baselineRef: VersionRef }
  | { kind: "FEASIBILITY"; processId: string; primaryAnalysisUnitId: string; hypothesisId: string;
      hypothesisVersionRef: VersionRef; scopeRef: VersionRef; assessmentRef: VersionRef };
export type CriterionId = `V${1 | 2 | 3 | 4 | 5}` | `F${1 | 2 | 3 | 4 | 5}`;
export type AxisSnapshot = {
  axis: "PROCESS_VALUE" | "HYPOTHESIS_FEASIBILITY"; context: AxisContext;
  snapshot: VersionRef & { methodologyVersion: "2.0"; configVersion: string; evidenceStage: EvidenceStage; calculatedAt?: string | null };
  inputSnapshotRef: VersionRef;
  intraAxisCompatibility: { status: string; aggregationAllowed: boolean; reason: string | null };
  resultState: "UNAVAILABLE" | "PARTIAL" | "COMPLETE";
  maxScore: number; fullScore: number | null; knownSum: number | null; coverage: number | null; range: [number, number] | null;
  criteria: { criterionId: CriterionId; score: number | null; label: string; state: string; reason: string;
    missingInputs: { id: string; label: string }[]; evidence: VersionRef[]; attentionRefs: string[]; detailRef: string }[];
  freshness: { state: "CURRENT" | "STALE"; reason: string | null };
};
export function allowsV2(capability: Capability) {
  return capability.enabled === true && capability.transport === "fixture" && capability.contractVersion === contractVersion;
}
const isText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const isRef = (value: unknown): value is VersionRef => !!value && typeof value === "object" &&
  isText((value as VersionRef).id) && isText((value as VersionRef).version);
const sameRef = (a: unknown, b: VersionRef) => isRef(a) && a.id === b.id && a.version === b.version;
const finite = (value: unknown) => typeof value === "number" && Number.isFinite(value);
export function validSnapshot(raw: unknown, expected: AxisContext): boolean {
  if (!raw || typeof raw !== "object") return false;
  const s = raw as AxisSnapshot;
  const c = s.context;
  if (!c || c.kind !== expected.kind || c.processId !== expected.processId || c.primaryAnalysisUnitId !== expected.primaryAnalysisUnitId) return false;
  if (expected.kind === "VALUE") {
    if (c.kind !== "VALUE" || s.axis !== "PROCESS_VALUE" || !sameRef(c.baselineRef, expected.baselineRef)) return false;
  } else if (c.kind !== "FEASIBILITY" || s.axis !== "HYPOTHESIS_FEASIBILITY" || c.hypothesisId !== expected.hypothesisId ||
    !sameRef(c.hypothesisVersionRef, expected.hypothesisVersionRef) || !sameRef(c.scopeRef, expected.scopeRef) ||
    !sameRef(c.assessmentRef, expected.assessmentRef)) return false;

  if (!isRef(s.snapshot) || s.snapshot.methodologyVersion !== "2.0" || !isText(s.snapshot.configVersion) ||
    ![null, "PRE_SCORE", "INTERVIEW_SCORE", "VERIFIED_SCORE"].includes(s.snapshot.evidenceStage) || !isRef(s.inputSnapshotRef)) return false;
  const prefix = c.kind === "VALUE" ? "V" : "F";
  if (!Array.isArray(s.criteria) || s.criteria.length !== 5 || new Set(s.criteria.map(x => x?.criterionId)).size !== 5 ||
    !s.criteria.every(x => x && [1, 2, 3, 4, 5].some(n => x.criterionId === prefix + n) &&
      (x.score === null || (finite(x.score) && x.score >= 1 && x.score <= 5)) &&
      isText(x.label) && isText(x.state) && typeof x.reason === "string" && isText(x.detailRef) &&
      Array.isArray(x.missingInputs) && x.missingInputs.every(item => item && isText(item.id) && isText(item.label)) &&
      Array.isArray(x.evidence) && x.evidence.every(isRef) &&
      Array.isArray(x.attentionRefs) && x.attentionRefs.every(isText))) return false;
  if (!finite(s.maxScore) || ![s.fullScore, s.knownSum, s.coverage].every(x => x === null || finite(x)) ||
    (s.range !== null && (!Array.isArray(s.range) || s.range.length !== 2 || !s.range.every(finite))) ||
    !s.freshness || !["CURRENT", "STALE"].includes(s.freshness.state)) return false;

  const compatibility = s.intraAxisCompatibility;
  if (!compatibility || !isText(compatibility.status) || typeof compatibility.aggregationAllowed !== "boolean") return false;
  if (!compatibility.aggregationAllowed && (s.resultState !== "UNAVAILABLE" || s.range !== null)) return false;
  if (s.resultState === "COMPLETE") return finite(s.fullScore) && s.criteria.every(x => x.score !== null);
  return (s.resultState === "PARTIAL" || s.resultState === "UNAVAILABLE") && s.fullScore === null;
}
