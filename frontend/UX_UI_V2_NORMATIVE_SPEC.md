# UX/UI V2 NORMATIVE SPEC

**Project:** «Навигатор эффективности»  
**Version:** 0.3  
**Status:** DRAFT — TARGETED CORRECTIONS; READY FOR TARGETED RE-REVIEW  
**Scope:** Future Methodology 2.0 UX/UI; no runtime activation

## 1. Authority and boundary

This document governs frontend presentation and user interaction for Methodology 2.0. It is subordinate to `SCORING_ENGINE_SPEC_V2_DRAFT.md` v0.4 FROZEN, `SCORING_CONFIG_V2_DESIGN.md`, and `scoring_config_v2.0.yaml` FROZEN. The seven approved wireframes are UX authority. `FRONTEND_SPEC_SLICE_01(1).md`, `UI_SPEC(1).md`, and current frozen Slice 01/02 implementation provide reusable patterns only.

The frontend renders backend read models and invokes backend operations. It does not calculate screening priority, VALUE, FEASIBILITY, coverage, ranges, applicability, evidence eligibility, blockers, compatibility, active snapshots, next business action, or conflict resolution. It never relabels a v1.1 result as v2.

## 2. Product model shown to the user

- **VALUE** means *Process Opportunity Value*: V1–V5 for one `ProcessValueBaseline` of a Process and its primary `AnalysisUnit`.
- **FEASIBILITY** means *Hypothesis Feasibility*: F1–F5 for one immutable `ImprovementHypothesisVersion` in one `AssessmentScope`.
- A Process may have several hypotheses. The hypotheses may share a compatible VALUE baseline and have different FEASIBILITY results.
- Before both a hypothesis and an Assessment Scope exist, FEASIBILITY assessment **does not exist**. The UI must not show five synthetic null criteria.
- Screening V1/V2 is a backend-owned triage result. It is not a shortened VALUE /25.
- Opportunity Signals are explanation/context, not a formal score.
- A blocker is a backend-owned independent result. Score `1` does not imply a blocker; a confirmed blocker does not rewrite a numeric score.
- Workflow status, evidence stage, hypothesis lifecycle, and calculation lifecycle are separate backend dimensions.

## 3. Shared information hierarchy

| Level | Content | Rule |
|---|---|---|
| Primary | Current result/state, attention required, next backend-recommended action | visible without expansion |
| Secondary | Criterion explanation, scope summary, coverage, missing data, signals | visible in section or row disclosure |
| Contextual | Process, registry, hypothesis, version and interview context | compact header/breadcrumb metadata |
| Audit / technical | source coordinates, provenance, rule/config IDs, snapshot IDs, traces | on demand in drawer, panel or history |

Neutral `—` means absent/unknown value. It never means zero, N/A, absence of a requirement, or a low score. Status always uses text as well as colour.

## 4. Screen specifications

### S-01 — Registry / Upload

| Item | Specification |
|---|---|
| Route | `/registry` |
| User question | «Как безопасно загрузить и подготовить версию реестра к анализу?» |
| Primary user | Analyst / registry owner |
| Entry | Global navigation; replace registry; history/version selector |
| Exit | `/processes` after a backend-ready registry version |
| Primary | File state, selected sheet, validation/processing state, continue action |
| Secondary | File metadata, mapping/profile, issues, version history |
| Contextual | Read-only source statement |
| Audit | checksum, registry version, mapping version |

Blocks: UploadDropzone; RegistryFileSummary; SheetSelection; ValidationSummary; RegistryIssues; RegistryProcessingProgress; RegistryVersionContext.

States: EMPTY; metadata reading; sheet processing; VALID; WARNING; ERROR; superseded registry context. `canContinue` and selectable processes remain backend-owned. This screen preserves the frozen Slice 01 flow and does not display scoring or FEASIBILITY.

Navigation: selected successful processing opens Process Workspace; details and historical versions use side panel/drawer, not a new primary route.

