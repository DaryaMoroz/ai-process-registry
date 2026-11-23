# B1 PASS / B2 PASS - approved gate-outcome continuation, 2026-11-23

## Current scope and baseline

- Repository `C:/Projects/registry-agent`; branch `feature/scoring-v2-baseline`; HEAD `5270e4af115c1b0b883efa6b074e0a4c07c45801`, unchanged.
- Initial tree for this continuation: modified Runtime Design plus eleven expected untracked B1/B2 files. These authorized inputs were preserved before edits at `C:/Users/62E1~1/AppData/Local/Temp/registry-b2-gate-approved-lsegslz4/`, including a `baseline.json` hash inventory.
- Applied registry-core and the prior registry-work-task AC01-AC10. Explicit owner instruction authorizes FIX + IMPLEMENT, tests and only the gate-outcome clarification. TARGETED ANALYSIS was used directly; it was not repeated.
- Owner decision 2026-11-23 APPROVED: exact F1/F2/F3 REQUIREMENT_GATE compatibility lowering to ABSENCE_SCORE_5 | CONTINUE_REQUIRED | INSUFFICIENT. No approval/freeze of the whole document is inferred.

## E-GATE - B2-OUT-01 CLOSED

Runtime Design section 6.1.1 records `gate-outcome-compat-v1`. `gate-outcomes.ts` checks all fields of the three complete source rules at their exact canonical paths: identity/kind/S refs/input refs/preconditions, two ordered rows/status selectors/literals, inherited empty bindings to the matching absence rule, exact continuation token, explicit null otherwise, source score_or_null type and dependency ref. An altered/missing/extra field or approved ID at another path fails closed. Generic GATE rules and other score outputs are not widened.

The compiled rules retain sourceOutputType=score_or_null and effectiveOutputType=requirement_gate_outcome. GateLowering stores source package digest, source pointers, S refs and versioned identity. Typed IR contains:

- gate_absence_call: validated result 5 -> ABSENCE_SCORE_5; null -> INSUFFICIENT; any other result -> FAIL_CLOSED. Evidence is still checked by the referenced absence rule in future C1/C2; static lowering does not manufacture confirmation.
- gate_outcome CONTINUE_REQUIRED at the REQUIRED source branch; gate_outcome INSUFFICIENT at otherwise null.
- gate_test for the existing consumer null/5 checks. Continuation matches neither test and proceeds through the unchanged remaining source rows. F1 conflict checking remains before its absence return; root criterion outputs remain score_or_null.

Source literals/output annotations and bytes are never changed. No string/number coercion, immediate score for REQUIRED, or empty/Unknown default is introduced. `checkScoreOutputLiteralsV2` skips only successfully verified exact compatibility forms and continues rejecting unknown signals and other rules.

`gate-outcomes.test.ts`: 68 tests across the three gates, including typed source/IR/provenance, consumer order/continuation, evidence-bound absence call, 54 field/shape mutations, duplicate ID at unauthorized path, missing fields and generic-GATE rejection. The prior output-types guard suite now accepts the approved three forms while retaining other negative cases.

## E-B2 - complete closed first-package static compiler

`validator.ts` implements validateConfigV2; only an authentic B1 candidate may enter. Only complete success issues an immutable opaque ValidatedRuntimeConfig, authenticated by a private issuance WeakSet. There is no partial/default handle and no scoring, application fallback, activation or remote I/O.

`package-contract.json` is the versioned closed schema for the first frozen package: required fields, node types, exact normative enum/policy/unit/bound/outcome literals, ordered row shapes and reference sets. It is a compiled representation of the pinned reviewed S/D/Y package, with the explicitly approved gate exception implemented separately. This compiler deliberately rejects unreviewed semantic/schema changes; extending a config requires a new reviewed contract/profile. It is not a general configuration migration API.

Validation does not accept solely on a digest match: it walks types/required/unknown fields and literal domains, verifies source identities, the exact 90-rule catalog/index and definitions, typed internal references, unsupported URL refs, DSL operator/arity/conflicting forms, exact numeric ranges plus exceptional branches, and coverage. All mutation fixtures use a separately pinned test identity, with original captured normative sources, so schema/semantic checks are actually exercised after B1 capture.

