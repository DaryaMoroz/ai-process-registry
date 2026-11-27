# Contracts and fixtures — revision 0.3, final corrections REV-04–08

**Status:** PROPOSED / REQUIRES BACKEND ALIGNMENT. Fixture contract design ready for targeted re-review; no production activation.

# UX/UI V2 FRONTEND CONTRACTS

**Level:** application operations and assembled read models. No REST paths or HTTP methods are defined.

## 1. Common contract rules

All IDs, versions, compatibility, scoring aggregates, next actions and classifications are backend-authoritative. Nullability is meaningful and must be preserved. A frontend contract validator can reject malformed payloads as a contract error; it must not repair a payload with synthetic nulls or local calculations.

```ts
type ScoreResultState = "UNAVAILABLE" | "PARTIAL" | "COMPLETE";
type EvidenceStage = "PRE_SCORE" | "INTERVIEW_SCORE" | "VERIFIED_SCORE" | null;
// `presentationKind` is supplied by backend. The examples in the normative UX
// spec are display categories, not newly approved domain enums.
type AttentionKind = string;
type ReadState = "READY" | "LOADING" | "ERROR" | "STALE";

type VersionRef = { id: string; version: string; label?: string | null };
type EvidenceRef = { id: string; version: string; label?: string | null; state?: string | null }; // exact immutable evidence version
type SafeError = { code: string; message: string; retryable?: boolean };
type DisplayAction = {
  id: string; label: string; kind: "NAVIGATE" | "COMMAND" | "OPEN_PANEL";
  target?: { route: string; query?: Record<string, string> } | null;
  commandRef?: { operation: string; contextRef: string } | null; // required for COMMAND
  panelRef?: { panelId: string; contextRef: string } | null; // required for OPEN_PANEL
  enabled: boolean; disabledReason?: string | null;
};
```

`DisplayAction` is a backend-recommended next action. The frontend may render/invoke it but does not derive it.

## 2. Page read models and operations

### 2.1 Registry

`UploadRegistry`, `SelectSheetForProcessing`, and `ReadRegistryProcessing` remain the frozen Slice 01 operations. `RegistryProcessingView` gains only an optional backend capability descriptor:

```ts
type RegistryProcessingViewV2Entry = {
  registryVersionId: string;
  state: "READING" | "VALID" | "WARNING" | "ERROR";
  canContinue: boolean;
  v2Capability?: { enabled: boolean; contractVersion: string; entryRoute?: string | null } | null;
};
```

This field does not cause a client-side methodology switch. It authorizes a backend-selected entry route.

### 2.2 Process Workspace

```ts
type ProcessWorkspaceView = {
  registry: { registryVersionId: string; label: string; status: string; selectable: boolean };
  availableViews: { id: string; label: string; selected: boolean }[];
  appliedFilters: Record<string, string | string[]>;
  rows: ProcessWorkspaceRow[];
  page: { index: number; size: number; total: number };
  readState: ReadState;
  error?: SafeError | null;
};
type ProcessWorkspaceRow = {
  processId: string; processName: string; organizationLabel?: string | null;
  screening: { priority: "A" | "B" | "INSUFFICIENT_DATA"; label: string; reason: string; v1?: number | null; v2?: number | null } | null;
  opportunitySignals: { count: number; summary?: string | null };
  hypothesisCount: number;
  attention: { missing: number; conflicts: number; blockers: number; risks?: number | null };
  workflow: { code: string; label: string } | null;
  nextAction: DisplayAction | null;
};

ReadProcessWorkspace({ registryVersionId, viewId?, filters?, page? }) → ProcessWorkspaceView
ReadProcessQuickPreview({ processId, registryVersionId }) → ProcessQuickPreviewView
```

### 2.3 Process Opportunity / VALUE

```ts
type ProcessOpportunityView = {
  process: { processId: string; name: string; primaryAnalysisUnitId: string; registryRef: EvidenceRef | null };
  screening: ProcessWorkspaceRow["screening"];
  opportunitySignals: { id: string; label: string; explanation?: string | null }[];
  activeBaseline: ProcessValueBaselineView | null;
  value: AxisSnapshotView | null;
  valueCalculation: CalculationView;
  attention: AttentionItem[]; // resolves criterion attentionRefs
  hypothesesPreview: HypothesisSummary[];
  dataQualityIssues: DataQualityIssueView[];
  readState: ReadState; error?: SafeError | null;
};
type ProcessValueBaselineView = VersionRef & {
  effectivePeriod?: string | null; baselineScope?: string | null; population?: string | null;
  caseUnit?: string | null; compatibilityContextId: string;
};
ReadProcessOpportunity({ processId, baselineId? }) → ProcessOpportunityView
```

### 2.4 Hypothesis Workspace

```ts
type HypothesisWorkspaceView = {
  process: ProcessOpportunityView["process"];
  valueContext: { baseline: ProcessValueBaselineView | null; value: AxisSnapshotView | null };
  hypotheses: HypothesisSummary[];
  allowedActions: DisplayAction[];
  readState: ReadState; error?: SafeError | null;
};
type HypothesisSummary = {
  hypothesisId: string; title: string; description?: string | null;
  version: VersionRef; origin: { type: "PATTERN" | "MANUAL"; label?: string | null; patternVersionId?: string | null; catalogReleaseId?: string | null };
  lifecycle: { code: string; label: string };
  assessment: AssessmentStateView;
  attention: { risks: number; conflicts: number; blockers: number; missing?: number | null };
  nextAction: DisplayAction | null;
};
ReadHypothesisWorkspace({ processId }) → HypothesisWorkspaceView
CreateHypothesis → CommandOutcome (full required payload in §6.3; refresh workspace after success)
```