### S-02 — Process Workspace / Screening

| Item | Specification |
|---|---|
| Route | `/processes?registryVersion={id}&view={savedView}&filters=…` |
| User question | «Какие процессы требуют дальнейшей работы и какое действие сейчас полезнее?» |
| Primary user | Analyst managing a working queue |
| Entry | Registry success; global navigation; deep link with filters |
| Exit | Process Opportunity, Interview Workspace, Quick Preview |
| Primary | Searchable process queue, backend Screening V1/V2 triage, attention indicators, next action |
| Secondary | Opportunity Signals, hypothesis count, quick preview, saved/quick views |
| Contextual | Registry/version selector and processing status |
| Audit | source/version metadata in preview |

The table is an operational queue, not a score leaderboard. It shows backend-provided `screeningPriority` as `A`, `B`, or `INSUFFICIENT_DATA`, separately labelled “Screening (V1/V2)”. Manual inclusion is a user command recorded by backend; it does not rewrite a screening score. Opportunity Signals use count and concise text, without numeric scoring language.

Blocks: RegistryContextBar; WorkspaceFilterBar; SavedViewSelector; ProcessQueueTable; ScreeningBadge; AttentionIndicators; NextActionControl; QuickPreviewPanel.

States: no registry selected; loading; ready shortlist; empty filtered result; insufficient screening; warning (DQ/processing); error; stale registry context. A stale response cannot replace the selected registry/version/filter context.

### S-03 — Process Opportunity

| Item | Specification |
|---|---|
| Route | `/processes/[processId]?baseline={baselineId}&tab=opportunity|hypotheses|data|history` |
| User question | «Почему этот процесс является возможностью и что ещё нужно исследовать?» |
| Primary user | Analyst reviewing one Process |
| Entry | Process Workspace row/preview; prioritization; interview return link |
| Exit | Hypothesis Workspace, Interview Workspace, Evidence Drawer, Process Workspace |
| Primary | Process header, screening summary, Opportunity Signals, Process Opportunity Value |
| Secondary | V1–V5 rows, coverage/range/full result, missing/evidence state, hypotheses preview |
| Contextual | selected ProcessValueBaseline, registry and primary AnalysisUnit |
| Audit | baseline/config/snapshot provenance and source trace |

`VALUE` uses only the backend-selected compatible ProcessValueBaseline. A partial VALUE displays backend range as the primary result and labelled known sum/coverage as secondary. FEASIBILITY is never shown as a Process property. A hypothesis preview may show its own FEASIBILITY only with its hypothesis/version and scope identity visible.

Blocks: ProcessHeader; ScreeningSummary; OpportunitySignals; ProcessValueSummary; ValueCriterionTable; HypothesesPreview; DataQualityPanel; EvidenceDrawer; AnalysisHistoryTab.

States: loading; no compatible baseline; partial VALUE; complete VALUE; missing input; evidence requires confirmation; conflict; source/read-model error; historical/stale baseline. A no-baseline state is not zero VALUE.

### S-04 — Hypothesis Workspace

| Item | Specification |
|---|---|
| Route | `/processes/[processId]/hypotheses` |
| User question | «Какие варианты улучшения есть для этого процесса и какой из них исследовать?» |
| Primary user | Analyst creating and comparing alternatives |
| Entry | Process Opportunity; global breadcrumb; prioritization link |
| Exit | Hypothesis Assessment; Pattern Library picker; manual-hypothesis modal; Process Opportunity |
| Primary | Hypothesis list, lifecycle/workflow status, assessment availability, next action |
| Secondary | Pattern/source, version, assessment coverage, FEASIBILITY summary when present, risks/blockers |
| Contextual | Process and VALUE baseline summary as read-only context |
| Audit | version history and source provenance |

Creation uses a modal/panel: choose a Pattern Library item or enter a manual hypothesis. The backend creates identity/version and validates creation. The list supports active, inactive and rejected hypotheses without hiding history. VALUE may appear only as Process context; it is never copied into a hypothesis score.