Typed IR emits operations, constants, selectors, calls, closed declarative records, sequences and gate compatibility nodes with original source pointers. Selector bindings distinguish source records, value/property projections, positional component-score producers and qualified propositions. Required named predicates become typed bindings tied to input schemas and S references; they are not free boolean API inputs. Runtime evidence/context/authority evaluation remains C1.

The complete package IR also contains non-rule conditional requirements and aggregate fields. Source-to-IR coverage checks reject omitted source clauses; gate replacements retain all replaced source paths. Graph extraction covers executable calls/predicates/producers, preconditions, typed external input families, derived inputs, required_when and aggregate-field dependencies. Metadata dependency_refs are archived separately and do not create evaluation-call cycles. Stage-under-evaluation is an explicit context input, not a dependency on the final evidence stage. Cycles fail closed; dependency order uses deterministic codepoint ties.

## E-MANIFEST - actual compilation output

`tests/scoring-v2/BINDING_MANIFEST.json` was exported from a successful validateConfigV2 call on the unchanged actual frozen package, using installed TypeScript to load only the static compiler modules in an isolated Node process. It contains package/profile identity, every source/binding/clause pointer, gate lowering, major coverage and dependency graph:

- Rules/binding entries: **90/90**, independently compared with Config Design section 21.1 IDs.
- Major-rule coverage: **53/53** entries from Config Design section 21.2; paths exist AND are emitted into package IR.
- Rule-definition source nodes covered: **3281**.
- Per-rule typed bindings: **294**; non-rule bindings: **41**.
- Graph: **297 nodes / 600 edges**, including external input nodes; deterministic dependency order has no cycles.
- Profile: config-compiler-v1; frozen-schema-1.0.0-compiler-v1; gate-outcome-compat-v1.
- Closed contract identity: SHA-256 of JSON representation `5bb25f26f12858d5deaeedd5611c3b1e03ae13ff87efbc46d4465df077e5187b`.
- Package config identity remains `70bf57faf5e3aec82a72406d757c91ae9201dacca20c5bdc7ed0bdbba899763e`.

The manifest describes static bindings/lowering and future rule cases. It is not evidence of C1/C2 execution or independent D runtime conformance.

## E-TEST - checks actually executed on this continuation

| Command | Result |
|---|---|
| `npm.cmd test -- tests/scoring-v2` | PASS: **6 files / 380 tests**, 2026-11-23 21:55:38 host runner time; later graph/projection additions are also covered by the final full suite |
| `npm.cmd run typecheck` | PASS, exit 0, after final compiler changes |
| `npm.cmd run lint` | PASS, exit 0, after final compiler changes |
| `npm.cmd test` | PASS: **24 files / 939 tests**, final run 2026-11-23 22:00:43 host runner time, 35.71 s; exit 0 |

B2 validator.test.ts has 135 tests: frozen acceptance/immutability/issuance, independent 90-ID manifest, each missing rule, deterministic output/permuted mappings, numeric representation, binding projections/schedule, closed fields/types/versions/axes, independent special/range coverage, units/enums/10-map regression, typed/unresolved/URL refs, DSL shape/arity, cycles vs metadata references, versioned evidence schema, disabled-check mutations and deterministic independent diagnostics. `mutations.ts` only creates in-memory packages; it never writes frozen sources.

An early test run had two mutation-fixture failures: string key "5" inserted a duplicate alongside bigint key 5. Fixtures now target 5n; actual changed F1/F3 enum values reach B2 and are rejected. No relaxation of B1 collision checks was made. The existing Vite config-loader warning remains non-failing.

Build/e2e and D runtime conformance were not run. No UI/API/storage/runtime integration was changed, and Engine/conformance/Integration/Activation remain outside authorization.

## Acceptance AC01-AC10 and statuses

