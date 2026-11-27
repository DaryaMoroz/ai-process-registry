# Routes, navigation, components and reuse

# UX/UI V2 ROUTE AND NAVIGATION

**Revision:** 0.3 — REV-01–08 targeted corrections.
**Status:** PROPOSED / REQUIRES BACKEND ALIGNMENT. Routes are future v2-only and do not activate Methodology 2.0.

## 1. Route architecture

| Route | Page | Identity in path | Context in query | Rationale |
|---|---|---|---|---|
| `/registry` | Registry / Upload | — | `version` optional | preserves frozen Slice 01 entry point |
| `/processes` | Process Workspace / Screening | — | `registryVersion`, `view`, filters, sort, page, selected | operational queue and shareable work view |
| `/processes/[processId]` | Process Opportunity | process ID | `baseline`, `tab` | VALUE belongs to Process baseline |
| `/processes/[processId]/hypotheses` | Hypothesis Workspace | process ID | status/filter/sort | supports alternatives for one Process |
| `/processes/[processId]/hypotheses/[hypothesisId]` | Hypothesis Assessment | process + stable hypothesis ID | `version`, `scope`, `tab` | deep-linkable version/scope assessment without an extra depth level |
| `/interviews` | Interview Workspace | — | `mode`, process/hypothesis/scope filters, `returnTo` | supports cross-process expert sessions |
| `/prioritization` | Prioritization / Decision | — | registry/view/filters/sort/selected | decisions compare hypothesis assessments |

`version` and `scope` use backend stable IDs. Omitted values mean the backend-selected current version/scope. A historical item always displays that it is historical. The frontend never guesses an active version.

## 2. Surface classification

| Interaction | Surface | Reason |
|---|---|---|
| Registry history / version details | Drawer | preserves upload workspace |
| Process quick preview | Side panel | supports queue triage without navigation |
| Evidence / provenance / source | Drawer | reusable, inspectable context |
| Criterion reason, missing inputs | Inline expansion | close to the result |
| Rule trace, snapshot history | Drawer or history tab | secondary/audit detail |
| Pattern Library selection | Side panel | browse then create without losing hypothesis list |
| Manual hypothesis creation | Modal | focused creation command |
| Scope definition/revision | Side panel | contextual definition and validation |
| Confirmation of proposed fact | Side panel | keeps interview/question context visible |
| Compare selected hypotheses | Drawer | temporary comparison, no deep route |
| Process tabs: opportunity/data/history | Tabs | same Process identity and navigable sections |
| Interview modes | Tabs | same queue, alternate organization |

## 3. Navigation rules

- Breadcrumbs: `Processes › {Process} › Hypotheses › {Hypothesis}`. Assessment Scope/version appear in the page header, not as misleading breadcrumb entities.
- Browser Back returns to the previous page with encoded `registryVersion`, filters, sort, page and selected row where available. Drawers/panels use browser history only when opened from a shareable deep link; otherwise they close before page navigation.
- `returnTo` accepts only validated internal paths and current context IDs. Interview links retain source Process, Hypothesis and Scope context. “Return to assessment” restores the same version/scope query.
- Filter/view state belongs to URL when it changes the shared work view. Temporary disclosure state and local draft text do not.
- A selected row in `/processes` can be encoded as `selected={processId}`; it opens Quick Preview only after that process is confirmed part of the loaded view.
- Deleted/inactive/rejected historic items remain resolvable as read-only where backend authorizes them. A safe not-found/forbidden state offers a return to parent list.

## 4. Primary transitions

| From | User action | To | Required preserved context |
|---|---|---|---|
| Registry | Open processes | Process Workspace | registry version |
| Workspace | Preview | side panel | process + filters |
| Workspace | Open opportunity | Process Opportunity | process + registry/baseline selection |
| Workspace | Start/continue interview | Interview | process/hypothesis/scope if supplied; `returnTo` |
| Opportunity | Review hypotheses | Hypothesis Workspace | process |
| Opportunity | Open evidence | Drawer | source reference + page context |
| Hypothesis Workspace | Assess hypothesis | Hypothesis Assessment | process, hypothesis, current version/scope |
| Assessment | Resolve missing data | Interview | process, hypothesis version, scope, criterion; `returnTo` |
| Assessment | Confirm proposal | side panel | proposed fact + full assessment context |
| Interview | Open underlying work | Opportunity or Assessment | exact linked IDs |
| Prioritization | Inspect item | Assessment | process, hypothesis, version, scope |

## 5. Isolation and migration

- Future v2 routes render only behind a separate backend-controlled capability/feature flag and contract version.
- The flag is evaluated before calling v2 read models; v1.1 data is never adapted client-side into v2 semantics.
- Fixture mode uses the same versioned v2 read models with a local transport adapter; it cannot merge v1.1 and v2 fixtures.
- `/registry` remains compatible with Slice 01. After processing, backend capability determines whether users enter frozen Slice 01 Process Card or v2 Process Workspace; no automatic production switch is specified here.
- Historical v1.1 routes/results preserve original labels and IDs. They are not deep-linked through v2 assessment routes.