Blocks: HypothesisWorkspaceHeader; HypothesisTable; HypothesisRow; HypothesisStatus; CreateHypothesisModal; PatternPickerPanel; VersionHistoryDrawer; AssessmentStatus; HypothesisAttentionSummary.

States: no hypotheses; creating; one/multiple hypotheses; active/inactive/rejected; no scope; assessment not started; partial/complete/blocked assessment; error; historical version selected.

### S-05 — Hypothesis Assessment

| Item | Specification |
|---|---|
| Route | `/processes/[processId]/hypotheses/[hypothesisId]?version={versionId}&scope={scopeId}` |
| User question | «Насколько осуществима именно эта версия гипотезы в этих границах и что требуется дальше?» |
| Primary user | Analyst conducting deep assessment |
| Entry | Hypothesis Workspace; prioritization; interview return link |
| Exit | Interview Workspace, confirmation side panel, Evidence Drawer, parent hypothesis/process |
| Primary | Hypothesis identity/version, Assessment Scope, FEASIBILITY result, next action |
| Secondary | F1–F5, coverage/range/full result, missing facts, evidence state, risks/conflicts/blockers |
| Contextual | Process and ProcessValueBaseline summary for comparison only |
| Audit | scope/version IDs, provenance, traces, snapshots/history |

Assessment Scope is prominent and includes “included”, “excluded”, target change and current version. It is not hidden in technical metadata. If `scope=null` or assessment has not been created, show “Оценка реализуемости ещё не создана” with a backend-authorized creation/definition action; do not render F1–F5 as null.

Each criterion row shows backend result, a human-readable reason, evidence state, and attention flags. Expanded details show missing inputs, admissible evidence summary, root cause/owner if returned, links to sources, and trace. `unknown`, confirmed absence, conflict, risk and blocker retain distinct labels.

Blocks: HypothesisIdentityHeader; AssessmentScopeSummary; ScopeDefinitionPanel; FeasibilitySummary; FeasibilityCriterionTable; CriterionRow; EvidenceState; MissingFactsPanel; RiskPanel; ConflictPanel; BlockerPanel; ConfirmationPanel; SnapshotHistoryDrawer.

States: no scope; scope definition incomplete; assessment pending; partial FEASIBILITY; complete FEASIBILITY; conflict; risk; confirmed absence; confirmed blocker; assessment/evidence workflow blocker; stale/outdated result; technical calculation/read error.

### S-06 — Interview Workspace

| Item | Specification |
|---|---|
| Route | `/interviews?mode=contexts|experts|questions&process={id}&hypothesis={id}&scope={id}&returnTo={safeInternalRoute}` |
| User question | «Какие сведения нужно получить, от кого и что требует подтверждения?» |
| Primary user | Analyst / interview coordinator / expert |
| Entry | Workspace next action; opportunity; assessment; global navigation |
| Exit | Process Opportunity; Hypothesis Assessment; Evidence Drawer; confirmation panel |
| Primary | Work queue, session context, question status, current next action |
| Secondary | Expert, Process, Hypothesis, Scope, criterion, missing fact/proposition, priority, attachments |
| Contextual | filter mode and return context |
| Audit | question provenance, source/answer history |

Modes are tabs, not routes: **By contexts**, **By experts**, **All questions**. A session can contain questions for multiple Process/Hypothesis/Scope contexts and one expert. Each question retains its individual context; the session header does not erase it.

Confirmation is a contextual side panel launched from a proposed fact or answer. It provides exact proposed value, source, applicable scope/context, and backend-authorized Confirm, Correct or Reject commands. LLM confidence may be displayed as provenance only; it is never a confirmation basis.

Blocks: InterviewModeTabs; InterviewQueue; InterviewSessionList; InterviewSessionPanel; QuestionRow; AnswerCapture; SourceAttachmentList; FactProposal; ConfirmationSidePanel; ContextLink.