| Criterion | Result | Evidence |
|---|---|---|
| AC01 baseline/eight B1 files preserved | PASS | Pre-edit backup; B1 implementation/tests unchanged, historical evidence retained below |
| AC02 exact AST key allowlist before object conversion | PASS, retained | Existing loader and score-key tests run in final full suite |
| AC03 duplicate/collision/unsupported forms fail-closed | PASS, retained | Existing B1 negative tests; no loader changes in this continuation |
| AC04 score-to-enum mappings 10/10 | PASS | Independent score-key table plus B2 changed-map rejection tests |
| AC05 frozen package B1 acceptance and unchanged identity | PASS | Actual frozen capture + successful B2 compilation |
| AC06 B2 schemas/IR/90 bindings/major coverage/graph | PASS for supported first package | E-B2/E-MANIFEST; 90/90, 53/53, all source clauses emitted |
| AC07 schema/DSL/reference/domain/cycle mutations | PASS | E-TEST; negative cases under independent test identities; no rejected config handle |
| AC08 approved technical clarifications documented | PASS | Runtime Design sections 5.1.1 and 6.1.1; approval scope remains narrow |
| AC09 mandatory quality gates | PASS | E-TEST and final whitespace checks |
| AC10 protected files/no Engine/integration/activation | PASS | Protected hashes and final Git scope; no scoring/evidence execution added |

**B1 PASS; B2 PASS; combined authorized B1/B2 scope PASS.** B-KEY-01 and B2-OUT-01 are closed for this implemented scope. This is not approval/freeze of the whole project or runtime conformance/activation. Remaining packages: C1 evidence/context kernel, C2 Engine, C3 replay/reuse, D independent runtime conformance, E integration and F activation, each requiring its own scope/authorization.

---

# Historical execution records ? retained, superseded statuses

The records below describe earlier attempts. Their OPEN/BLOCKED statuses and earlier test counts are historical; current closure and checks are above.

# B1 fix PASS / B2 BLOCKED — 2026-11-23

## Current execution baseline and authorization

- Repository `C:/Projects/registry-agent`; branch `feature/scoring-v2-baseline`; HEAD `5270e4af115c1b0b883efa6b074e0a4c07c45801`, unchanged before/after execution.
- Initial tree: exactly the eight expected untracked B1 files listed in the historical component table below; no tracked modifications. They are authorized baseline inputs, not unexpected changes.
- Owner supplied TARGETED ANALYSIS directly in this conversation: ten correct mappings, numeric AST key types, object-conversion collisions, no current collisions, quoting changes digest. No separate report is required. The investigation was not repeated; parser code and normative sources were checked only as necessary for implementation.
- Owner decision 2026-11-23 APPROVED: AST normalization of canonical integer keys 1..5 only in the F1/F3 maps. Explicit continuation authorizes implementation/tests and the narrow Runtime Design clarification; no frozen changes, Engine, integration, activation, commit or push.
- Original eight files plus Runtime Design copied before changes to `C:/Users/62E1~1/AppData/Local/Temp/registry-b1b2-approved-chamsyk4/`. The earlier baseline copy also remains at `C:/Users/62E1~1/AppData/Local/Temp/registry-b1b2-baseline-26b53b1a3caf456aa0b7988028993c4a/`.

## E-KEY — B-KEY-01 CLOSED for B1

`SCORING_RUNTIME_DESIGN_V2.md` §5.1.1 records only the approved technical exception. `loader.ts` `normalizeKeys` traverses original YAML AST pairs before constructing any JS mapping. It validates every map's string key uniqueness, rejects unsupported key types/spellings, and checks normalized numeric/string collisions in both orders before applying any AST changes. Only the two full pointers match the allowlist; no suffix/name-based permission.

Canonical plain integer tokens 1..5 decode as bigint under installed `yaml@2.9.1` core/intAsBigInt. `node_modules/yaml/dist/compose/resolve-block-map.js` preserves pairs; `schema/core/int.js` resolves via BigInt. The loader does not use parser object conversion. Permissive core spellings such as +1/01 are explicitly excluded by raw-token checks. Source raw tokens/ranges and normalization marker remain in capture; all original/canonical bytes and package digests remain unmodified. `loader-profile-v2` includes `score-key-v1`; numeric-profile-v1 is unchanged.