# UX/UI V2 COMPONENT MAP

## 1. App shell and shared UI

| Component | Responsibility | Inputs / actions | Reuse | Owner |
|---|---|---|---|---|
| `AppShell` | navigation, authenticated layout, current registry context | navigation items; version selector action | EXTEND Slice 01 shell | shared/app |
| `PageHeader` | title, breadcrumb, contextual actions | title, metadata, actions | EXTEND | shared/ui |
| `RegistryContextBar` | selected registry/version state | `RegistryContextView`; switch command | EXTEND | registry |
| `Button`, `Badge`, `Alert`, `Card`, `Tabs` | accessible primitives | presentational props/actions | KEEP | shared/ui |
| `DataTable` | semantic sortable/filterable working table | columns, rows, selection, pagination | EXTEND | shared/ui |
| `Drawer`, `SidePanel`, `Modal` | focus-managed contextual surfaces | title, open state, return focus | EXTEND | shared/ui |
| `Skeleton`, `EmptyState`, `ErrorState` | stable non-ready presentation | safe state/error/retry | EXTEND | shared/ui |
| `CoverageMeta` | backend-provided coverage display | value + label only | NEW small component | shared/ui |
| `EvidenceDrawer` | source/provenance detail | `EvidenceDetailsView` | EXTEND `SourceDrawer` | evidence |

## 2. Domain components

| Component | Responsibility | Required inputs | Output/actions | Reuse | Owner |
|---|---|---|---|---|---|
| `RegistryUpload` | submit source file | supported UI formats | `UploadRegistry` | KEEP | registry |
| `SheetSelection` | choose backend-returned sheet | sheets, selected sheet | `SelectSheetForProcessing` | KEEP | registry |
| `RegistryValidationSummary` | state/issues/continue | `RegistryProcessingView` | open workspace | EXTEND | registry |
| `ProcessQueueTable` | operational screening queue | `ProcessWorkspaceRow[]` | select/open/interview | NEW | workspace |
| `ScreeningBadge` | backend triage label | priority, reason | disclosure | NEW | workspace |
| `OpportunitySignals` | signals with no score semantics | signal list | open detail | NEW | process |
| `NextActionControl` | backend-provided action | action descriptor | invoke/open route | NEW | workflow |
| `QuickPreviewPanel` | compact selected process | preview view | open opportunity/interview | NEW | workspace |
| `ProcessValueSummary` | VALUE aggregate display | backend axis snapshot | history/evidence | EXTEND `ScoreAxisCard` | process |
| `ValueCriterionTable` | V1–V5 explanation | criterion display rows | expand/evidence | EXTEND `CriterionRow` | process |
| `HypothesisTable` | alternatives for one Process | hypothesis summaries | open/compare/actions | NEW | hypothesis |
| `HypothesisStatus` | lifecycle distinct from evidence | backend lifecycle descriptor | detail | NEW | hypothesis |
| `CreateHypothesisModal` | capture manual/pattern choice | process context; form schema | create command | NEW | hypothesis |
| `PatternPickerPanel` | select Pattern Library item | patterns/context | choose pattern | NEW | hypothesis |
| `AssessmentScopeSummary` | explain what is assessed | `AssessmentScopeView` | revise/open details | NEW | assessment |
| `FeasibilitySummary` | F-axis aggregate display | backend axis snapshot | history/evidence | EXTEND `ScoreAxisCard` | assessment |
| `FeasibilityCriterionTable` | F1–F5 state and reason | five criterion rows | expand/evidence/interview | EXTEND `CriterionRow` | assessment |
| `EvidenceState` | confirmed/derived/inferred/unknown display | backend state/label | source detail | NEW small component | evidence |
| `MissingFactsPanel` | actionable absent information | missing descriptors | interview action | NEW | assessment |
| `RiskPanel`, `ConflictPanel`, `BlockerPanel` | independent backend result groups | respective typed list | open evidence/action | NEW | assessment |
| `InterviewQueue` | questions/work items | question summary list | filter/select/session | NEW | interview |
| `InterviewSessionPanel` | multi-context expert session | `InterviewSessionView` | record answer, open context | NEW | interview |
| `QuestionRow` | one contextual question | question + status | answer/proposal action | NEW | interview |
| `FactProposal` | proposed fact context/value | proposal view | open confirmation | NEW | interview |
| `ConfirmationSidePanel` | human confirm/correct/reject | `ConfirmationView` | backend command | NEW | interview |
| `PrioritizationMatrix` | comparison of compatible pairs | decision items | select/open assessment | NEW | prioritization |
| `DecisionRow` | list alternative to matrix | decision item | open detail/action | NEW | prioritization |
| `CompatibilityBadge` | pair compatibility state | backend compatibility | explanation | NEW | prioritization |

