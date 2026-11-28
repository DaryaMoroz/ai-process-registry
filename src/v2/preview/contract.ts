import type { ProcessCardView, RegistryProcessingView } from "@/shared/contracts";

export const fields = {
  V3: "Доля ручной работы",
  V4: "Доля стандартных сценариев",
  V5: "Доля проблемных случаев",
} as const;
export type ManualField = keyof typeof fields;
export type Declaration = { owner: string; authority: string };
export type Baseline = { from: string; through: string; population: string; caseUnit: string; declaration: Declaration };
export type ManualInput = { field: ManualField; percent: string; source: string; declaration: Declaration | null };
export type ManualFact = ManualInput & { id: string; recordedAt: string };
export type Screening = { priority: string; v1: number | null; v2: number | null; warnings: readonly string[] };
export type Criterion = {
  id: string; score: number | null; rule: string; reasons: readonly string[]; missing: readonly string[];
  conflict: boolean; confirmedAbsence?: boolean; cells: string[]; evidence: string[];
};
export type Opportunity = {
  contract: "registry.preview.v2";
  process: Pick<ProcessCardView, "processId" | "processName" | "sourceRegistry" | "sourceFacts" | "dataQualityIssues">;
  unitId: string;
  owner: string | null;
  baseline: Baseline | null;
  manual: ManualFact[];
  screening: Screening | null;
  value: {
    id: string; baselineId: string; assessmentTime: string; stage: string | null; compatibility: string;
    configHash: string; engineVersion: string; resultHash: string; criteria: Criterion[];
    aggregate: { knownCount: number; knownSum: number; coverage: number; range: [number, number]; fullScore: number | null } | null;
  } | null;
  history: { id: string; assessmentTime: string }[];
};
export type Workspace = Pick<RegistryProcessingView, "registryVersionId" | "fileName" | "selectedSheet" | "state"> & {
  rows: (RegistryProcessingView["selectableProcesses"][number] & { screening: Screening | null })[];
};

export const feasibilityNames = {
  F1: "Данные", F2: "Интеграции", F3: "Техническая готовность", F4: "Обязательные ограничения", F5: "Измеримость эффекта",
};
export type Scope = {
  id: string; target: string; from: string; through: string; population: string; caseUnit: string;
  includedActions: string[]; excludedActions: string[]; includedStages: string[]; excludedStages: string[];
  includedCases: string[]; excludedCases: string[]; systems: string[]; organizations: string[];
};
export type FeasibilityInput = { descriptor: string; label: string; options?: string[]; structured?: boolean; roles: Record<string, string[]> };
export type FeasibilityFact = { id: string; descriptor: string; value: unknown; source: string; confirmation: Confirmation | null; additionalConfirmations?: Confirmation[] };
export type Confirmation = { actor: string; issuer: string; authority: string; domain: string; role: string; recordedAt: string };
export type FeasibilityResult = Omit<NonNullable<Opportunity["value"]>, "baselineId"> & {
  blockers: { type: string; status: string; owner: string }[];
  risks: { type: string; potential_constraint: string; grounds: string }[];
};
export type HypothesisSummary = { id: string; version: string; title: string; description: string; scope: Scope | null; result: FeasibilityResult | null };
export type HypothesisWorkspace = { opportunity: Opportunity; hypotheses: HypothesisSummary[] };
export type GeneratedHypothesis = {
  title: string; problem: string; improvement: string; rationale: string; potentialEffect: string; missingData: string[];
  knowledge: { patternId: string; catalog: string };
  evidence: { label: string; value: string; sourceReferenceIds: string[] };
};
export type HypothesisGeneration = {
  status: "GENERATED" | "NO_MATCH" | "NO_APPROVED_PATTERNS";
  hypotheses: GeneratedHypothesis[];
};
export type HypothesisAssessment = { opportunity: Opportunity; hypothesis: HypothesisSummary; revision: string;
  facts: FeasibilityFact[]; inputs: FeasibilityInput[]; historical: boolean; stale: boolean;
  history: { id: string; scopeId: string; assessmentTime: string }[] };

export const previewEnabled = () => process.env.REGISTRY_V2_PREVIEW === "1" && process.env.NODE_ENV === "development";