### 2.5 Hypothesis Assessment / FEASIBILITY

```ts
type HypothesisAssessmentView = {
  process: ProcessOpportunityView["process"];
  hypothesis: { hypothesisId: string; title: string; version: VersionRef; lifecycle: { code: string; label: string } };
  assessmentScope: AssessmentScopeView | null;
  assessmentIdentity: { assessmentId: string; revision: string } | null;
  calculation: CalculationView;
  feasibility: AxisSnapshotView | null;
  attention: AttentionItem[];
  dataQualityIssues: DataQualityIssueView[];
  availableActions: DisplayAction[];
  snapshotHistory?: SnapshotSummary[];
  readState: ReadState; error?: SafeError | null;
};
type AssessmentScopeView = VersionRef & {
  status: { code: string; label: string };
  summary: string; included: string[]; excluded: string[];
  changeDescription?: string | null; expectedEffectsSummary?: string | null;
};
ReadHypothesisAssessment({ processId, hypothesisId, versionId?, scopeId? }) → HypothesisAssessmentView
CreateOrReviseAssessmentScope → CommandOutcome (full required payload and form descriptors in §6.3)
```

### 2.6 Interview and confirmation

```ts
type InterviewWorkspaceView = {
  mode: "CONTEXTS" | "EXPERTS" | "QUESTIONS";
  filters: Record<string, string | string[]>;
  items: InterviewWorkItem[];
  readState: ReadState; error?: SafeError | null;
};
type InterviewWorkItem = {
  questionId: string; text: string; status: { code: string; label: string };
  priority?: string | null; expert: { id: string; label: string } | null;
  context: WorkContext;
  revision: string;
  answer: AnswerView | null;
  proposalRefs: { proposalId: string; revision: string }[];
  missingDescriptor?: string | null; nextAction: DisplayAction | null;
};
type InterviewSessionView = {
  sessionId: string; expert: { id: string; label: string } | null;
  revision: string;
  questions: InterviewWorkItem[]; status: { code: string; label: string };
};
type ConfirmationView = {
  proposalId: string; proposalRevision: string;
  disposition: "PENDING_CONFIRMATION" | "CONFIRMED" | "REJECTED"; // PROPOSED backend-owned application field
  revisionOrigin: "ORIGINAL" | "CORRECTED"; // independent of disposition
  decisionRef: VersionRef | null; // required for CONFIRMED/REJECTED; null for pending revision
  confirmationPolicyRef: VersionRef;
  proposedFact: { label: string; exactValue: string | number | boolean | null; unit?: string | null };
  sourceReferences: EvidenceRef[];
  applicableContext: InterviewWorkItem["context"];
  allowedDecisions: { kind: "CONFIRM" | "CORRECT" | "REJECT"; enabled: boolean; reason?: string | null }[];
};
ReadInterviewWorkspace({ mode, filters? }) → InterviewWorkspaceView
ReadInterviewSession({ sessionId }) → InterviewSessionView
ReadConfirmation({ proposalId }) → ConfirmationView
Confirmation commands and their payloads are defined in §6.3 below.
```

### 2.7 Prioritization

```ts
type PrioritizationView = {
  registry: ProcessWorkspaceView["registry"];
  items: PrioritizationItem[];
  availableViews: ProcessWorkspaceView["availableViews"];
  readState: ReadState; error?: SafeError | null;
};
type PrioritizationItem = {
  decisionItemId: string;
  process: { processId: string; name: string };
  hypothesis: { hypothesisId: string; title: string; version: VersionRef };
  scope: VersionRef;
  value: AxisSnapshotView | null;
  feasibility: AxisSnapshotView | null;
  pairRevision: string;
  compatibility: { status: "COMPATIBLE" | "REVALIDATION_REQUIRED" | "INCOMPATIBLE" | "UNKNOWN"; reason: string };
  freshness: { state: "CURRENT" | "STALE"; reason: string | null };
  blockers: AttentionItem[];
  decision: HumanDecisionView | null;
  allowedDecisions: { code: string; label: string; enabled: boolean; reason: string | null }[];
  nextAction: DisplayAction | null;
};
ReadPrioritization({ registryVersionId, viewId?, filters? }) → PrioritizationView
```

### 2.8 Evidence

```ts
type EvidenceDetailsView = {
  evidenceId: string; sourceType: string; factStatus: string | null;
  requestedContext: WorkContext;
  axisSnapshotRef: VersionRef | null; // echoes exact requested snapshot, including historical context
  label?: string | null; excerptOrValue?: string | number | boolean | null;
  location?: { registryVersionId?: string | null; sheet?: string | null; coordinate?: string | null } | null;
  version: string;
  provenance: { derivation: DerivedProvenance | null; confirmationRef: VersionRef | null };
  applicableContexts: WorkContext[];
  qualification: { code: string; label: string; reason: string | null; policyRef: VersionRef | null };
};
ReadEvidenceDetails({ evidenceRef: VersionRef, context: WorkContext, axisSnapshotRef: VersionRef | null }) → EvidenceDetailsView
```

