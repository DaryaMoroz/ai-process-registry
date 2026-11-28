# C2/C3 evidence for conformance D

Baseline is `feature/scoring-v2-baseline` at `cbf8806a45d6bcffbac759bf15141162d397e005`, including the existing uncommitted C1-F5 and C2 changes. The frozen package and compiler bindings are recorded in [BINDING_MANIFEST.json](BINDING_MANIFEST.json).

| Rules in the frozen catalogue | Execution and evidence |
| --- | --- |
| 64 criterion rules and 6 derivations | C1 binder and F1–F5 kernels, with C2 executing the registered roots. `f1.test.ts`–`f5.test.ts`, `authority-binder.test.ts` and `c2-gate.test.ts` exercise the applicable execution paths. |
| 6 evidence, confirmation, applicability and owner rules | C1 qualification, authorization, conflict and owner checks, with C2 evaluating risk candidates separately. Existing C1 suites and the C2 risk regression provide the evidence. |
| 1 Screening and 5 aggregation, stages and compatibility rules | C2 root execution and result validation. `authority-binder.test.ts` covers independent axis aggregation, Screening, stage derivation and all four explicit pair outcomes. |
| 6 blocker rules | C2 evaluates qualified subject predicates and the pinned blocker outcome table. The C2 tests in `f2.test.ts`–`f5.test.ts` cover all five types and frozen cases V2I-B01–V2I-B07. |
| 2 snapshot lifecycle rules | `snapshot-runtime.ts` evaluates the pinned reuse and invalidation tables. C3 tests cover fresh and mixed origins, artifact reload, immutable identities, missing or tampered archives, and authority transitions. |

| Case or contract | Frozen rule or pointer | Fixture and asserted outcome |
| --- | --- | --- |
| F1–F3 positive absence and V2D-F1-07 | `/criteria/F1/rules/F1_REQUIREMENT_GATE_v2.0` and the corresponding F2/F3 gates | `c2-gate.test.ts` asserts 5 with the full set of accepted proofs and null when one is missing. The trace and closure retain confirmation references. |
| V2I-B01–V2I-B07 | `/blockers/rules/BLOCK_PREDICATE_LOGIC_v2.0` and the five subject rules | The C2 fixtures retain an independent confirmed blocker when scoring remains null, give effect to qualified disproof, preserve UNKNOWN for incomplete proof, and diagnose same-subject inconsistency while retaining the score. |
| Exact captured restart and mixed origins | `/dependency_rules/rules/SNAPSHOT_REUSE_v2.0` | The C3 fixtures in `authority-binder.test.ts` and `c2-gate.test.ts` serialize the archives and reload the pinned package. They assert byte-equivalent replay, concrete source result provenance, exact retry and refusal of missing source archives. |
| Dependency changes and immutable history | `/dependency_rules/triggers` and `/dependency_rules/rules/CONFIRMATION_INVALIDATION_v2.0` | The C3 fixtures assert recalculation on a new primary, conflict, fact version, baseline context or assessment time. REVOKED and INVALIDATED exercise different actions and retain the old replay result. |

The runtime requires the caller to supply the trusted build digest and explicit archive set. VALUE reuse uses the criterion's complete input and authority set, including candidates that may change selection. FEASIBILITY takes the conservative whole-input proof. Before attaching an origin, the current calculation checks the result and evaluates stage, blockers and aggregation for the new snapshot. Global identity uniqueness and durable archive retention belong to the integration storage transaction.

D still requires a pinned executable build, an independent case-by-case manifest against §13 and the major-rule catalogue, execution in a separate process for restart evidence, and an independent conformance result. UX/UI integration and activation have separate gates.