States: no questions; loading; queued; awaiting expert; answer received; awaiting confirmation; confirmed/rejected proposal; missing expert; source upload error; stale question context; session error.

### S-07 — Prioritization / Decision

| Item | Specification |
|---|---|
| Route | `/prioritization?registryVersion={id}&view={viewId}&filters=…` |
| User question | «Какие варианты улучшений готовы для осознанного решения и какие ограничения надо учесть?» |
| Primary user | Analyst and human decision owner |
| Entry | Global navigation; saved view; process/hypothesis links |
| Exit | Process Opportunity; Hypothesis Assessment; Decision detail panel |
| Primary | Hypothesis-assessment decision rows/points, VALUE context, FEASIBILITY, compatibility, blockers, next decision state |
| Secondary | coverage, evidence stage, scope/version, risks/conflicts, rationale |
| Contextual | selected registry/version and filters |
| Audit | paired snapshots, compatibility rationale, provenance |

One row/point represents one hypothesis assessment, not merely a Process. Several rows for the same Process are expected. VALUE remains Process context; FEASIBILITY remains hypothesis-and-scope context. Partial results are visibly partial and never collapsed to `/50` ranking. No automatic matrix zone, threshold or final recommendation is invented; where no backend decision policy exists, show “Требуется решение человека” and the available evidence.

Blocks: PrioritizationFilterBar; PrioritizationTable; PrioritizationMatrix; DecisionRow; CompatibilityBadge; DecisionDetailPanel; ComparisonDrawer.

States: no eligible assessments; loading; ready; partial pair; compatible pair; incompatible/outdated pair; blocker; no decision policy; error.

## 5. Shared UX rules

- Main list/table controls are semantic tables or grids with labelled columns, stable keyboard navigation and selectable rows.
- A drawer is non-modal only for inspectable evidence/details. A modal blocks background interaction and returns focus to its trigger. A side panel can support contextual edit/review and must preserve the selected context.
- Every loading state reserves space; errors include a safe message and backend-authorized retry only.
- Desktop is primary. At narrower desktop/tablet width, side panels overlay, tables expose selected-row details in a panel, filters wrap or collapse into a labelled control, and primary information never needs horizontal page scrolling.
- Existing light enterprise/gov-tech tokens, visible focus, restrained motion, neutral missing values and source drawer semantics remain the visual foundation.

## 6. Traceability

| Screen / wireframe | Functional block | Component | Contract field group | Fixture group | Codex task |
|---|---|---|---|---|---|
| Registry / Upload | file, sheet, validation | RegistryUpload / SheetSelection | `RegistryProcessingView` | R-01…R-05 | CX-V2-01 |
| Process Workspace | screening queue, next action | ProcessQueueTable / QuickPreview | `ProcessWorkspaceView` | PW-01…PW-07 | CX-V2-02 |
| Process Opportunity | VALUE, signals, hypotheses | ProcessValueSummary / ValueCriterionTable | `ProcessOpportunityView` | PO-01…PO-04 | CX-V2-03 |
| Hypothesis Workspace | alternatives, version, scope state | HypothesisTable / CreateHypothesisModal | `HypothesisWorkspaceView` | HW-01…HW-07 | CX-V2-04 |
| Hypothesis Assessment | scope, F1–F5, restrictions | AssessmentScopeSummary / FeasibilityCriterionTable | `HypothesisAssessmentView` | HA-01…HA-10 | CX-V2-05/06 |
| Interview Workspace | queue, session, confirmation | InterviewQueue / ConfirmationSidePanel | `InterviewWorkspaceView`, `ConfirmationView` | IW-01…IW-06 | CX-V2-07/08 |
| Prioritization / Decision | paired comparison | PrioritizationMatrix / DecisionRow | `PrioritizationView` | PD-01…PD-05 | CX-V2-09 |