## 3. Score and attention view types

```ts
type AxisSnapshotView = {
  axis: "PROCESS_VALUE" | "HYPOTHESIS_FEASIBILITY";
  context: AxisContext;
  intraAxisCompatibility: { status: string; aggregationAllowed: boolean; reason: string | null };
  inputSnapshotRef: VersionRef;
  snapshot: { id: string; version: string; methodologyVersion: "2.0"; configVersion: string; evidenceStage: EvidenceStage; calculatedAt?: string | null };
  resultState: ScoreResultState;
  maxScore: number; fullScore: number | null; knownSum: number | null;
  coverage: number | null; range: [number, number] | null;
  criteria: CriterionView[]; // exactly five unique IDs of the declared axis, same snapshot/context
  freshness: { state: "CURRENT" | "STALE"; reason: string | null };
};
type CriterionView = {
  criterionId: "V1"|"V2"|"V3"|"V4"|"V5"|"F1"|"F2"|"F3"|"F4"|"F5";
  label: string; score: number | null; state: string; reason: string;
  missingInputs: { id: string; label: string }[];
  evidence: EvidenceRef[]; appliedRule?: { id: string; label?: string | null } | null;
  attentionRefs: string[];
  detailRef: string; // resolves through ReadCriterionDetails; no client domain join
};
type AttentionItem = {
  id: string; kind: AttentionKind; label: string; description?: string | null;
  status: { code: string; label: string };
  context: WorkContext;
  affectedCriterionIds: string[]; evidence: EvidenceRef[];
  allowedActions: DisplayAction[];
};
type DataQualityIssueView = { id: string; code: string; severity: string; message: string; evidence: EvidenceRef[] };
type SnapshotSummary = { id: string; version: string; state: ScoreResultState; createdAt?: string | null; selected: boolean };
```

For `PARTIAL`, a non-null backend `range` is primary only if backend `aggregationAllowed=true`; otherwise show the incompatibility/qualification reason and preserve criterion details. `knownSum` is labelled secondary. `COMPLETE` may render `fullScore / maxScore` as primary. `UNAVAILABLE` has no score display. The frontend does not derive state from the criteria array.

## 4. UX-BE requirements

| ID | Requirement | Consumer | Blocking | Acceptance condition |
|---|---|---|---|---|
| UX-BE-01 | Assemble v2 page read models with backend-selected context, current version/scope, aggregates and safe states | all pages | blocking for live integration | each page can render without client joins/calculation |
| UX-BE-02 | Return backend Screening priority/reason, signals, counts and next action | Process Workspace | blocking | UI has no scoring/next-action inference |
| UX-BE-03 | Return `ProcessValueBaseline` identity and V-axis snapshot separately from hypotheses | Opportunity/Prioritization | blocking | VALUE cannot be shown as hypothesis result |
| UX-BE-04 | Return hypothesis version, Assessment Scope identity/content and F-axis snapshot as one context | Hypothesis Assessment | blocking | no scope means no synthetic F-axis; scope/version shown |
| UX-BE-05 | Return typed criterion reason, evidence, missing, risk/conflict/blocker references | Opportunity/Assessment | blocking | UI distinguishes unknown, absence, conflict, risk and blocker without inference |
| UX-BE-06 | Return compatible/incompatible/outdated pair result and rationale | Prioritization | blocking | frontend does not pair/rank incompatible snapshots |
| UX-BE-07 | Support multi-context questions within one expert session | Interview | blocking for multi-context screen claim | each session question retains Process/Hypothesis/Scope context |
| UX-BE-08 | Return confirmation context and authorized decisions | Interview confirmation | blocking | frontend can show exact value/source/context and only permitted actions |
| UX-BE-09 | Versioned evidence/source details with applicability context | drawers | non-blocking for basic result, blocking for audit detail | evidence drawer shows source, status and scope applicability |
| UX-BE-10 | Provide feature/capability + contract version selection for v2 isolation | routing foundation | blocking before activation, non-blocking fixture mode | v1.1 cannot enter v2 read-model flow accidentally |

## 5. Non-decisions

This contract deliberately does not define REST endpoints, physical schema, scoring formulas, decision-matrix zones, automatic recommendations, lifecycle enum values beyond returned descriptors, or production rollout.


# UX/UI V2 FIXTURES SPEC

**Purpose:** backend-result fixtures for frontend implementation before runtime v2. Values are opaque backend outputs; tests do not calculate methodology results.

## 1. Fixture rules

- Each fixture includes contract version, registry/process/hypothesis/scope IDs and `methodologyVersion: "2.0"` where an axis exists.
- VALUE fixtures identify one ProcessValueBaseline. FEASIBILITY fixtures identify one hypothesis version and one Assessment Scope.
- A FEASIBILITY fixture without hypothesis/scope has `feasibility: null`, not five null criteria.
- Every result state, score, range, coverage, reason, blocker, compatibility and next action is supplied by backend.
- A malformed fixture validates client contract-error rendering only; frontend does not fill missing IDs/criteria.