`tests/scoring-v2/score-keys.test.ts` contains 64 regression/negative cases: ten independent expected mappings, both allowlisted paths, canonical digits, 0/6/negative/plus/leading-zero/decimal/exponent/hex/octal/explicit-tag/bool/null/complex keys, duplicates, numeric/string and escape-decoded collisions, coercion ambiguity, wrong paths/ancestors and mixed unique string/numeric keys. Actual frozen loading and ten normalization locations are also checked in `loader.test.ts`. Existing pinning, source capture, immutability, limits and numeric tests are retained; only two obsolete frozen-rejection tests were replaced with frozen-success acceptance.

## E-OUT — B2-OUT-01 OPEN / BLOCKER

Required behavior: Runtime Design §6.2 (current line 197; baseline line 184) makes output mismatch LOAD_BLOCKING. Frozen YAML `methodology.type_catalog.primitives.score_or_null`, lines 55–58, requires integer 1..5 or null. Ordered table rows return their `then` expression; no implicit string/control-token coercion is authorized.

Actual frozen rules:

| Rule | Branch literal | Declared output | Source evidence |
|---|---|---|---|
| F1_REQUIREMENT_GATE_v2.0 | EVALUATE_REQUIRED | score_or_null | YAML 2226 / 2229 |
| F2_REQUIREMENT_GATE_v2.0 | EVALUATE_REQUIRED | score_or_null | YAML 2709 / 2712 |
| F3_REQUIREMENT_GATE_v2.0 | EVALUATE_REQUIRED | score_or_null | YAML 3659 / 3662 |

Paths are `/criteria/F{1,2,3}/rules/F{1,2,3}_REQUIREMENT_GATE_v2.0/definition/rows/1/then/literal`. These are new B2 output-type findings, not recurrence of B-KEY-01. The branch conditions are REQUIRED; the input domains allow REQUIRED. F5 separately declares `gate_result` at YAML 4401; it is not used as permission to widen the three declared score outputs.

`src/server/scoring-v2/output-types.ts` implements only a partial direct-literal score-output guard. It accepts authentic loader candidates, checks exact integer/null literals without coercion, emits sorted `DSL_OUTPUT_TYPE` diagnostics with source locations and rule IDs, and issues no validated handle. Other DSL forms and outputs are explicitly outside this guard. A clean guard report is not validation success.

`tests/scoring-v2/output-types.test.ts` (18 tests) reproduces exactly three frozen diagnostics and checks integer/null acceptance, mathematical integer 1.0, quoted numeric/bool/out-of-range/fraction/wire-object rejection, distinct gate_result handling and forged-candidate rejection. No evaluation/scoring is executed.

STOP applied under registry-core §B/§E and the task's explicit contradiction condition. Dependent B2 lowering/typed IR/binding manifests are not implemented or claimed. No frozen correction or implicit gate union was invented. Resume requires an owner-approved resolution defining whether/how EVALUATE_REQUIRED is an internal control outcome compatible with these declared types, including its consumption by gate_result and caller bindings, or explicit authorization for a controlled frozen correction with package implications. Current authorization covers only numeric keys and does not resolve this type conflict.

## Current changed files / diff scope

- Modified existing B1 inputs: `loader.ts`, `profile.ts`, `loader.test.ts`, this evidence file.
- Preserved existing B1 inputs without changes: `diagnostics.ts`, `numeric.ts`, `helpers.ts`, `numeric.test.ts`.
- Added: `output-types.ts`, `score-keys.test.ts`, `output-types.test.ts`.
- Tracked change: `SCORING_RUNTIME_DESIGN_V2.md`, exactly the §5.1.1 clarification (13 added lines).
- Frozen YAML/spec/config design, all tracked runtime v1.1 files and application contracts unchanged. No Git mutation, dependency change or activation.

## E-RUN — executed checks

All commands ran against the baseline above plus this working tree on 2026-11-23 using existing dependencies:

| Command | Result |
|---|---|
| `npm.cmd test -- tests/scoring-v2` | PASS: 4 files, 177 tests; final targeted run 19:32:20 host runner time |
| `npm.cmd run typecheck` | PASS, exit 0 |
| `npm.cmd run lint` | PASS, exit 0 |
| `npm.cmd test` | PASS: 22 files, 736 tests; final full run 19:33:07 host runner time; exit 0 |

The full suite includes existing v1.1 regressions. Native Vite config migration warning remains non-failing. An initial targeted run had two test expectations assuming YAML_KEY_TYPE for `!!float 1`; parser rejects that invalid tagged token earlier. The fixture now uses valid explicit float syntax `!!float 1.0` and confirms key rejection. Final tests all pass. No repeated testing after unchanged code is required.

Build/e2e and independent runtime conformance were not run: no application integration was modified and C1/C2/C3/D remain outside scope. Passing unit/quality gates does not imply B2 acceptance.

## Acceptance AC01–AC10

| Criterion | Status | Evidence |
|---|---|---|
| AC01 baseline/eight B1 files preserved | PASS | Git baseline and pre-edit copies; four unchanged inputs compared by hashes |
| AC02 AST-before-object exact allowlist | PASS | normalizeKeys implementation and E-KEY tests |
| AC03 duplicates/collisions/unsupported forms fail-closed | PASS | E-KEY negative cases; no candidate on rejection |
| AC04 mappings 10/10 | PASS for mapping regression | Independent expected F1/F3 table in score-keys.test.ts; S lines 406–410,426 and validation table; frozen Y 5042–5046/5261–5265 |
| AC05 frozen package B1 acceptance / identity | PASS | Actual frozen success, raw byte equality, canonical digest `70bf57faf5e3aec82a72406d757c91ae9201dacca20c5bdc7ed0bdbba899763e` |
| AC06 complete B2/IR/90 bindings/major coverage/graph | BLOCKED | B2-OUT-01; no complete compiler/manifest/graph delivered |
| AC07 complete B2 mutation/schema/DSL coverage | BLOCKED / PARTIAL | Direct literal output guard tests only; remaining phases not implemented |
| AC08 approved Runtime Design clarification | PASS | §5.1.1, narrow tracked diff |
| AC09 mandatory quality gates | PASS for delivered code | E-RUN; does not close AC06/07 |
| AC10 protected artifacts/no Engine/integration/activation | PASS | Git scope and protected hashes; no scoring calls |

Overall: **B1 PASS; B2 BLOCKED; combined B1/B2 BLOCKED**. Remaining dependencies are resolution of B2-OUT-01, completion of B2 schemas/typed IR/binding manifest90/90/major coverage/references/DSL/domains/cycles, then separately authorized C1/C2/C3, D conformance, E integration and F activation. No complete ValidatedRuntimeConfig is exported or produced.

---

# Historical evidence — previous execution, superseded statuses

The following 2026-11-22 record is retained for provenance. Its B-KEY-01 status and frozen rejection are historical; E-KEY above closes that loader conflict. Its test counts are historical and are not the current checks.

# B1/B2 implementation evidence — BLOCKED

## Baseline and authorization

- Repository: `C:/Projects/registry-agent`.
- Branch: `feature/scoring-v2-baseline`.
- HEAD: `5270e4af115c1b0b883efa6b074e0a4c07c45801`.
- Initial `git status --short`: empty. No tracked files changed; additions are confined to `src/server/scoring-v2/` and `tests/scoring-v2/`.
- User explicitly authorized IMPLEMENT and new automated tests, with no commit/push and no changes to v1.1, frozen artifacts or APPROVED design.
- Applied `.agents/skills/registry-core/SKILL.md` and `.agents/skills/registry-work-task/SKILL.md`. The previously prepared task is the work definition; explicit user instructions authorize execution.

## B-KEY-01 — incompatible YAML key representation

Status: **OPEN / BLOCKER** for B1 acceptance of the frozen package and all dependent B2 work.

Expected: `SCORING_RUNTIME_DESIGN_V2.md:125`, §5.1, states: “Mapping keys уникальны и строковые”. The loader uses YAML 1.2 core types, rejects non-string keys, and does not silently stringify them.

