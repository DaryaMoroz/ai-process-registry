# UX/UI V2 CODEX HANDOFF

**Status:** Revision 0.3 — targeted corrections; targeted independent re-review PENDING. Fixture package design READY; live integration NOT READY.  
**Recommended model:** GPT-6.2 Sol. **Reasoning effort:** Medium.  
**Why:** work is typed frontend composition and fixtures; High is reserved for later cross-contract resolution if backend DTOs conflict with this package.

## 1. Scope

Build future v2 UI behind a separate capability/contract-version boundary. Reuse frozen Slice 01 upload and shared primitives. Do not change v1.1 runtime, scoring, YAML, frozen Slice 01/02 contracts, official Excel or Git history.

Normative inputs: `UX_UI_V2_NORMATIVE_SPEC.md`, route/navigation, component map, frontend contracts and fixtures in this package; `SCORING_ENGINE_SPEC_V2_DRAFT.md` v0.4 FROZEN; `SCORING_CONFIG_V2_DESIGN.md`; `scoring_config_v2.0.yaml` FROZEN; approved wireframes; frozen Slice 01 UI specification/tokens as reusable visual baseline.

## 2. Implementation tasks

| ID | Objective and scope | Features / fixtures | Dependencies | Non-goals | Acceptance criteria | Model / effort |
|---|---|---|---|---|---|---|
| CX-V2-01 | Routing, capability isolation, shared v2 types and fixture transport | app shell; routes; R-01…R-05, CT-02 | UX-BE-01, UX-BE-10 | no runtime activation; no v1.1 migration | v2 routes gated; v1.1 cannot render v2 model; deep-link query validation | GPT-6.2 Sol / Medium |
| CX-V2-02 | Process Workspace / Screening | workspace, table, quick preview; PW-01…07 | CX-V2-01, UX-BE-02 | no client priority/next-action rules | working queue, URL filters, triage not VALUE /25, accessible preview | GPT-6.2 Sol / Medium |
| CX-V2-03 | Process Opportunity / VALUE | opportunity, value rows, signals, hypothesis preview; PO-01…04 | CX-V2-01, UX-BE-03/05 | no F assessment at Process level | baseline identity shown; partial/full/null presentation correct | GPT-6.2 Sol / Medium |
| CX-V2-04 | Hypothesis Workspace | list, patterns/manual create, version/history; HW-01…07 | CX-V2-03, UX-BE-04 | no Pattern Library domain logic | many alternatives work; VALUE is context only | GPT-6.2 Sol / Medium |
| CX-V2-05 | Assessment shell and Scope | route, identity, scope definition/history; HA-01/02/10 | CX-V2-04, UX-BE-04 | no F scoring | absent scope has no fake axis; scope/version deep links work | GPT-6.2 Sol / Medium |
| CX-V2-06 | F1–F5 presentation and restrictions | axis/criteria/evidence/attention; HA-03…09, CT-01 | CX-V2-05, UX-BE-05/09 | no eligibility/range/blocker calculation | distinct unknown/absence/conflict/risk/blocker; contract errors are safe | GPT-6.2 Sol / Medium |
| CX-V2-07 | Interview Workspace | modes, queue, session, return links; IW-01…04 | CX-V2-02/06, UX-BE-07 | no LLM scoring or confirmation | expert session preserves each question context | GPT-6.2 Sol / Medium |
| CX-V2-08 | Confirmation side panel | proposal/source/context/commands; IW-05/06 | CX-V2-07, UX-BE-08 | no local authorization or LLM-based confirmation | permitted Confirm/Correct/Reject only; focus restored | GPT-6.2 Sol / Medium |
| CX-V2-09 | Prioritization / Decision | table/matrix/compatibility detail; PD-01…05 | CX-V2-03/06, UX-BE-06 | no `/50`, zones or automatic recommendation | item equals hypothesis assessment; incompatibility prevents false comparison | GPT-6.2 Sol / Medium |
| CX-V2-10 | Cross-screen quality gate | navigation, a11y, responsive, Slice 01 regression | CX-V2-01…09 | no production rollout | keyboard/focus/table/drawer tests pass; no horizontal primary overflow; Slice 01 suite unchanged | GPT-6.2 Sol / Medium |

## 3. Definition of Done