## 3. Composition boundaries

Feature containers obtain one assembled read model per page. They may map transport naming to view types, format display values, keep URL/UI disclosure state and invoke operations. They do not join raw domain entities, select snapshots, infer a reason/state or calculate any business result.

`CriterionRow` stays small: result/status/reason/expansion trigger. Axis-specific rows receive already prepared display data from their feature. `RiskPanel`, `ConflictPanel`, and `BlockerPanel` remain separate components; no generic “issue” enum merges them with DQ or missing inputs.

## 4. Slice 01 reuse decision

| Slice 01 element | Decision | V2 use |
|---|---|---|
| Registry Upload | KEEP | unchanged source intake foundation |
| Sheet selection / validation | KEEP | unchanged backend-owned flow |
| Process Selection | DEPRECATE in v2 navigation only | replaced by Process Workspace after capability-enabled processing; frozen Slice 01 remains intact |
| Process Card shell | REFACTOR as composition, not semantics | evolves into Process Opportunity and Hypothesis Assessment containers |
| `ScoreAxisCard` | EXTEND | renders backend VALUE or FEASIBILITY snapshot with axis identity supplied by feature |
| `CriterionRow` | EXTEND | reason/evidence/attention disclosure for V1–V5 and F1–F5 |
| Data Quality panel | KEEP / EXTEND | remains separate and accepts page-related DQ |
| Source Drawer | EXTEND | becomes Evidence Drawer with scope/hypothesis provenance |
| Alert / Skeleton / loading / errors | KEEP | reused for all non-ready states |
| v1.1 partial PRE-SCORE formatter | REPLACE at v2 boundary | no direct reuse unless input explicitly conforms to v2 contract; no relabeling |


## REV-03/04/05 — Versioned actions and navigation

Every assessment deep link resolves exact backend hypothesisVersionRef and scopeRef, and page results match AxisContext (§6.1 of CONTRACTS_FIXTURES). Missing query refs mean backend selection only. Interview session questions retain individual WorkContexts; opening one question never creates a multi-process FEASIBILITY context. After a successful mutation, refresh only backend-provided affected contexts; preserve filters/selection. STALE_CONTEXT retains unsaved form input, explains the conflict and offers reload; never silently resubmit a draft against a new scope/version.

CreateHypothesisModal and ScopeDefinitionPanel use ReadCommandForm and commands defined in CONTRACTS_FIXTURES §6.3. PatternPickerPanel consumes PatternLibraryView with release/version references. QuickPreviewPanel consumes ProcessQuickPreviewView (§6.2). InterviewSessionPanel receives answers, attachments and proposal refs; ConfirmationSidePanel consumes permitted decisions and policy/version refs. DecisionDetailPanel consumes pair identity and permitted human decision codes. Criterion details resolve attentionRefs within assembled detail/page collections.

## REV-08 — Surface accessibility contract

| Surface | Initial focus | Focus containment | Close | Return focus |
|---|---|---|---|---|
| Modal Drawer / Modal | labelled heading or first meaningful control, chosen by content | trap inside; background inert; role=dialog, aria-modal=true | labelled Close; Escape unless an explicit pending operation requires retention with explanation | invoking control; if removed, nearest logical control |
| Non-modal Drawer / SidePanel | heading or first useful control after deliberate open | no trap, no aria-modal=true, background keyboard-accessible | labelled Close; Escape while focus is within surface | trigger on close initiated inside; do not steal focus from background |
| Inline disclosure | trigger remains focused | none | same button; aria-expanded reflects state | trigger |

Polling/read refresh never steals focus. Unsaved edits use an explicit discard confirmation before close/navigation, preserving input if cancelled. A modal opened over a drawer restores focus to its drawer trigger when closed. Source evidence inspection is non-modal by default; at narrow widths it may be modal only with the full modal semantics above. Browser Back closes a URL-addressed panel first and retains page query context.


## Final corrections REV-04–08: direct dependants

EvidenceDrawer calls ReadEvidenceDetails with exact versioned EvidenceRef, WorkContext and referring axisSnapshotRef (null only outside scoring). Historical deep links preserve these references; no latest-version substitution. ConfirmationSidePanel displays disposition, revisionOrigin and decisionRef from refreshed ConfirmationView, preserving drafts on stale/forbidden outcomes. Assessment containers expose the backend-authorized RequestCalculation action for NOT_REQUESTED only when a baseline/assessment context exists; accepted scheduling changes the attempt only through backend refresh. InterviewQueue has its own read-error/retry fixture FX-I01. S03 Source Drawer uses the modal/non-modal table above: focus trap only for modal, initial focus/close/return are explicit for either mode.