See `UX_UI_V2_ROUTES_COMPONENTS.md`, `UX_UI_V2_CONTRACTS_FIXTURES.md` and `UX_UI_V2_CODEX_HANDOFF.md` for binding detail.

## 7. Block contracts, accessibility and responsive behavior

### 7.1 Main block behavior

| Screen | Block | Purpose / backend data | Primary action | Secondary action | Visibility |
|---|---|---|---|---|---|
| S-01 | Upload + file summary | selected file and metadata | upload/replace | remove, inspect version | summary only after selection |
| S-01 | Sheet + validation | sheets, selected sheet, issues, processing | select sheet / continue when enabled | open issue detail | validation after metadata; process entry only with backend `canContinue` |
| S-02 | Queue | workspace rows, filters, pagination | open Process Opportunity | multi-select view/save, quick preview | when a registry context is ready |
| S-02 | Quick Preview | selected row detail | open opportunity / interview | close | only for current selected row |
| S-03 | Value summary/table | baseline, V1–V5, aggregate, reasons | open criterion evidence | open history/data tab | table only with a compatible baseline/snapshot |
| S-03 | Hypotheses preview | summary list for current Process | open workspace / create | inspect row | always; empty state when none |
| S-04 | Hypothesis list | hypothesis versions and assessment summaries | open assessment | open history/compare | always; empty state permits creation |
| S-04 | Creation surfaces | allowed creation options/form schema | create hypothesis | select pattern / cancel | only if backend authorizes action |
| S-05 | Scope summary | included/excluded/change/scope version | define or revise scope | inspect history | prominent; empty-definition state if scope absent |
| S-05 | Feasibility table | F1–F5 + aggregate + reasons | expand criterion / open evidence | interview action | only when assessment/scope exists |
| S-05 | Attention panels | typed missing/DQ/conflicts/risks/blockers | open source or backend next action | collapse | each panel only when its typed list is non-empty |
| S-06 | Queue/session | questions, expert, contextual IDs | open/continue session | filter mode | queue always; empty state when none |
| S-06 | Confirmation | proposed fact, exact value, source, context, permissions | Confirm/Correct/Reject | close | only for selected proposal and permitted decision |
| S-07 | Comparison view | hypothesis-assessment items, compatibility | open assessment | compare selected / open details | ready only; explicit empty/error states otherwise |
| S-07 | Decision detail | pair provenance, blockers, backend action | invoke permitted decision action | open source/history | only after item selection |

### 7.2 Per-screen accessibility and narrow-width minimum

| Screen | Keyboard and semantics | Large / standard / narrow behavior |
|---|---|---|
| S-01 | native file input, labelled dropzone, status `aria-live`, select control, error summary | two-column upload/file on large; one column on narrow; no hidden validation state |
| S-02 | table headers/row labels, filter labels, preview focus return | large queue + persistent preview; standard overlay preview; narrow filters collapse and row detail opens panel |
| S-03 | tablist semantics, criterion disclosure buttons; source drawer focus trap only in modal mode; initial focus, Close/Escape and focus return follow ROUTES_COMPONENTS REV-08 | large summary/table side by side; standard stacked summary; narrow criterion columns become labelled row fields |
| S-04 | table/list semantics, modal focus trap and form errors | large action toolbar; narrow actions move into labelled overflow without losing names |
| S-05 | scope heading is a landmark; rows disclose with `aria-expanded`; attention panels have text labels | large scope + summary side by side; standard stacks; narrow uses full-width summary and vertical criterion cards |
| S-06 | mode tabs, queue row status text, session/question context announced | large queue/session split; standard collapsible session panel; narrow one selected session at a time with back control |
| S-07 | matrix has equivalent accessible table/list; point selection has text alternative | large matrix with companion list; standard list-first; narrow list only, no horizontal matrix requirement |