## 2. Required fixtures

| ID | View | Scenario / assertions |
|---|---|---|
| R-01…R-05 | Registry | EMPTY; READING; VALID; WARNING with `canContinue=true`; ERROR. Reuse frozen Slice 01 fixtures. |
| PW-01 | Process Workspace | normal shortlist with Priority A/B rows, signals, counts, next actions |
| PW-02 | Process Workspace | `INSUFFICIENT_DATA` screening; no fake A/B score |
| PW-03 | Process Workspace | no Opportunity Signals |
| PW-04 | Process Workspace | no hypotheses |
| PW-05 | Process Workspace | conflict attention; backend action shown |
| PW-06 | Process Workspace | blocker attention; not derived from a score |
| PW-07 | Process Workspace | requires interview; deep-link return context |
| PO-01 | Opportunity | partial VALUE snapshot: range primary, labelled known sum/coverage |
| PO-02 | Opportunity | complete VALUE snapshot: full score primary |
| PO-03 | Opportunity | one criterion null with backend missing reason/evidence state |
| PO-04 | Opportunity | evidence requires confirmation; no local eligibility inference |
| HW-01 | Hypotheses | no hypotheses + allowed create action |
| HW-02 | Hypotheses | one manual hypothesis, assessment not started |
| HW-03 | Hypotheses | multiple hypotheses for one process, different assessment states |
| HW-04 | Hypotheses | Pattern Library-origin hypothesis |
| HW-05 | Hypotheses | historical/versioned hypothesis selected |
| HW-06 | Hypotheses | inactive/rejected hypothesis readable but not active |
| HW-07 | Hypotheses | blocked assessment summary with separate blocker count |
| HA-01 | Assessment | no Assessment Scope and `feasibility=null` |
| HA-02 | Assessment | partial/incomplete scope definition |
| HA-03 | Assessment | partial FEASIBILITY with F rows and backend range |
| HA-04 | Assessment | complete FEASIBILITY exact full score |
| HA-05 | Assessment | unknown input distinctly labelled, no absence claim |
| HA-06 | Assessment | confirmed absence distinctly labelled |
| HA-07 | Assessment | affecting conflict with criterion null |
| HA-08 | Assessment | risk requiring verification without automatic penalty |
| HA-09 | Assessment | confirmed feasibility blocker distinct from score |
| HA-10 | Assessment | stale/outdated assessment with backend rationale and action |
| IW-01 | Interview | no questions empty state |
| IW-02 | Interview | single-process session |
| IW-03 | Interview | one expert, questions across multiple Process/Hypothesis/Scope contexts |
| IW-04 | Interview | awaiting expert response |
| IW-05 | Interview | proposed fact awaiting confirmation with exact value/source/context |
| IW-06 | Interview | rejected proposal, history preserved |
| PD-01 | Prioritization | several hypotheses for one Process: same VALUE context, different FEASIBILITY |
| PD-02 | Prioritization | partial VALUE or FEASIBILITY; no `/50` ranking |
| PD-03 | Prioritization | compatible pair with backend rationale |
| PD-04 | Prioritization | incompatible/outdated pair; no ranking/decision inference |
| PD-05 | Prioritization | blocker attached to one hypothesis assessment |
| CT-01 | Contract error | duplicate/wrong criterion IDs or missing axis identity: contract error, no repair |
| CT-02 | Isolation | historical v1.1 item cannot resolve as v2 snapshot |

## 3. Required test assertions

1. Process Workspace shows Screening as triage, never as VALUE /25.
2. VALUE renders only from `PROCESS_VALUE` snapshot and matching baseline.
3. FEASIBILITY renders only from a hypothesis-version + scope context.
4. No scope/assessment renders a not-created state, not five null F rows.
5. Unknown, confirmed absence, DQ, conflict, risk, feasibility blocker and assessment blocker have distinct supplied labels.
6. Score `1` does not create a blocker UI state without backend blocker.
7. Partial axis displays backend range/coverage/known sum without frontend computation.
8. Multiple hypotheses may have the same VALUE context and distinct FEASIBILITY.
9. Prioritization row represents a hypothesis assessment and honours backend compatibility.
10. A session can show one expert with multiple context-bound questions.
11. Confirmation actions use backend authorization; LLM confidence is not an approval condition.
12. Browser back/deep link preserves version/scope and return context.
13. Keyboard disclosure/drawer/modal focus semantics work for core controls.
14. Frozen `/registry` Slice 01 states remain regression-covered.


## Открытые границы

Все типы, enums и операции являются предложением UX-контракта, а не утверждёнными backend DTO. Обязательные UX-BE-01–08 блокируют live integration соответствующих экранов; UX-BE-09 блокирует аудит источников, UX-BE-10 — включение v2. Fixture mode допускает параллельную реализацию после независимого review. Мультипроцессная групповая гипотеза P10/P11 и группа альтернатив — разные понятия; draft Pattern Library v0.3 ожидает review. Frozen v2 не определяет multi-process scoring.


## 6. Binding correction details (REV-01–06)

All operations/types below are UX proposals, **PROPOSED / REQUIRES BACKEND ALIGNMENT**. They specify no scoring rule or decision policy. Technical operation outcomes and calculation lifecycle are transport-independent application states, not methodology statuses.