Actual: pinned `scoring_config_v2.0.yaml` has two maps with unquoted numeric YAML keys, ten keys in total:

| Rule | Definition field | Source lines | YAML key types |
|---|---|---|---|
| `DERIVE_F1_READINESS_v2.0` | `output_level_from_score` | 5041–5046 | integers 5, 4, 3, 2, 1 |
| `DERIVE_F3_VALIDATION_REQUIREMENT_v2.0` | `output_level_from_min_score` | 5260–5265 | integers 5, 4, 3, 2, 1 |

Observed with the installed `yaml@2.9.1`, `schema: core`, `version: 1.2`, `intAsBigInt: true`; these keys have scalar values of type `bigint`, not `string`. With ordinary integer decoding they are still numeric, not string keys.

The actual frozen package passes its independent digest/source pin checks but returns `YAML_KEY_TYPE`, with the first offending map's JSON pointer and line 5042. No candidate is issued. A separate test package quoting only the first map demonstrates the second rejection at line 5261. A fully quoted in-memory fixture works only under its own explicitly different test package identity; it fails `CONFIG_DIGEST` under the frozen identity.

No frozen bytes, source digests, APPROVED design, or runtime activation state were changed. Test transformations do not establish an approved correction. Scoring semantics are not declared missing; this is a representation conflict/interpretation requiring an explicit resolution.

STOP basis: `registry-core/SKILL.md` §E requires STOP when “не разрешён нормативный конфликт”; §B requires reporting exact sources/impact and stopping dependent work. Runtime design §§5.1–5.2 and §14 also require fail-closed rejection of unsupported format and prohibit partial/default loading.

Resume condition: explicitly resolve how these score-keyed maps meet §5.1. Possible controlled resolutions are authorization to quote the ten frozen keys and issue a new package identity, or an explicit approved clarification of key decoding with a versioned loader/schema policy. Neither resolution has been selected by this implementation. No methodological thresholds need changing. After resolution, re-pin the approved package as applicable, repeat B1 acceptance, then implement B2.

## Implemented components

| File | Responsibility |
|---|---|
| `src/server/scoring-v2/profile.ts` | Immutable approved numeric/loader limits, YAML parser/schema identity, independently pinned package/source digests |
| `src/server/scoring-v2/numeric.ts` | Exact decimal token capture/normalization, mathematical integer detection, exact bound comparison, rational conversion and canonical decimal/rational wire codecs; explicit upstream binary64 provenance |
| `src/server/scoring-v2/diagnostics.ts` | Typed diagnostic shape, deterministic phase/pointer/code/rule sorting, JSON pointer escaping |
| `src/server/scoring-v2/loader.ts` | Bounded single-descriptor local reads, UTF-8 capture, raw/canonical digests and archived bytes/source identities, iterative CST budget checks before recursive AST composition, strict decoding, immutable AST/value snapshots, authentic candidate issuance |
| `tests/scoring-v2/helpers.ts` | Explicit test identities, captured source fixtures; no frozen source writes |
| `tests/scoring-v2/loader.test.ts` | Positive test-package captures, frozen blocker regression, identity/mutation/format/resource/prototype/immutability/determinism/I/O tests |
| `tests/scoring-v2/numeric.test.ts` | Invalid tokens/types/wires, exact precision, technical boundaries, all 24 distinct frozen numeric endpoints ±1e-30, canonical round trips and binary64 capture |
| `tests/scoring-v2/EVIDENCE.md` | This evidence and remaining acceptance boundaries |

Keys and values have separate AST roles while retaining real JSON pointers. String-key uniqueness is checked with own-property lookup after decoding, avoiding the generic YAML parser's quadratic duplicate-key comparison. Raw numbers come from scalar text ranges, never from parsed JS number values. Mapping objects have null prototypes; snapshots and manifests are frozen and caller-owned bytes are copied. No Engine or v1.1 modules are imported.

The rational code is a transport/conversion codec for the approved profile, not the Engine arithmetic executor. Arithmetic execution and evaluation step accounting remain C1/C2. Snapshot/collection/trace limits belonging to those future interfaces have not been claimed as implemented here.