Every explicitly opened drawer/modal receives an appropriate initial focus; modal surfaces trap focus, non-modal surfaces do not. Escape/Close and focus return follow ROUTES_COMPONENTS, REV-08; background interaction remains possible for non-modal surfaces. Colour never carries the only meaning of score, evidence, attention or workflow state.

## 8. Versioned result and operation semantics — REV-01–07

S02: Quick Preview uses the explicit ProcessQuickPreviewView. Shortlist inclusion and saved views are backend commands, not changes to priority. S04: Pattern Library is a versioned read model; origin stores selected pattern/catalog version, manual origin stores entered title/description. New hypothesis and scope commands preserve version history.

S03/S05: distinguish no assessment, assessment created without result, PENDING, RUNNING, AVAILABLE and FAILED (§6.1 CONTRACTS_FIXTURES). These are application/execution states, not evidence stages. In FAILED the header/DQ remain visible; only backend-authorized retry is offered. First execution from an existing NOT_REQUESTED assessment uses the proposed RequestCalculation command; scheduling acceptance is distinct from a completed calculation. attemptRef/error combinations follow CONTRACTS_FIXTURES §6.1. Result completeness is separately backend-supplied. A null snapshot is never zero. Intra-axis incompatibility shows its reason and isolated component results; no ordinary missing-data range or exact aggregate is displayed. Do not fill missing evidence or synthesize criteria.

Every VALUE snapshot explicitly identifies its ProcessValueBaseline version, Process and primary AnalysisUnit. Every FEASIBILITY snapshot identifies its hypothesis version and Assessment Scope version. The backend selects snapshots and validates context, compatibility and all allowed operations; frontend contract validation only detects invalid payloads and does not reconstruct business decisions.

S06: use session, question, answer, attachment and proposal version references in commands. Confirmation shows exact value/unit/source/context and permission; Correct returns an explicit backend disposition and revisionOrigin: a corrected revision may remain PENDING_CONFIRMATION; success never implies confirmation. CONFIRMED/REJECTED require a decision reference. No confirmation status is presumed until backend refresh. One session may contain independent questions for multiple processes; this grants no cross-process hypothesis assessment capability.

S07: canonical cross-axis compatibility = COMPATIBLE / REVALIDATION_REQUIRED / INCOMPATIBLE / UNKNOWN. Stale/currentness is separate. Evidence stage is displayed independently on VALUE and FEASIBILITY. Only COMPATIBLE receives ordinary joint comparison; other statuses retain separately valid snapshots with warning/reason. Human Decision binds exact snapshot pair/revision and backend-authorized decision code/rationale. No automatic recommendation/zone policy is introduced.

CriterionRow → ReadCriterionDetails supplies backend trace, root-cause/owner where relevant and resolved typed attention. EvidenceDrawer sends exact evidence id/version, WorkContext and referring axis snapshot; historical qualification cannot be silently replaced by current data. It requires versioned derivation/rule/input provenance for Derived facts. Attention, fact status and source type remain separate. See CONTRACTS_FIXTURES §6 for exact proposed fields/commands and §7 for action-level traceability to fixtures and tasks.

## 9. External dependencies (not internal package defects)

- UX-BE-01–10: PROPOSED / REQUIRES BACKEND ALIGNMENT; owner Backend. Live consumers are blocked until their contracts/operations are accepted, not fixture-only development after approval of this package.
- Pattern Library design v0.3 remains DRAFT, independent review pending; owner Improvement Hypotheses line. This package does not approve it.
- Multi-process expert session requires UX-BE-07; it contains per-question contexts. Multi-process hypothesis assessment is outside frozen v2; owner Methodology. No such assessment is enabled by these screens.
- Matrix zones/decision policy: PRODUCT dependency, owner Product. Non-blocking for unzoned comparison and backend-authorized human-decision recording.
- Runtime v2 activation is a separate owner decision. v1.1 runtime, Git and frozen methodology are untouched.

The only author verification record is HANDOFF §6. It is an address-specific closure check, not independent acceptance or FROZEN status.