### 6.1 Context, existence, calculation and completeness

```ts
type WorkContext = {
  processId: string; primaryAnalysisUnitId: string;
  baselineRef: VersionRef | null;
  hypothesisId: string | null; hypothesisVersionRef: VersionRef | null;
  scopeRef: VersionRef | null; assessmentRef: VersionRef | null;
  criterionId: string | null;
};
type AxisContext =
 | { kind: "VALUE"; processId: string; primaryAnalysisUnitId: string; baselineRef: VersionRef }
 | { kind: "FEASIBILITY"; processId: string; primaryAnalysisUnitId: string;
     hypothesisId: string; hypothesisVersionRef: VersionRef; scopeRef: VersionRef; assessmentRef: VersionRef };
type CalculationView = {
  state: "NOT_REQUESTED" | "PENDING" | "RUNNING" | "AVAILABLE" | "FAILED";
  attemptRef: VersionRef | null;
  error: { code: string; message: string; retryable: boolean; retryAction: DisplayAction | null } | null;
};
type AssessmentStateView = {
  exists: boolean; assessmentRef: VersionRef | null; scope: VersionRef | null;
  calculation: CalculationView; result: AxisSnapshotView | null;
};
```

Backend invariants: VALUE snapshot baseline id/version matches selected ProcessValueBaseline and Process/primary AnalysisUnit. FEASIBILITY snapshot matches exact hypothesis id/version, scope id/version and assessment. A decision pair references two fixed snapshot IDs/versions with the same Process/primary AnalysisUnit; backend alone checks cross-axis compatibility. A page never merges criterion results from histories. Invalid identity combinations yield contract error; frontend does not choose replacement snapshots.

| Existence / calculation | Snapshot | Error / UI |
|---|---|---|
| No assessment; NOT_REQUESTED | null; assessmentRef null | no F rows; define hypothesis/scope first |
| Assessment exists; NOT_REQUESTED | null | assessment created, no result yet; permitted action only |
| Assessment exists; PENDING/RUNNING | null for current attempt | no stage/full score invented; header/DQ remain |
| AVAILABLE | non-null matching current context | result completeness from backend; PARTIAL including five null is valid execution |
| FAILED | null for current attempt | safe error mandatory, retry action iff retryable; header/DQ remain |

First execution from NOT_REQUESTED uses **PROPOSED / REQUIRES BACKEND ALIGNMENT** `RequestCalculation({target: AxisContext, commandId}) → CommandOutcome`. It requires an existing baseline (VALUE) or assessment/hypothesis/scope (FEASIBILITY); it does not create a missing assessment. Backend checks permissions and exact context versions, creates the immutable input snapshot and schedules calculation idempotently for that input/config/context. SUCCEEDED means accepted scheduling: entityRef identifies the attempt, refreshTargets points to ReadCalculation; it does not mean AVAILABLE. Repeated commands reuse the same suitable running/completed attempt rather than duplicate it. STALE_CONTEXT/rejection/failure retains current UI and safe error; no local fallback. Backend allowed action opens/invokes this operation; no unconditional scoring button or automatic client business trigger is introduced. RetryCalculation applies only to an authorized failed attempt, never substitutes for first execution.

| Calculation state | attemptRef | error | Current snapshot |
|---|---|---|---|
| NOT_REQUESTED | null | null | null |
| PENDING | non-null accepted attempt | null | null |
| RUNNING | non-null same current attempt | null | null |
| AVAILABLE | non-null completed attempt | null | non-null matching result/context |
| FAILED | non-null failed attempt | required safe code/message; explicit retryable | null |

For FAILED, retryable=true requires an enabled RetryCalculation action referring to this failedAttemptRef; retryable=false requires retryAction=null. No assessment requires NOT_REQUESTED/attemptRef=null/error=null/result=null. A failed scheduling request before an attempt exists is a CommandOutcome error, not calculation FAILED. Page read errors do not mutate any calculation field. Contradictory combinations are contract errors, not repaired by frontend.

Historical results remain accessible through history separately; this minimal contract does not show them as the current pending/failed result. `ReadState.ERROR` means page read failure and is distinct from calculation FAILED. No automatic retry based on low coverage. `ReadCalculation({target: AxisContext})` returns current CalculationView and snapshot; `RetryCalculation({target, failedAttemptRef, commandId})` returns CommandOutcome. Backend validates context, eligibility, idempotence and retryability.

Completeness rules: COMPLETE requires backend fullScore and all five numeric criterion results; PARTIAL has fullScore=null. Numeric criterion domain is 1–5; null is a valid business result. With intra-axis incompatibility backend sets resultState=UNAVAILABLE, aggregationAllowed=false, fullScore=null and range=null; UI shows no ordinary missing-data range. Unknown compatibility also cannot be presumed aggregatable. Backend owns compatibility classification. Cross-axis incompatibility preserves independently valid axes/stages but shows no ordinary unqualified decision point. REVALIDATION_REQUIRED, INCOMPATIBLE and UNKNOWN retain separate labels/reasons; stale is a separate currentness descriptor.

### 6.2 Quick preview, Pattern Library and details