## Source identities

Canonical hashes were recomputed using strict UTF-8, no BOM, CRLF→LF, no trim. They match the baseline:

| Artifact | SHA-256 |
|---|---|
| `SCORING_ENGINE_SPEC_V2_DRAFT.md` | `0b8c52aca6ae3a8794c4d8cc394ead420beefe471140dc5687907c4359734787` |
| `SCORING_CONFIG_V2_DESIGN.md` | `14681d82c9e321a68929ffbe32c48611ee6b426ab652066b1b830f4d966320c6` |
| `scoring_config_v2.0.yaml` | `70bf57faf5e3aec82a72406d757c91ae9201dacca20c5bdc7ed0bdbba899763e` |
| `SCORING_RUNTIME_DESIGN_V2.md` | `6f2c019180ab855ac6c9945147f1f968433b5436465d1630cdb965d0eb7de929` |

The conceptual source's historical digest remains provenance, not a demand to reconstruct unavailable historical artifacts. Historical pre-freeze digests are not the current config identity.

## Validation

Executed on the baseline above plus the listed uncommitted additions, using installed Node v24.21.0 and existing dependencies. On this Windows host use `npm.cmd` because PowerShell execution policy blocks `npm.ps1`.

- `npm.cmd run typecheck`: PASS.
- `npm.cmd run lint`: PASS.
- `npm.cmd test`: PASS, **20 files / 655 tests**, final run 2026-11-22 13:16:46 host runner time. This includes 96 new B1 tests in two files.
- `git diff --check`: PASS. Individual new-file checks use `git -c core.autocrlf=false diff --no-index --check -- /dev/null <new-file>`: `--no-index` may return 1 for additions; whitespace diagnostics, not that normal difference status, determine failure. `-c` is command-local and changes no Git configuration.

The suite includes frozen-format rejection without any candidate, bad digests/sources, strict UTF-8, one-document requirement, aliases/merge/custom tags, non-string/duplicate keys, unsupported numeric tokens, no coercion, exact 9007199254740993, finite binary64 provenance, byte-identical wire serialization, reduced rational wire checks, token/mantissa/exponent/BigInt limits, YAML byte/depth/node limits exactly at and over the approved boundaries, missing/null distinction, prototype safety, captured AST locations, immutable independent captures and source permutation invariance. Only in-memory test packages are modified. Existing tests exercise v1.1 regression behavior.

The existing Vite configuration emits its native config loader migration warning; it does not fail tests. No dependency or tooling changes were made. Build/e2e and independent runtime conformance were not executed; no application integration changed.

## Acceptance and remaining dependencies

| Area | Status | Evidence / condition |
|---|---|---|
| Baseline, scope, no Git mutation | PASS | Branch/HEAD/status/diff, additions only |
| B1 loader/codec isolated tests | PASS | Automated test suite and exact profile/resource tests |
| B1 acceptance on the actual frozen package | BLOCKED | B-KEY-01; rejection is correct fail-closed behavior, not successful package acceptance |
| B2 Validator/compiler | BLOCKED / NOT IMPLEMENTED | Dependent on B1 package acceptance; stopped at the representation conflict |
| B2 closed schemas/typed references/DSL/domain checks | NOT VERIFIED | No validator is claimed or exported |
| B2 typed IR, binding manifest 90/90, major-rule coverage, evaluation graph/cycles | NOT IMPLEMENTED | Required follow-on B2 deliverables after B-KEY-01 resolution |
| C1/C2 Engine, C3 reuse/replay, D runtime conformance | OUTSIDE IMPLEMENTED SCOPE | Remain separate packages; codec tests do not close arithmetic/scoring/evidence acceptance |
| Integration/activation | NOT IMPLEMENTED / NOT AUTHORIZED | v1.1 remains ACTIVE, v2 FUTURE_NOT_ACTIVE |

Overall: **BLOCKED**, with useful isolated B1 components and passing automated checks. There is no validated runtime config, scoring result, activation, approval, freeze, commit or push produced by this work.