- All page contracts are consumed as assembled backend read models.
- No frontend scoring, coverage/range/priority/blocker/applicability/compatibility calculation exists.
- VALUE and FEASIBILITY retain their different object identities.
- v1.1 history is isolated from v2 routes and labels.
- Fixtures listed in `UX_UI_V2_CONTRACTS_FIXTURES.md` cover contract and presentation states.
- Existing visual tokens/accessibility patterns are reused.
- Each task receives its own reviewable commit and targeted tests.

## 4. Contract package handoff conditions

Backend owners must accept the UX-BE requirements relevant to each consumer before its live integration. All new capabilities remain PROPOSED / REQUIRES BACKEND ALIGNMENT. These are application contract requirements, not endpoint design. Fixture implementation can use the proposed schemas only after targeted re-review and owner approval of the fixture contract baseline; no backend capability is presumed; activating the flag needs a separate decision and validated runtime v2 implementation.

## 5. Known non-blocking decision gap

Methodology does not define decision-matrix zones/thresholds or automatic recommendation. The UI must show comparison, compatibility and human-decision-needed state; it must not invent ranking zones. Product owner owns any later decision policy.

## 6. Historical author check v0.2 — retained for traceability

This earlier closure record was challenged by independent targeted re-review for REV-04–08; current author closure is §9. REV-01–03 keep independent PASS.

Date: 2026-11-26. Author closure check only; final independent verification REV-04–08 PENDING. REV-01–03 retain prior independent PASS; not re-reviewed. No FROZEN status.

| ID | Changed sections / evidence | Author closure |
|---|---|---|
| REV-01 | CONTRACTS §2.7 canonical four statuses; §6.1 stale separate; SPEC §8; FX-C01 | CLOSED |
| REV-02 | PrioritizationItem has no shared evidenceStage; AxisSnapshotView.snapshot owns stage; SPEC §8; FX-C01 | CLOSED |
| REV-03 | AxisContext/WorkContext, input snapshot ref, exact context/pair invariants §6.1; FX-C03 | CLOSED |
| REV-04 | AssessmentStateView/CalculationView + allowed combinations; read error separate; FX-L01…05 | CLOSED |
| REV-05 | QuickPreview/PatternLibrary/Answer/HumanDecision views §6.2; complete commands/safe outcomes/forms §6.3; FX-A01…08 | CLOSED |
| REV-06 | ReadCriterionDetails, conditional root cause owner, attention resolution and versioned DerivedProvenance §6.4; FX-E01/02 | CLOSED |
| REV-07 | Additional boundary fixtures and action traceability CONTRACTS §7; task readiness below | CLOSED |
| REV-08 | Modal vs non-modal focus/close/return in ROUTES REV-08; SPEC §7.2 aligned; FX-U01 | CLOSED |

Methodology: compatibility and axis stage identities follow frozen §19; no numeric rules, policy or methodology status added. UX: seven screens preserved. Contracts/fixtures/tasks reference the same commands and version identities. v1.1 and Git untouched. External alignment and product dependencies are SPEC §9; they do not imply internal package failure or existing backend capability.

## 7. Task-by-task fixture versus live readiness

The ten original task IDs/screen boundaries remain. Earlier UX-BE dependencies in §2 apply to **live integration**, not to fixture transport. Task-to-task dependencies apply in both modes. Every fixture readiness entry is author-assessed READY for its defined scope, with execution gated by targeted re-review + owner approval of the fixture contract baseline. Live readiness is NOT READY until the listed backend agreements exist. No implementation is authorized by this document alone.