```ts
type ProcessQuickPreviewView = {
  registryVersionId: string; processId: string; requestContextRevision: string;
  screening: ProcessWorkspaceRow["screening"];
  valueContext: { baseline: ProcessValueBaselineView | null; value: AxisSnapshotView | null };
  signals: { id: string; label: string }[];
  hypotheses: HypothesisSummary[]; attention: AttentionItem[];
  nextAction: DisplayAction | null;
};
type PatternLibraryView = {
  catalogRelease: VersionRef; reviewStatus: string;
  items: { patternId: string; patternVersionRef: VersionRef; title: string;
    description: string; selectable: boolean; disabledReason: string | null }[];
};
type AnswerView = { answerRef: VersionRef; text: string; attachments: AttachmentView[] };
type AttachmentView = { attachmentRef: VersionRef; name: string; state: string; safeError: SafeError | null };
type HumanDecisionView = { decisionRef: VersionRef; decisionCode: string; rationale: string;
  actorLabel: string; recordedAt: string; valueSnapshotRef: VersionRef; feasibilitySnapshotRef: VersionRef };
```

`ReadPatternLibrary({processId, catalogReleaseId?, search?})` returns PatternLibraryView. `ReadHypothesisHistory({processId,hypothesisId})` returns available version refs with backend historical/current markers and authorized actions. `ReadAxisHistory({target})` returns SnapshotSummary[] and each item's exact AxisContext. `ReadDecisionDetails({decisionItemId,pairRevision})` returns PrioritizationItem. Pattern Library v0.3 remains DRAFT pending independent review; a selectable pattern is never proof of suitability or an assessment. Unsupported multi-process hypotheses may be listed contextually but cannot be assessed under this single-process contract. Multi-process expert sessions contain independent per-question WorkContexts, not a shared multi-process AxisContext.

### 6.3 Commands: payload and safe outcome

Every command includes a unique `commandId` for idempotence and the listed expected revision/version. Actor/permissions are resolved by backend, not accepted from a frontend-supplied role claim. Commands do not calculate, override or confirm scores/stages/blockers.

`CommandOutcome = { status: SUCCEEDED | REJECTED | STALE_CONTEXT | FAILED; entityRef: VersionRef|null; refreshTargets: backend-provided page/context refs[]; error: SafeError|null; fieldErrors: {field,message}[]; }`.
SUCCEEDED returns the changed entity ref and affected read models to refresh; rejected/failed/stale outcomes preserve drafts and do not claim a mutation. Retryability is explicit; stale context requires reload/revalidation, not silent overwrite. Backend atomically checks context revisions. Proposed exact payloads:

| Command | Required payload beyond commandId | Safe outcome / context condition |
|---|---|---|
| RequestCalculation | target:AxisContext, commandId | schedules first calculation; SUCCEEDED entityRef=attempt, refresh through ReadCalculation; idempotent per exact input/config/context |
| SetShortlistInclusion | registryVersionId, processId, expectedRevision, included:boolean | changed shortlist ref; does not alter screening score/priority |
| SaveWorkingView | registryVersionId, expectedRevision|null, name, filters, sort | saved-view ref; no scoring/priority rule |
| CreateHypothesis | processId, origin discriminant MANUAL(title,description) or PATTERN(catalogReleaseId,patternVersionRef,title,description) | new hypothesis version; no assessment implicitly fabricated |
| ReviseHypothesis | processId, hypothesisId, expectedHypothesisVersionRef, title, description | new version; historical version unchanged; backend revalidates assessment dependencies |
| CreateOrReviseAssessmentScope | processId, hypothesisId, expectedHypothesisVersionRef, baseScopeRef|null, included[], excluded[], changeDescription, expectedEffectsSummary|null | new scope/assessment refs as backend permits; no frontend assessment creation inference |
| CreateInterviewSession | expertId, questionRefs[] (id + revision + WorkContext) | session ref; backend authorizes every individual context |
| RecordInterviewAnswer | sessionRef, questionRef, expectedRevision, context:WorkContext, answerText, attachmentRefs[] | answer ref; proposals appear only after backend processing, no automatic confirmation |
| AttachInterviewSource | sessionRef, questionRef, expectedRevision, context, original file bytes + fileName | attachment ref/state or safe file rejection; no fabricated evidence eligibility |
| ConfirmFact | proposalId, expectedProposalRevision, context:WorkContext, policyRef, evidenceRefs[] | confirmation ref only if backend confirms authority, exact proposal/version and qualification |
| CorrectFact | same confirmation context + correctedValue, unit|null, correctionReason | backend validates corrected value/authority; updated proposal or confirmation ref with explicit status, never assumed confirmed |
| RejectFact | same confirmation context + rejectionReason | rejection ref; proposal history preserved |
| RecordHumanDecision | decisionItemId, expectedPairRevision, valueSnapshotRef, feasibilitySnapshotRef, decisionCode from allowedDecisions, rationale | decision ref with actor/time and exact pair; backend validates current permission/compatibility; no invented accepted/rejected policy |

Read models supply expected revisions, actions and form requirements before mutation. `ReadShortlistState({registryVersionId,processId})` returns inclusion and revision. `ReadCommandForm({operation,context})` returns field descriptors (name, label, value type, required, unit/options, current value), revision refs, constraints and permitted submit action; scope drafts and corrected values follow these descriptors. Validation is backend authoritative; frontend may validate only basic form shape. Confirmation decisions return fresh ConfirmationView through refreshTargets. For a pending proposal: disposition=PENDING_CONFIRMATION, decisionRef=null. Successful Confirm returns CONFIRMED and non-null decisionRef; Reject returns REJECTED and non-null decisionRef. Correct creates a new proposalRevision with revisionOrigin=CORRECTED. Its disposition is explicitly backend-provided: PENDING_CONFIRMATION with decisionRef=null unless backend policy/authority validates confirmation in that operation, in which case CONFIRMED with decisionRef is returned. Corrections never become confirmed merely by a successful command. A corrected revision is therefore distinguishable from an original proposal independently of its confirmation disposition. Stale/forbidden/failed commands do not change the displayed disposition; UI refreshes safely and preserves draft values. These are proposed application read-model fields, not new evidence stages or methodology decisions. Disabled actions include reasons. No required action is inferred from an enum or confidence score.

### 6.4 Explainability and attention resolution

Historical evidence access is **PROPOSED / REQUIRES BACKEND ALIGNMENT**: every EvidenceRef carries id+version. ReadEvidenceDetails requires that exact ref, full WorkContext and the referring axisSnapshotRef when opened from a score/criterion. For non-score inspection axisSnapshotRef=null, but context remains explicit. Backend checks the link between snapshot, evidence version and requested context; the returned evidenceId/version, requestedContext and axisSnapshotRef must match. Qualification is evaluated/presented for that fixed context, never silently replaced by current qualification. If archived content/qualification is unavailable or context conflicts, return a safe unavailable/context error; do not substitute the latest version. Versioned fact/source/derivation refs remain immutable; currentness/revocation may be shown separately without rewriting historical evidence. Frontend sends references from the row/detail model and never selects the latest evidence. This contract does not implement backend storage.

`ReadCriterionDetails({axisSnapshotRef,criterionId})` returns:
- exact axis snapshot/context, criterion id, score/null, backend reason;
- required root rule id; rule/version refs;
- required applied trace, as backend-prepared labelled steps: branch/gate, considered inputs, excluded evidence and reasons, applied components/minimum including ties when applicable, null/conflict reasons;
- `rootCauses[]`: id, label, primary owner criterion or null, ownerState/reason, linked consequence refs. Required non-empty when backend result uses a root cause; empty otherwise, never inferred by frontend;
- evidence version refs and typed `attention[]` (unique IDs); all row attentionRefs resolve in the page's attention collection or this assembled detail response.

Trace is required for any executed criterion including null. Not-created/pending UI has no invented trace. This endpoint returns presentation text/steps; frontend never executes thresholds or rules. Detail loading/error states retain the criterion result and offer only read retry.

`DerivedProvenance = { derivationRef:VersionRef; ruleRef:VersionRef; inputFacts:VersionRef[]; inputEvidence:VersionRef[]; trace:string; }`.
For Derived facts, derivation metadata and versioned inputs are mandatory; for non-derived facts derivation=null. Registry evidence has original registry version and coordinate; non-registry evidence has source version/confirmation or qualification references where applicable. sourceType and factStatus stay separate. Scope-specific validity is displayed as supplied, never inferred from source type alone.

### 6.5 Backend alignment additions

UX-BE-01–10 remain PROPOSED / REQUIRES BACKEND ALIGNMENT, not implemented capabilities. Extend their acceptance conditions:
- UX-BE-02: QuickPreview + shortlist inclusion/working-view operations (§6.2–6.3).
- UX-BE-03/04: versioned axis context and separate lifecycle (§6.1), hypothesis/scope creation and revision with safe outcomes.
- UX-BE-05/09: complete criterion detail, typed attention resolution and Derived provenance (§6.4).
- UX-BE-06: canonical compatibility, separate axis stages, pair-bound Human Decision read/write.
- UX-BE-07/08: session/answer/attachment/proposal read/write, context/version checks and authorized confirmation.
These requirements block live integration only for their consumer features; fixture construction is possible using the proposed schemas after package approval. No approval of Pattern Library DRAFT is implied.

## 7. Additional fixture specification and action traceability (REV-07)

All cases below are backend outputs or ordered response sequences. No score/range formula is evaluated by tests. Each fixture uses IDs/versions matching §6.1; per-axis five unique criterion IDs. For every S01–S07 page and detail drawer, include LOADING, safe READ_ERROR/retry, empty collection, disabled action with reason and STALE response sequences where applicable; labels never manufacture business state.