| Task | Scope / acceptance extension | Additional fixtures | Fixture implementation | Live integration / required alignment |
|---|---|---|---|---|
| CX-V2-01 | context/type validation, stage/axis identity, page read errors, stale responses; local flag adapter only | FX-L06, FX-C03 | READY; no prior task | NOT READY; UX-BE-01/10 |
| CX-V2-02 | QuickPreviewView, shortlist and working-view commands; backend reasons/revisions only | FX-A01/02, FX-L06 | READY after 01 | NOT READY; UX-BE-02 + §6.3 shortlist/views |
| CX-V2-03 | VALUE first-request/lifecycle/context with attemptRef/error invariants; criterion detail and evidence modal/non-modal foundations for reuse by 06 | FX-L00/02/05, FX-C02/03, FX-E01/02 | READY after 01; shared evidence components implemented here, exact historical evidence ref/context; no dependency on later 06 | NOT READY; UX-BE-03/05/09 |
| CX-V2-04 | PatternLibrary read + versioned origin, creation/revision/history commands; do not approve draft catalog | FX-A03/04 | READY after 03 using fixture catalog | NOT READY; UX-BE-04 + pattern/hypothesis operation agreement |
| CX-V2-05 | scope commands/form descriptors, existence/lifecycle context, revision conflict/history | FX-L01/06, FX-C03, FX-A04 | READY after 04 | NOT READY; UX-BE-04 |
| CX-V2-06 | F first-request/lifecycle/failure/retry with attemptRef/error invariants, incompatible range suppression; reuse 03 detail components | FX-L00, FX-L02…05, FX-C02, FX-E01/02 | READY after 05 and shared detail from 03 | NOT READY; UX-BE-04/05/09 |
| CX-V2-07 | CreateSession, RecordAnswer, AttachSource outcomes; question refs/proposal list; independent WorkContexts | FX-A05, FX-I01 | READY after 02/06 | NOT READY; UX-BE-07 and answer/attachment contracts |
| CX-V2-08 | Confirm/Correct/Reject payloads, policy/revision checks, explicit disposition/revisionOrigin/decisionRef for corrected/confirmed/rejected proposal, denial/stale | FX-A06/07, FX-E02 | READY after 07 | NOT READY; UX-BE-08/09 |
| CX-V2-09 | canonical pair compatibility, two evidence stages, exact pair-bound HumanDecision and stale rejection | FX-C01…03, FX-A08 | READY after 03/06 | NOT READY; UX-BE-06 + permitted decision codes and record operation |
| CX-V2-10 | verify all boundary sequences, preserved queries, modal/non-modal keyboard/focus, frozen flow regression | FX-U01 + all added cases | READY after 01…09 | NOT READY for integrated QA until all preceding consumers aligned |

## 8. Scope of independent targeted re-review

Check only REV-01–08 and changed dependants: canonical compatibility, two stage badges, versioned snapshot/pair identity; existence/calculation/result/error invariants; command/form payloads and safe outcomes; trace/owner/attention/provenance; new fixtures and task dependencies; modal versus non-modal focus. Verify Pattern Library DRAFT and multi-process interview boundaries. Do not repeat an unrelated full package review. Independent reviewer decides closure; owner separately approves fixture baseline. Backend alignment/activation remain external gates.


## 9. Final address-specific correction check — revision 0.3

This is the single author check for final REV-04–08 changes and direct dependants, not independent acceptance. Prior independent PASS of REV-01–03 is retained without reassessment.

| REV | Changed sections | Evidence / expected assertion | Author status |
|---|---|---|---|
| REV-04 | CONTRACTS §6.1/6.3, SPEC §8, task 03/06 | RequestCalculation + explicit attemptRef/error matrix; FX-L00 first scheduling, idempotence and failure before attempt | CLOSED |
| REV-05 | CONTRACTS ConfirmationView §2.6/6.3, SPEC §8, task 08 | disposition + revisionOrigin + decisionRef; FX-A06/07 differentiate original/corrected/pending/confirmed/rejected | CLOSED |
| REV-06 | CONTRACTS EvidenceRef/EvidenceDetails §2.8/6.4, ROUTES final dependants, task 03/06 | exact evidenceRef + WorkContext + axisSnapshotRef; FX-E02 historical v1 with current v2, no substitution | CLOSED |
| REV-07 | CONTRACTS §7, HANDOFF §7 | independent FX-I01 targets S06/task07; FX-L00→03/06, FX-A06/07→08; ten task IDs preserved | CLOSED |
| REV-08 | SPEC §7.2 S03, ROUTES REV-08/final dependants | focus trap only modal; initial focus/Close/Escape/return specified for both; FX-U01 | CLOSED |

External dependencies remain separate: proposed backend operations/fields require alignment for live integration; Pattern Library v0.3 remains DRAFT; no multi-process hypothesis assessment is enabled by expert sessions. No methodology, runtime v1.1 or Git change is authorized.

Next required step: one independent verification only of remaining REV-04–08. If PASS, owner approves fixture baseline directly, without additional reviews. Fixture tasks may then be handed to Codex. Live integration still requires separate backend contract alignment. No FROZEN status is assigned here. Earlier §8 scope is narrowed to these five remaining items; REV-01–03 are already independently PASS.