| Fixture | Contract / required input-output sequence | Expected UI | Screen / component / task |
|---|---|---|---|
| FX-L00 | Existing baseline/assessment NOT_REQUESTED (attemptRef=null,error=null,result=null) → RequestCalculation SUCCEEDED with attempt ref → PENDING/RUNNING → AVAILABLE; duplicate command; scheduling rejection before attempt | permitted first action; polling follows accepted attempt; no duplicate, no invented FAILED before attempt | S03/S05 / Axis container / CX-V2-03/06 |
| FX-L01 | No assessment + NOT_REQUESTED + null F snapshot | no fake F rows | S05 / AssessmentScopeSummary / CX-V2-05 |
| FX-L02 | Existing assessment: PENDING → RUNNING → AVAILABLE PARTIAL; same attempt/context | placeholders then backend partial result; nulls are success | S03/S05 / Axis summary / CX-V2-03/06 |
| FX-L03 | FAILED error retryable=true, retry action; command accepted; new attempt PENDING | card/DQ retained, authorized retry | S05 / ErrorState / CX-V2-06 |
| FX-L04 | FAILED retryable=false, no retry action | safe error, no retry | S05 / ErrorState / CX-V2-06 |
| FX-L05 | Page READ_ERROR vs calculation FAILED vs detail error | independent error scopes | S03/S05 / ErrorState, EvidenceDrawer / CX-V2-03/06 |
| FX-I01 | ReadInterviewWorkspace S06 request fails with safe READ_ERROR/retry; retry returns InterviewWorkspaceView.READY; existing answer draft retained | workspace read error is distinct from question disposition/calculation FAILED; no session/answer mutation | S06 / InterviewQueue, ErrorState / CX-V2-07 |
| FX-L06 | Request A → B → A; old responses differ by request epoch/version/run | latest context retained, old preview/sheet/result cannot replace it | S01/S02/S05 / page containers / CX-V2-01/02/05 |
| FX-C01 | Different per-axis evidence stages, canonical pair statuses all four | two badges; REVALIDATION_REQUIRED distinct from stale and INCOMPATIBLE | S07 / CompatibilityBadge / CX-V2-09 |
| FX-C02 | Intra-axis incompatible; aggregationAllowed=false, fullScore=null, range=null; component evidence remains | reason, no aggregate range/ordinary matrix point | S03/S05/S07 / axis summary / CX-V2-03/06/09 |
| FX-C03 | Different baseline/hypothesis/scope version than snapshot context | contract error without client replacement | S03/S05/S07 / context guard / CX-V2-01/05/09 |
| FX-A01 | QuickPreview for selected row + exact response context, next action | preview without domain joins | S02 / QuickPreviewPanel / CX-V2-02 |
| FX-A02 | SetShortlistInclusion succeeds + refresh; stale revision rejected | membership changes, priority unchanged; no optimistic business inference | S02 / ProcessQueueTable / CX-V2-02 |
| FX-A03 | PatternLibraryView includes release/version/selectability; MANUAL and PATTERN create succeed/reject | contextual form errors; versioned origin | S04 / PatternPickerPanel, CreateHypothesisModal / CX-V2-04 |
| FX-A04 | ReviseHypothesis or scope: new context refs, old snapshot historical | backend-selected current context; history preserved | S04/S05 / VersionHistoryDrawer, ScopeDefinitionPanel / CX-V2-04/05 |
| FX-A05 | CreateInterviewSession across two independent WorkContexts, RecordAnswer + Attach success/failure | every question retains own context; no combined hypothesis assessment | S06 / InterviewSessionPanel / CX-V2-07 |
| FX-A06 | PENDING_CONFIRMATION → Confirm succeeds → CONFIRMED + decisionRef; stale proposalRevision rejected without mutation | disposition only from refreshed ConfirmationView; no change on rejection | S06 / ConfirmationSidePanel / CX-V2-08 |
| FX-A07 | Correct → new proposalRevision + CORRECTED/PENDING_CONFIRMATION/decisionRef=null; separate backend-authorized CORRECTED/CONFIRMED case; Reject → REJECTED + decisionRef; forbidden actor unchanged | corrected value and explicit disposition, never success-to-confirmed inference; history preserved | S06 / ConfirmationSidePanel / CX-V2-08 |
| FX-A08 | RecordHumanDecision allowed code + exact pair succeeds; stale/incompatible pair rejected | actor/time/rationale persisted only after success | S07 / DecisionDetailPanel / CX-V2-09 |
| FX-E01 | Executed criterion: reason/trace/root cause owner + resolved attention refs; detail error | evidence disclosure, no local root cause/rule inference | S03/S05 / CriterionRow / CX-V2-03/06 |
| FX-E02 | Historical evidence v1 + fixed WorkContext/snapshot while current evidence is v2; response echoes v1/context; mismatch or unavailable qualification yields safe error; Derived version refs/Registry coordinate | exact historical evidence, no latest substitution; contextual provenance | S03/S05/S06 / EvidenceDrawer / CX-V2-03/06/08 |
| FX-U01 | Modal vs non-modal drawer, Escape, focus return, backend navigation after refresh | trap only modal; no forced focus movement on polling | all / Drawer / CX-V2-10 |

Wireframe functional link → screen → component → operation/view → fixture → task is explicit in the table above; the original screen-level trace table remains a summary. Saved view/filter changes additionally use SaveWorkingView with success/error/stale responses in FX-A02; history read/version selection is covered by FX-A04. Source inspection and confirmation entry from S05 reuse FX-E01/E02 and FX-A06/A07. Human decision does not add a matrix threshold or automatic policy.

REV-04–08 final fixture bindings: FX-L00 includes all attemptRef/error combinations in §6.1, with invalid combinations returning contract-error UI. FX-I01 is a standalone S06 fixture; FX-L05 remains scoped to S03/S05. FX-A06/A07 assert ConfirmationView.disposition, revisionOrigin and decisionRef. FX-E02 requires an exact evidence version/context/snapshot request. All new capabilities remain proposed.
