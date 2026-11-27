# SCORING_RUNTIME_DESIGN_V2

## 1. Статус и границы

| Поле | Значение |
|---|---|
| Document version / date | 0.1 / 2026-11-22 |
| Document status | APPROVED |
| Delivery status | FULL REVIEW: PASS; blockers отсутствуют |
| Target | Methodology 2.0, frozen config 2.0.0 |
| Runtime v1.1 | ACTIVE; Slice 01/02 неизменны |
| Methodology v2 | FUTURE_NOT_ACTIVE |
| Implementation / conformance / activation | Не выполнялись данной DESIGN-задачей |
| Approval / freeze | APPROVED владельцем проекта 2026-11-22; FROZEN не присвоен |
| Approval basis | Независимый FULL REVIEW: PASS, blockers отсутствуют; явное решение владельца проекта APPROVED в DOC-SYNC задании от 2026-11-22 |

Документ предлагает техническую архитектуру, внутренние контракты и этапы реализации. Это не утверждённый публичный API и не разрешение реализации/активации. Scoring authority — S; representation authority — D/Y в пределах S. Новые критерии, шкалы, thresholds, proxy и правила подтверждения не вводятся.

Ссылки S/D/Y указывают нормативное основание; ADR обозначает предлагаемое техническое решение. Исторические статусы «YAML ещё не создан» в S/D читаются с учётом P/B. APPROVED D подтверждается B:33,484; исторический заголовок D:10 не отменяет последующее решение. Это временная последовательность, прямо установленная B:33.

## 2. Внутренняя постановка DESIGN

Постановка подготовлена перед созданием архитектуры; включена сюда без отдельного файла задания.

1. **TASK:** DESIGN — Scoring Runtime v2.
2. **CHAT:** текущее задание; новый чат не создаётся.
3. **EXECUTION MODE:** локальный Codex с Git checkout.
4. **MODEL:** доступная сильная reasoning-модель текущего сеанса.
5. **REASONING EFFORT:** High.
6. **WHY:** согласование DSL, eligibility, независимых осей и immutable snapshots при сохранении frozen v1.1.
7. **BASELINE:** C:/Projects/registry-agent; feature/scoring-v2-baseline; HEAD ad0907f; clean. Проверки: git branch --show-current, git rev-parse HEAD, git status --short.
8. **GOAL:** один SCORING_RUNTIME_DESIGN_V2.md, DRAFT / READY_FOR_REVIEW.
9. **SCOPE:** P/B/S/D/Y и необходимые v1.1 контракты/код; архитектура A–H и LLM_PROVIDER_AGNOSTIC.
10. **OUT OF SCOPE:** реализация, тестовые файлы, frozen artifacts/production/Slice01/02/Excel, commit/push/merge/checkout/reset/history, approval/freeze, registry-review.
11. **NORMATIVE SOURCES:** §3; обязательные skills registry-core/work-task. Прямое задание пользователя разрешает выполнение DESIGN после подготовки постановки.
12. **EXECUTION STEPS:** skills → baseline/existence/history → источники/status/digests → v1.1 boundaries → документ → scope/diff → отчёт/остановка.
13. **STOP CONDITIONS:** repo/Git недоступны; baseline не совпал; неожиданные изменения; отсутствующий источник или конфликт актуальных статусов. Нормативная неоднозначность блокирует зависимую реализацию и оформляется вопросом с evidence; не заполняется догадкой. Существующий target не перезаписывать автоматически.
14. **ACCEPTANCE CRITERIA:** AC-D01–09 в §15; PASS только для доказанных критериев данного scope, иначе BLOCKED с условием снятия.
15. **REQUIRED OUTPUT:** baseline, skills, источники, файлы, решения, контракты, blockers/questions/non-blockers, evidence, Git diff/status, readiness и NEXT ACTION.
16. **NEXT STEP:** независимый review; затем отдельно разрешённые implementation packages после принятого design. Сейчас registry-review не запускать.

Официальный Excel и его байты неизменны; parser читает cached values без пересчёта формул. Аналитика/evidence отдельно. Formal score считает только Rule Engine; Unknown=null, Inferred не подтверждён, Derived/proxy допустимы только по S. Оси раздельны, история и версии сохраняются.

## 3. Baseline и evidence index

Все строки относятся к checkout на полном HEAD ниже. Пути в таблице — от C:/Projects/registry-agent. Обязательные источники изучены непосредственно в репозитории; runtime v1.1 изучен в необходимом для совместимости объёме.

| ID | Путь | Редакция / применимость |
|---|---|---|
| P | PROJECT_CONTEXT.md | POST-SLICE 02 CONSOLIDATED; 7–37,234–257: current/future и порядок работ |
| B | MVP_PASSPORT_AND_BACKLOG.md | v1.1; 31–33,476–517: APPROVED D, frozen package, gates A–F |
| S | SCORING_ENGINE_SPEC_V2_DRAFT.md | v0.4 FROZEN; 7–29 статус, §§3–20 scoring authority |
| D | SCORING_CONFIG_V2_DESIGN.md | v0.1 APPROVED по B; §§2–19,21–22 representation/manifest |
| Y | scoring_config_v2.0.yaml | 5–40 metadata: FROZEN 2.0.0, source identities; runtime NOT_YET_COMPLETED |
| C02 | SLICE_02_CONTRACT_PACKAGE.md | contract1.0.1; §§7–13 действующий PRE-SCORE contract |
| A02 | SLICE_02_ACCEPTANCE_RECORD.md | 7–11 historical acceptance; implementation commit 0257430e87ec37bb560993fd2cab7490b133b513 |
| V1 | src/server/scoring/config.ts; conditions.ts; engine.ts | Фактическое исполнение 1.1, не authority v2 |
| I1 | src/server/service.ts; runtime.ts; store.ts; domain.ts | Фактические интеграция/хранение 1.1 |
| U1 | src/shared/contracts.ts; scoreContract.ts | Existing marker и защитная проверка PRE_SCORE/1.1 |
| PK | package.json | Node/TypeScript и yaml dependency; не решение обновления библиотек |

Baseline: branch feature/scoring-v2-baseline; HEAD ad0907f31c0f88897bd1335801122609bcc000d4; исходный git status --short пуст. Target отсутствовал; git log --all -- SCORING_RUNTIME_DESIGN_V2.md не обнаружил историю в доступных refs. Недоступные remotes не проверялись.

Нормативный SHA-256: UTF-8 без BOM, CRLF→LF, без trim/прочих преобразований. Проверено:

| Артефакт | LF SHA-256 |
|---|---|
| S | 0b8c52aca6ae3a8794c4d8cc394ead420beefe471140dc5687907c4359734787 |
| D | 14681d82c9e321a68929ffbe32c48611ee6b426ab652066b1b830f4d966320c6 |
| Y | 70bf57faf5e3aec82a72406d757c91ae9201dacca20c5bdc7ed0bdbba899763e |

Основания: P:240–244; Y:18–40; D:122. Y.metadata.reviewed_pre_freeze_sha256 — исторический digest до freeze; Y.validation_rules.load_checks.VERSIONS.requirements.frozen_digest — digest S, не текущий digest Y. Concept hash в Y сохраняется как provenance; отсутствующие исторические источники не реконструируются вместо S.

## 4. Runtime architecture

**ADR-01: отдельный server-only пакет v2.** Предлагаемая будущая область src/server/scoring-v2 и отдельные v2 contracts/domain; сейчас каталоги не создаются. src/server/scoring, service/domain/shared contracts остаются v1.1. Parser/mapping/источники могут переиспользоваться через явный adapter с requalification facts. Основание: P:31–37,244; S:1020–1024; B:510–515.

```mermaid
flowchart TD
    A["Frozen YAML + pinned identity"] --> L["Loader: bytes / syntax"]
    L --> V["Validator / compiler: schema / rules / bindings"]
    V --> C["Immutable ValidatedRuntimeConfig"]
    F["Versioned facts / evidence / policies / context"] --> I["Integration: capture input"]
    I --> N["Input validator / binder"]
    C --> E["Pure deterministic engine"]
    N --> E
    E --> R["Criteria + independent blockers"]
    R --> Q["Compatibility / aggregate / stage"]
    Q --> G["Result invariant validator"]
    G --> H["Integration: atomic immutable persistence"]
    H --> J["Explicit v2 read model / compatible pair"]
```

| Компонент | Ответственность | Запрет |
|---|---|---|
| Loader | Explicit local artifact, bytes/hash, canonical text/hash, AST/syntax diagnostics с locations | Scoring, auto methodology discovery, remote refs |
| Validator/compiler | Closed schema, versions, refs, DSL types, manifest, typed IR/dependency graph | Defaults, correction YAML, пропуск unknown clause |
| Assessment Binder | Envelope/types/versioned refs, evidence closure, binding к descriptors | Угадывать owner, подтверждать по одному status, выбирать лучший path/design |
| Engine | Gates, derivations, ownership, conditions, criteria, blockers, compatibility/aggregate/stage/trace | I/O, clock, random, LLM, изменение registry/confirmation |
| Result Validator | Input/config/result integrity, formula/cardinality/stage/closure invariants | Исправлять score или убирать blocker |
| Integration | Authorization, capture/time, attempts/idempotency, store/audit/publication/routing | Пересчитывать score, смешивать live facts/history |
| Conformance harness | Независимые S expectations, negative/boundary fixtures и отчёт identities | Подменять runtime PASS static YAML review |

Binder — логический модуль между integration и engine. Engine проверяет допустимость bindings; trusted eligible=true не заменяет evidence. Immutable readonly objects не разделяют mutable references вызывающего.

Предлагаемые внутренние контракты, не существующие exports:

- loadConfigV2(artifact, expectedPackage) → LoadedConfigCandidate | LoadFailure.
- validateConfigV2(candidate, supportedSchema, bindingCatalog) → ValidatedRuntimeConfig | ConfigFailure.
- bindAssessmentV2(request, config) → ImmutableBoundInput | RequestFailure; per-fact дефекты остаются diagnostics зависимых inputs.
- evaluateV2(config, immutableInput, reuseCandidates) → EvaluationResult | ExecutionFailure.
- validateResultV2(result, input, config) → PublishableResult | ResultFailure.
- publishV2(result, expectedAttemptAndRevision) → immutable snapshot refs | PublicationFailure.

Только validator создаёт opaque ValidatedRuntimeConfig; только result validation даёт PublishableResult.

## 5. Loading & validation

### 5.1. Capture и pin package

**ADR-02: pin → validate → compile.** Loader читает явно указанный immutable пакет, не выбирает «новейший». Ограниченное чтение bytes, строгий UTF-8, ровно один YAML document, duplicate keys/syntax checks. Для первого frozen-пакета aliases, merge keys и custom tags не нужны и отвергаются как неподдерживаемое представление. Лимиты bytes/depth/nodes фиксируются в versioned loader profile в package B1; это технические лимиты, не scoring thresholds.

Сохраняются исходные bytes/raw_sha256 и canonical_text_sha256 по §3. LF/CRLF допустимы при совпавшем canonical digest; raw hash различается. Иные изменения не получают прежнюю package identity. Expected Y digest задаётся отдельным pinned package manifest, а не самоподтверждением изменяемого YAML. Manifest и captured source identities архивируются. Capture исключает повторное чтение mutable файлов после проверки.

Schema-aware decoding: без string→number/bool, timestamp→Date, case normalization/defaults. Version — exact string; bool не number; NaN/Infinity запрещены. Literal null и отсутствующий selector различимы. Mapping keys уникальны и строковые; только own-property lookup без prototype traversal. PK подтверждает доступный yaml parser, но достаточность v2 schema проверяется будущими тестами, а не предполагается.

#### 5.1.1. score-key-v1 — owner clarification, 2026-11-23 (APPROVED)

The owner's FIX + IMPLEMENT B1/B2 decision of 2026-11-23 authorizes one exception to string mapping keys: canonical plain YAML integer tokens `1`, `2`, `3`, `4`, `5` at exactly these AST paths:

- `/derivations/rules/DERIVE_F1_READINESS_v2.0/definition/output_level_from_score`;
- `/derivations/rules/DERIVE_F3_VALIDATION_REQUIREMENT_v2.0/definition/output_level_from_min_score`.

Before constructing any JS mapping, validate all original AST pairs and uniqueness of their resulting string keys. Reject original duplicates and numeric/string collisions in either order, complex/bool/null keys and unsupported numeric spellings. Only after all key checks succeed may these integer AST scalars become string keys. This exception excludes `1.0`, `1e0`, `+1`, `01`, hex/octal and explicitly tagged numbers. Other maps remain string-key-only. Quoted string keys remain strings and must not collide with normalized keys. Capture retains original token/range and the normalization policy identity.

The supplied TARGETED ANALYSIS confirms all 10 score-to-enum pairs against frozen S/Y: F1 `5 READY`, `4 MINOR_PREPARATION`, `3 MODERATE_PREPARATION`, `2 MAJOR_PREPARATION`, `1 UNUSABLE`; F3 `5 NONE`, `4 CONFIRMATORY_TEST`, `3 BOUNDED_POC`, `2 CRITICAL_POC`, `1 R_AND_D`. B2 must preserve these exact tables.

Frozen YAML bytes, canonical digest and package identity are unchanged. The technical loader identity advances to `loader-profile-v2` with `score-key-v1`; numeric-profile-v1 is unchanged. Approval applies only to this clarification, not implementation/conformance or activation. Runtime v1.1 remains ACTIVE and Methodology v2 FUTURE_NOT_ACTIVE.

### 5.2. Статические фазы

Diagnostics сортируются phase→JSON pointer→code→rule_id. Независимые ошибки собираются; dependent checks invalid subtree прекращаются. Частично валидный config не публикуется.

| Фаза | Обязательная проверка |
|---|---|
| Structure | Ровно15 top-level keys Y:6625–6639; required/conditional fields/types; closed enums; unknown fields запрещены |
| Identities | methodology2.0/config2.0.0/schema1.0.0/evidence2.0.0/confirmation2.0.0; S0.4/D0.1, pinned hashes; future state не activation |
| Catalog | Ровно10 criteria, 5/25 на ось; ровно90 unique rules, index↔single canonical definition; kind/output/axis |
| References | Каждый internal pointer в один target нужного типа; external records требуют typed versioned schema; URL не загружается |
| DSL | Operator/arity/shape/types, selectors/bindings/predicates, conditional fields/outcomes; §6 |
| Semantics | Exact enums/ranges/units, coverage domain+special branches, overlap/gaps/boundaries; evidence/owner/selection/blocker/aggregation/stage/reuse |
| Dependencies | Rule/predicate/producer calls, local expressions, selectors/conditional requirements и external inputs; вычислительные cycles запрещены |
| Coverage | Все90 IDs D §21.1 и major rules §21.2 имеют lowering/binding/future cases; missing handler не null |

Authority: D:664–710; Y:6609–6954. Digest match необходим, но не заменяет schema/DSL checks. Mutational tests вызывают эти проверки с отдельной тестовой package identity: валидатор не может состоять из одного hash comparison.

Fail-closed: rejected config не даёт handle и не вычисляет ни один criterion. V2 error не превращает запрос в v1.1 calculation. Независимый v1.1 продолжает работу. Новый v2 пакет может заменить старый лишь целиком после validation и только в явно выбранном v2 окружении; старый архивируется для replay, отказ нового виден.

## 6. DSL и deterministic engine kernel

### 6.1. Typed IR, lowering и bindings

**ADR-03: ограниченный typed IR interpreter.** Нет eval/SQL/JS/prompt expressions. YAML использует op/args, operator/inputs/operands, rule_ref/bindings, predicate_ref, record/formula и предметные declarative clauses. Compiler распознаёт закрытые формы frozen schema1.0.0, сохраняя YAML pointer и spec ref. Одного switch по operator недостаточно: F2 interaction_branches и aggregation.common_formula требуют собственного schedule/bindings.

Binding catalog — обязательный будущий технический артефакт: для каждого selector/named predicate указывает typed input ref, producer либо qualified proposition, mandatory/conditional scope, dependencies, outcome и S/Y origin. Покрытие90/90 обязательно. Unknown имя блокирует config; известный descriptor с отсутствующим фактическим record даёт dependent Unknown/null. Английское имя predicate не является определением его смысла.

- predicate_ref исполняет target.expression с target.type; не presence-check и не truthiness строки.
- Wrapper fact, .value и collection имеют разные типы; local_input_types/producer refs обязательны.
- Explicit bindings проверяются по callee schema; bindings:{} допускает только declared inherited context, не глобальный поиск.
- Root selector=current_rule_input, item/bind — scoped collection item. Позиционные selectors только declared ordered collection, например F2 component_scores.0–3.
- Domain predicates требуют qualified eligible evidence. Internal summaries — только композиция предписанных predicates/rules; произвольный boolean API/LLM их не заменяет.
- Graph извлекается из всех executable clauses даже при dependency_refs=[]; metadata reference не является рекурсивным evaluation call. Циклы проверяются по evaluation edges.
- Deterministic topological order: tie-break canonical pointer/typed record identity. Memoization только по exact input/context/config.
- Если meaning clause нормативно не определён, NORMATIVE_GAP блокирует зависимый package до решения владельца. Frozen YAML/spec не исправляются в implementation ради удобства.

Основания: Y:68–198,589–620; D:53–59,629–658.

### 6.1.1. gate-outcome-compat-v1 - owner clarification, 2026-11-23 (APPROVED)

The owner's explicit continuation decision authorizes limited compatibility lowering only for `/criteria/F1/rules/F1_REQUIREMENT_GATE_v2.0`, `/criteria/F2/rules/F2_REQUIREMENT_GATE_v2.0`, and `/criteria/F3/rules/F3_REQUIREMENT_GATE_v2.0`. This resolves B2-OUT-01 at the representation-contract level; implementation/test acceptance remains separate. It does not grant new approval/freeze to the entire document or alter frozen scoring semantics.

The compiler must verify the complete exact source rule: rule ID/path/kind, S references, input refs, empty preconditions, ordered two-row table, each status selector/literal, inherited empty bindings to the same criterion's CONFIRMED_NOT_REQUIRED rule, exact EVALUATE_REQUIRED continuation token, explicit otherwise null, source output.type=score_or_null and absence dependency. Missing/extra/altered fields, unknown signals, unauthorized paths or other GATE rules fail closed.

Effective internal type: `ABSENCE_SCORE_5 | CONTINUE_REQUIRED | INSUFFICIENT`, identified as `gate-outcome-compat-v1`. Source `output.type`, full source bytes/digest, pointers and S refs remain archived alongside the effective IR type and lowering identity. Frozen YAML and package identity are unchanged; no global widening of score_or_null or generic string/numeric coercion is allowed.

The absence branch still calls its referenced absence rule: only its validated 5 becomes ABSENCE_SCORE_5; null becomes INSUFFICIENT; any other result fails closed. Lowering does not assert evidence/eligibility itself. REQUIRED becomes CONTINUE_REQUIRED and otherwise null becomes INSUFFICIENT. CONTINUE_REQUIRED is not a score, minimum, numeric zero, null, or proof of absence.

At the existing F1/F2/F3 root consumer sites, `is_null(gate_result)` lowers to an INSUFFICIENT variant test, and `eq(gate_result,5)` to an ABSENCE_SCORE_5 variant test. These are typed discriminant checks, not incompatible scalar comparisons. CONTINUE_REQUIRED matches neither and proceeds through the original remaining ordered rows, mandatory-input/unknown/conflict/criticality/completeness checks and component rules. All source row order is retained, including F1's conflict row before its absence-score return. Root criterion output remains score_or_null.

B2 emits static IR and the binding/evaluation schedule only. Runtime evidence evaluation/scoring stays in separately authorized C1/C2; conformance, integration and activation are not performed by this clarification. Regression and negative tests must establish exact allowlist/shape, all three outcomes, guarded absence handling, source provenance, consumer tests/order, and fail-closed behavior outside the exception.

### 6.1.2. confirmation-eligibility-outcome-v1 — уточнение владельца от 2026-11-23 (APPROVED)

Для `/confirmation_policy/rules/CONFIRMATION_ELIGIBILITY_v2.0` разрешено точечное преобразование только на выходе правила: `TRUE → true`, `FALSE → false`, `UNKNOWN → false`. В выбранных ветках `HUMAN_CONFIRMATION` и `AUTHORITATIVE_SOURCE_ATTESTATION` оператор `all` сохраняет трёхзначную семантику §6.2. К моменту свёртки каждый обязательный предикат представлен отдельным результатом, включая `UNKNOWN` при недостаточном основании.

Trace сохраняет исходную truth, basis и выбранную ветку, результаты предикатов, причины, ссылки на использованное evidence, YAML pointers и spec refs. Возвращаемый `false` означает недопуск. Он не является опровержением proposition. Преобразование не применяется к другим правилам или операндам.

Общий статус документа и frozen package не меняются. Уточнение не означает приёмку C1, runtime conformance или активацию.

### 6.1.3. Human branch role groups — решение по делегированию владельца

В режиме AUTHORITATIVE_SOURCE_OR_ROLE при выбранном HUMAN_CONFIRMATION должны быть удовлетворены все объявленные role_groups. Внутри каждой группы достаточно одной допустимой роли с отдельным eligible binding. При distinct_actor_required=true нужны разные акторы, при false один актор может покрыть несколько групп через отдельные bindings. Если допуск обязательного подтверждения не доказан, policy gate не даёт положительного результата и сохраняет исходные причины. Source branch проверяется по своим условиям. Общий approval/freeze и frozen package не меняются.

### 6.1.4. F1 critical analysis relevance — owner clarification, 2026-11-26 (APPROVED)

The versioned relevance qualification is bound to the current hypothesis, assessment scope, required universe, criticality, availability, owner and substitute/remediation review evidence. Its proposition, confirmation, qualification, evidence and context versions are retained in trace. The projections context.critical_analysis_can_affect_result, critical_analysis_unknown_can_change_result and critical_analysis_complete are computed from that same qualified closure. UNKNOWN relevance does not remove a potentially mandatory review.

critical_analysis_complete is TRUE only when the required analysis and reviews are proved complete; unsupported completeness is UNKNOWN. critical_analysis_unknown_can_change_result is TRUE when unresolved criticality, availability or substitutes can affect the branch; unestablished relevance remains UNKNOWN. Confirmed viable substitute prevents the no-substitute predicate for its own need and leaves the other mandatory needs in scope.

Affecting conflict and mandatory unknowns precede the critical override. An incomplete review cannot become complete because a known component minimum is 1. All applicable reasons and original UNKNOWN values remain in trace. This clarification does not change frozen methodology, the frozen YAML, or the document's general approval/freeze status.

### 6.2. Truth/null/conditions

| Конструкция | Семантика |
|---|---|
| and/all | Есть FALSE→FALSE; все TRUE→TRUE; иначе UNKNOWN |
| or/any | Есть TRUE→TRUE; все FALSE→FALSE; иначе UNKNOWN |
| not | TRUE↔FALSE; UNKNOWN сохраняется |
| eq/ne/le/gt/ge/in | Совместимые typed operands; Unknown→UNKNOWN; нет coercion/truthiness |
| is_null/is_numeric | Structural checks по operator contract; null не0, numeric score integer1..5 |
| ordered table | Только TRUE выбирает branch; declared first-true order; UNKNOWN не domain FALSE; explicit otherwise/null |
| when/condition | UNKNOWN не выбирает branch и не опровергает domain proposition |
| required_when | UNKNOWN не освобождает от потенциально обязательного input |
| all_eligible | Boolean descriptor/type/policy/purpose check; false не domain refutation |
| filter | Только TRUE включает item; UNKNOWN сохраняется как unresolved dependency, не уменьшает обязательный universe |
| strict_min | Полный непустой required set→min; mandatory Unknown/conflict/invalid→null даже при известной1; empty не5 |
| min/max/sum/count | Typed collection/domain и empty behavior своего rule; V5 available max не mandatory strict_min |

Truth enum отличается от boolean и fact status Unknown. Boolean→truth только по Y.predicate_value_conversion; eligibility false не FALSE blocker predicate. Empty quantification требует explicit completeness contract. Common score strict_min принимает leaves1..5; F1 group_percentages min имеет percent domain собственного expression и не вызывается как score-domain COMMON_STRICT_MIN.

Malformed node, неизвестный operator/selector/ref, conflicting AST forms, output mismatch/cycle — LOAD_BLOCKING. Ordered overlap допустим лишь с заданным нормативным порядком; неупорядоченная ambiguity отвергается. Rows нельзя сортировать глобально. Независимые ограничения дают min по rule; conflicting values одной proposition дают null, не minimum. Authority: S:213–233,276–300; Y:99–198; D:679,692.

### 6.3. Числовая модель

**ADR-04: exact decimal inputs и rational intermediates.** Input codec сохраняет canonical decimal token и declared integer/number; не округляет. Multiply/divide/coverage и сравнения thresholds выполняются точно, без epsilon/clamp. Если upstream уже передал binary64, capture фиксирует его однозначный decimal representation; утраченную upstream точность engine не восстанавливает.

Промежуточные rationals сериализуются normalized numerator/denominator в trace. Это representation, не новый scoring input и не разрешение fractional V1. Итоговые scores/counts/sums/ranges — integers; coverage=known_count/5 имеет точный decimal token. Presentation formatting не возвращается в scoring. Numeric profile/resource limits входят в engine identity; превышение даёт execution failure, не предполагаемый score.

Основания: S:304–318,370–383; D:41–51,674–675. Выбор codec утверждён владельцем в numeric-profile-v1 (§6.4); boundary/round-trip tests остаются обязательной проверкой реализации. ADR задаёт способ соблюдения no-rounding, а не новые thresholds.

### 6.4. numeric-profile-v1 — утверждённое решение OQ-T01

**OQ-T01: CLOSED — DESIGN ONLY.** Основание: явное утверждение владельцем проекта предложенного numeric-profile-v1 в текущем DOC-SYNC задании. Runtime tests / runtime conformance: **NOT_YET_COMPLETED**. Версия документа 0.1 и статус APPROVED сохраняются; FROZEN не присваивается. Это конкретизация ADR-04 без изменения архитектуры, scoring rules, thresholds, evidence или units. Реализация B1/B2 данным решением не выполняется.

Выбран Decimal codec → rational IR на native BigInt без сторонней arithmetic-библиотеки. Binary64 с epsilon не обеспечивает точные нормативные сравнения; decimal с фиксированной precision требует округления периодических дробей и потому не заменяет rational IR.

**Decimal codec.** Грамматика входного numeric token: `-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?`. Разбор знака, цифр и exponent непосредственно из токена без промежуточного Number/parseFloat. Представление: coefficient:bigint × 10^exponent10. Конечные нули coefficient удаляются с увеличением exponent; ноль, включая -0, нормализуется в (0,0). Canonical token: coefficient с `e<exponent>`, если exponent ненулевой. Примеры: 1.20→12e-1, 100→1e2, 0.10→1e-1. Raw token сохраняется отдельно для provenance. Integer проверяется по математической целочисленности: 1.0 целое, 1.5 нет.

YAML numeric values читаются из AST scalar source/range исходного текста, не из готового JS-number Scalar.value. Quoted numeric string, bool, NaN/Infinity, hex/octal не coercятся в scoring number. Для уже существующего upstream binary64: capture конечного значения через shortest-round-trip decimal token с provenance binary64_capture; утраченная upstream точность не восстанавливается, 0.1+0.2 остаётся 0.30000000000000004. Новые exact interfaces передают исходные decimal tokens.

**Rational IR.** Пара n:bigint/d:bigint, d>0, gcd(abs(n),d)=1; zero=0/1. Decimal переводится точно. Add/subtract/multiply/divide, comparisons, min/max/sum выполняются точно, с сокращением общих множителей перед умножением; epsilon/rounding/clamp отсутствуют. Count — целое. Strict_min сохраняет approved completeness/null semantics. Нулевой denominator REQUIRED coverage даёт нормативный F1=null с причиной; иное непредусмотренное division-by-zero в плане — execution/invariant failure, не Infinity. Numeric kernel не обходит типы, evidence или units.

**Wire boundaries.** Decimal: `{"kind":"decimal","token":"12e-1"}`; rational: `{"kind":"rational","numerator":"100","denominator":"3"}`. Это явные transport codecs declared numeric fields, не разрешение строк вместо number. Обычный fact value "1.2" не numeric input. Rational разрешён для внутренних Derived results/snapshots/trace, не для ввода "1/3" как raw fact и не для обхода зарегистрированных derivations. BigInt напрямую не сериализуется; numerator/denominator — canonical integer strings с проверкой знака, denominator, сокращённости и лимитов. Scores/counts/axis sums/ranges допускают JSON integers; coverage использует exact decimal codec. Display rounding не возвращается в scoring/hash.

**Технические лимиты первого профиля:**

| Объект | Лимит |
|---|---:|
| Numeric input token | 256 ASCII bytes |
| Mantissa до нормализации | 128 цифр |
| Исходный и нормализованный exponent | −1024..+1024 |
| Numerator, denominator и временные BigInt | каждый 16 384 bits |
| YAML config | 1 MiB; depth64; 50 000 AST nodes |
| Input snapshot | 16 MiB; depth64; 100 000 nodes |
| Одна collection | 10 000 items |
| Evaluation | 1 000 000 шагов |
| Structured trace | 64 MiB |

Шаг — каждый IR-node visit, collection-item visit и итерация GCD. Размер BigInt проверяется до выделения потенциально превышающего лимит результата. Порядок обхода и счётчики фиксируются профилем. Эти ограничения технические, не новые domain limits процесса. Превышение при config loading — load-blocking resource diagnostic; при capture/evaluation — explicit failure попытки без normal result publication. Ни score, ни process-null, ни rounding/clamp не подставляются. Profile/limits входят в identities snapshot/replay; изменение лимитов требует новой profile identity. Wall-clock timeout может остановить worker как operational failure и не выбирает scoring outcome.

**Будущие обязательные boundary/round-trip tests:** decode(encode(x))=x и byte-identical повторная canonical serialization; 1.20/12e-1/0.120e1 дают одно число с сохранением raw provenance; exact token 9007199254740993 не меняется; 1/3×100=100/3 без approximation. Проверяются все frozen boundaries и threshold±1e-30; V1 zero/fraction, V2 zero и 2.5×4=10; bool/string/NaN/Infinity/malformed exponent rejection; каждый resource limit ровно на границе и на единицу выше без score/null при превышении; binary64_capture replay; identical invocation и independent collection permutation invariance. Это требования к реализации, не выполненные тесты.

**Влияние на B1/B2 и PASS/BLOCKED:** design choice утверждён, OQ-T01 закрыт только на уровне design. B1 отвечает за exact YAML capture/codec/parser limits и round-trip tests; B2 — exact types/domains/bounds, numeric bindings и отсутствие обхода schema/evidence через wire codec. Arithmetic execution проверяется далее в C1/engine; runtime conformance — отдельный gate. B1/B2 PASS требуют соответствующих реализованных checks/tests; BLOCKED при потере токена без explicit binary64_capture, silent rounding/coercion, неразрешённой normative branch либо resource failure, замаскированном как scoring outcome. Approval профиля не означает implementation или production activation.

## 7. Runtime contracts

Структуры ниже — предлагаемые внутренние logical contracts v2, не существующие TypeScript exports/API. Все поля обязательны, кроме явно conditional/optional. Nested record families следуют Y.type_catalog и criterion descriptors; closed runtime schemas и contract tests — отдельный результат implementation.

### 7.1. Примитивы и config contracts

- Id/Version: непустая exact string. TypedRef={record_type,id,version}; content_hash обязателен для content-addressed immutable artifacts.
- Timestamp: валидный ISO8601 с timezone. Score=integer1..5|null. Unknown value=null плюс status/reasons; missing ref отличается от unknown value.
- VersionSet: methodology_version, config_version, config_schema_version, evidence_policy_version, confirmation_policy_version, engine_version, input_contract_version, result_contract_version, numeric_profile_version, binding_catalog_version, canonicalization_version. Source document versions/hashes — отдельные identities.
- LoadedConfigCandidate: source_locator, raw_bytes_ref/hash, canonical_text_ref/hash, parser_profile, AST/source locations.
- ValidatedRuntimeConfig: относящиеся к config/compiler поля VersionSet, package identity, typed definitions/index90/IR/dependency graph, binding catalog identity, source manifest и validation report.
- Diagnostic: code, category, phase, path, rule_id conditional, record_ref conditional, affected_result_refs[], message, evidence_refs[], typed safe details. Path — JSON pointer; YAML line/column conditional.

Предлагаемые namespaces первой реализации: registry.scoring-v2.input.v1 и registry.scoring-v2.result.v1. Это design proposals. Actual engine build/version назначается существующему артефакту, а не фиктивному engine2.0.0 в историческом snapshot. Breaking contract change требует новой identity; изменение scoring semantics требует нормативного решения и новых соответствующих package identities, а не одного DTO marker.

### 7.2. EvaluationRequest и immutable inputs

EvaluationRequest — discriminated union:

| Mode | Context и результат |
|---|---|
| SCREENING | Process/primary AnalysisUnit, eligible PROCESS origin, ProcessValueBaseline; только V1/V2+triage → ScreeningResult |
| VALUE | ProcessValueBaseline → AxisSnapshot VALUE (V1–V5); гипотеза не требуется |
| FEASIBILITY | Существующие Hypothesis+AssessmentScope → AxisSnapshot FEASIBILITY (F1–F5) |

Общие поля: request_id, mode, context_ref, input_snapshot_ref, expected_versions, assessment_time, calculation_time, proposed_snapshot_identity, reuse_candidate_refs[]. Integration фиксирует ID/time до pure evaluation. Пользователь не передаёт score/blocker status/evidence_stage.

Отсутствие Hypothesis/Scope: подготовительная integration операция возвращает ASSESSMENT_NOT_CREATED, без FEASIBILITY snapshot. Невалидный FEASIBILITY request без identities отвергается до engine. Если assessment существует, но его обязательная деталь неизвестна, null только затронутым criteria (S:69,988; Y:646–651).

ImmutableInputSnapshot:

| Группа | Содержание и ограничения |
|---|---|
| Identity | input_snapshot_id/version, process_id, primary_analysis_unit_id, mode, VersionSet, canonical payload hash |
| Context | VALUE baseline ref/period/scope/population/case unit/fact snapshot; F hypothesis/version, scope/version, process context, included/excluded actions/stages/cases |
| Facts/propositions | id/version/value/type/unit/status, source_type/ref/version, proposition ref, period/population/case_unit/currentness basis, evidence/qualification refs; Confirmed требует confirmation ref |
| Derived | rule_id/version, input fact/evidence versions, полная dependency closure; только разрешённые producers |
| Authority | ConfirmationPolicy, capability evidence, ActorRoleBinding/authority basis, AuthoritativeSource/exact attestation; qualification records отдельно |
| Structure | Collections/completeness/evidence полноты, criticality, atomic causes/owners/residuals, selected plans/paths/components, bounded alternatives reviews |
| F5 definition | Fixed effect set/version/roles/completeness, selected designs/indicators/source roles, measurement specs, baseline/exposure |
| Concerns | Conflicts/evidence-based dispositions, risks и assessment issues; исходные facts сохраняются |
| Registry conditional | RegistryVersion/SourceRow/SourceCell, mapping/fingerprint versions, original file checksum |
| Capture | Fixed assessment_time, capture/calculation times из envelope, immutable referenced contents/digests; нет mutable latest refs |

Одного facts[].value/status недостаточно для replay. Один typed id/version с разным содержимым делает envelope непроверяемым → RequestFailure. Missing/unconfirmed/invalid отдельный fact либо unresolved evidence ref → dependent null/UNKNOWN с диагностикой, не config failure. Повреждённый snapshot, неверная contract/methodology/package identity или mode → RequestFailure без scoring publication.

Source type calculated не означает Derived автоматически. Inferred candidates можно сохранять для audit/exclusion trace, но не использовать formal. Переданный Derived проверяется по producer/closure; несовпадение с детерминированным producer не принимается как доверенный input.

### 7.3. Результаты и trace

CriterionResult: criterion_id, root_rule_id, score, reasons[], missing_inputs[], used_fact_refs[], rejected_input_refs с причинами, conflict_refs[], concern_refs[], component_results[], trace_ref, dependency_closure_ref/hash, result_origin=RECALCULATED|REUSED. Для REUSED обязательны source axis snapshot ref и concrete criterion result ref/hash. Null result также имеет provenance/closure.

TraceNode: stable node identity, YAML pointer/S refs, rule_id, context/version, typed input values/units/record versions, eligibility branch/outcomes, included/excluded elements и причины, condition truth, выбранная row/otherwise, arithmetic/mapping output, весь minimum set и ties, reasons/dependency edges. Missing input записывается по descriptor/name без synthetic evidence. Free-text explanation строится из trace и не участвует в semantic digest.

BlockerInstance: identity(type,subject_type/id,hypothesis_version,scope_id/version), owner, predicates[{id,truth,evidence_refs,reasons}], alternative_review_ref, status=CONFIRMED|CONFIRMED_ABSENT|UNKNOWN, trace_ref, context/versions. Возвращаются все оценённые instances, включая UNKNOWN/ABSENT; пустой confirmed list не доказывает отсутствие всех blockers. Subjects происходят из versioned assessment universe; его неполнота видна.

AxisSnapshot: snapshot_id/version, axis, process/primary unit, context/input refs, VersionSet/package hashes, assessment_time/calculated_at, ровно5 CriterionResult, intra_axis_compatibility, aggregate|null, evidence_stage|null, FEASIBILITY blocker instances, risks/conflicts/assessment issues, trace/provenance refs, semantic_result_hash.

Aggregate только при COMPATIBLE: known_count/unknown_count integer0..5, known_sum integer0..25, coverage fraction[0,1], range_min/max integer5..25, full_score integer5..25|null. Non-COMPATIBLE→aggregate=null+reason refs, без normal known_sum/range смешанных contexts; isolated criterion diagnostics сохраняются.

Evidence stage=VERIFIED_SCORE|INTERVIEW_SCORE|PRE_SCORE|null; null означает отсутствие допустимой basis, не новую stage. Low scores/blocker совместимы с VERIFIED при остальных gates.

PairCompatibilityResult: pair_id, value_snapshot_ref, feasibility_snapshot_ref, process-context qualification refs, status=COMPATIBLE|REVALIDATION_REQUIRED|INCOMPATIBLE|UNKNOWN, reasons[], trace_ref. Не копирует criteria, не создаёт /50 и не уничтожает отдельно валидные оси.

ScreeningResult: identity/context/versions/input ref, V1/V2 results/trace, triage=Priority A|Priority B|Insufficient Data|OTHER, warnings. Не VALUE AxisSnapshot и не пять фиктивных null.

Основания: S:817–835,849–879,982–1024; D:584–660; Y.aggregation/evidence_stages/compatibility/dependency_rules.

### 7.4. Failure semantics и result validation

| Category | Примеры proposed codes | Последствие |
|---|---|---|
| LOAD/CONFIG | CONFIG_IO, YAML_SYNTAX, DUPLICATE_KEY, PACKAGE_IDENTITY_MISMATCH, SCHEMA_INVALID, DSL_UNSUPPORTED, REF_UNRESOLVED, DEPENDENCY_CYCLE, NORMATIVE_GAP | Нет config handle, нет scoring |
| REQUEST | INPUT_ENVELOPE_INVALID, INPUT_VERSION_MISMATCH, SNAPSHOT_INTEGRITY_FAILURE, ASSESSMENT_NOT_CREATED | Нет axis publication; причина вызывающему |
| ASSESSMENT | MISSING_REQUIRED_INPUT, UNKNOWN_INPUT, UNCONFIRMED_INPUT, INVALID_INPUT, INELIGIBLE_EVIDENCE, INSUFFICIENT_EVIDENCE, CONTEXT_UNDEFINED/MISMATCH, UNRESOLVED_SCORING_CONFLICT | Dependent criterion null / predicate UNKNOWN по S; не отказ всей оценки |
| RESULT | RESULT_INVARIANT_FAILURE, BLOCKER_SCORE_INCONSISTENCY | Diagnostic evaluation сохраняется для разбора; не valid AVAILABLE/VERIFIED; no overwrite |
| EXECUTION/STORAGE | EXECUTION_LIMIT_EXCEEDED, INTERNAL_EXECUTION_FAILURE, PUBLICATION_CONFLICT, PERSISTENCE_FAILURE | Failed attempt без нового active result; retry только по policy/idempotency |

Это proposed contract vocabulary, не новые scoring/domain states. Все причины сохраняются stable ordered set без неутверждённого приоритета главной. Eligibility failure не domain refutation. Safe user message не раскрывает произвольный источник/локальный путь; restricted audit сохраняет evidence.

Result Validator проверяет cardinality5/unique IDs/axis, score types, aggregate formula, compatibility, stage derivation, exact versions/input/config, closure/source refs, blocker subject/context consistency. CONFIRMED blocker + score2..5 того же subject/context требует dependency review. Выбрана строгая публикационная граница: diagnostic artifact сохраняется, normal valid result не активируется до устранения inconsistency; score/blocker не исправляется автоматически (S:875; D:698–704).

## 8. Исполнение утверждённых rules

### 8.1. Общий schedule

Capture → envelope validation → typed binding → context/gate → applicability/criticality/owner → completeness/eligibility/conflicts → разрешённые special branches → derivations/mappings → strict_min → независимые blockers/risks → compatibility → aggregate → evidence stage → trace/result validation → atomic publication.

Schedule следует dependencies и не стирает остальные missing/conflict reasons при early branch. Blockers не зависят от завершённого numeric criterion. Engine не делает NLP decomposition и не подтверждает экспертную classification — это versioned input с evidence rubric. Authority: S §§5–9,16–19; D §§5–7,18.

### 8.2. Confirmation, applicability и ownership

HUMAN_CONFIRMATION: capability CONFIRM, verified authority basis, binding active at confirmation time, scope match, policy. AUTHORITATIVE_SOURCE_ATTESTATION: admissible source/authority/domain/current/effective version/scope, exact attestation, policy; universal human binding содержания source запрещён. Предметная context qualification требует отдельного competent qualifier с собственными human gates.

Normal input=APPLIES+VALID_FOR_CONTEXT. Explicit exclusion=CONFIRMED_NOT_APPLICABLE+VALID_FOR_CONTEXT только allowlist: F1 readiness dimension, F3 comparability dimension, F4 domain. Нет N/A всего criterion/default5/изменения /25. OPTIONAL/unselected/SECONDARY_CONTEXT подчиняются своим selection/criticality rules. Conflicting qualification исключение запрещает.

REVOKED после законного confirmation запрещает новые confirmations, сохраняя audit-valid history. INVALIDATED at-confirmation authority вызывает revalidation всей closure, включая qualifier bindings. Concrete policies/authority — данные, не universal grants.

Одна atomic adverse cause → один primary owner; foreign consequence видима без duplicate penalty. После filtering собственное mandatory evidence всё ещё обязательно. Compound/residual не декомпозируются догадкой; неизвестность owner/residual даёт null только потенциально затронутому criterion. Project Readiness вне scoring. Authority: S:168–274; D:146–228; Y.confirmation_policy/applicability_policy/owner_filtering.

### 8.3. Evaluator responsibilities

| Группа | Обязательное исполнение | Authority |
|---|---|---|
| V1 | Confirmed integer annual_instances, zero→null/ZERO_OR_INACTIVE_PROCESS; fractional invalid | S:304–314; Y.criteria.V1 |
| V2 | Только annual_instances×hours_per_instance; fractional operand допустим; zero product→1; warning сохраняется PRE, active-labor gate обязателен VERIFIED | S:316; D:238–244; Y.criteria.V2/derivations |
| V3 | Только Confirmed manual_work_share_percent; no Derived/proxy/P-Q-R/LLM fallback; precise missing_facts | S:318; D:246–250; Y.criteria.V3 |
| V4/V5 | V4 quantitative priority, fallback требует подтверждённой невозможности процента; V5 direct→registered max eligible rates→enum. Conflict до selection; отсутствующие alternatives тоже dependencies | S:320–344; Y.criteria.V4/V5 local_predicates |
| Screening | Только V1/V2; Insufficient прежде A/B; no synthetic VALUE/25 | S:346–352; Y.methodology.screening |
| F1 | Gate/positive absence; homogeneous groups/weight1/total>0/selected sourcing; min group percentages→mapping, access/readiness. Mandatory Unknown прежде critical override; blocker независим | S:358–453; Y.criteria.F1/derivations |
| F2 | Critical/material included, one effective selected path либо доказанная critical no-path branch; MATERIAL degraded own-cause cap=min(path,2); topology rubric; min interactions+topology | S:459–544; Y.criteria.F2 local branches/bindings |
| F3 | Capabilities/completeness/bindings/success criteria; positive maturity/comparability; strengthened failure/remediation. Conclusive exception только внутри validation component | S:550–627; Y.criteria.F3/derivations |
| F4 | Все7 core+relevant additional domains; backed candidate dispositions; preserving paths; same-effect/context paths без selection допустимы; complete-review5, no absence | S:633–687; Y.criteria.F4 |
| F5 | Complete fixed effects с одним PRIMARY; selected design/required indicators; baseline/exposure; required sources/method caps; comparability/attribution; componentwise joint min и min formal effects | S:693–815; Y.criteria.F5 |

Exact numeric mappings/enums не копируются как альтернативная норма: исполняются pinned Y и сверяются S/D. Unknown обязательного компонента не заменяется adverse override/default. Expert qualifications подтверждают собственный positive evidence level; отсутствие evidence более высокого уровня не выводит низший.

### 8.4. Blockers, aggregation и stage

Ровно5 blocker types/subject/owner pairs S:863–869, Y.blockers.types. Shared+additional predicates требуют owner-local bounded alternatives review. Все TRUE→CONFIRMED; eligible disqualifying FALSE→CONFIRMED_ABSENT даже при других UNKNOWN; иначе UNKNOWN. Ineligible evidence не FALSE, score1 не trigger. F5 требует terminal impossibility каждого admissible design, не только selected low score.

При COMPATIBLE оси: known_count=count numeric; unknown_count=5-known_count; known_sum=sum numeric/empty0; coverage=known_count/5; range=[known_sum+unknown_count,known_sum+5×unknown_count]; full_score=known_sum только при known_count5. Все null→range[5,25], full=null. Нет weighting,/50/product/threshold19/matrix zones. Blocker не меняет арифметику.

Внутриосевая noncompatibility/Unknown→normal aggregate=null. Cross-axis pair проверяется отдельно; baseline scope и improvement scope могут различаться. Только COMPATIBLE допускает обычное совместное представление Human Decision.

Stage evaluation выполняется по ordered candidates: context.stage_under_evaluation задаёт сам engine для текущей проверяемой записи VERIFIED/INTERVIEW/PRE (Y:604–612,1295–1299), а не caller. Сначала вычисляются обычные criterion outcomes и eligible closure; VERIFIED candidate дополнительно проверяет stage-specific evidence, включая active_person_hours_confirmed. Неуспешная VERIFIED проверка не стирает допустимый предварительный numeric V2: далее проверяются INTERVIEW/PRE по собственным gates. Stage-only obligations учитываются в stage eligibility и trace, не создают циклическую dependency «финальный stage нужен для вычисления финального stage». Общие Unknown/conflict/type/context gates numeric inputs сохраняются на всех candidates. Основание: S:316,990–1000; D:604–611; Y:1356–1375.

Stage каждой оси: VERIFIED→INTERVIEW→PRE→null по used eligible closure, включая Derived operands. Unused source/candidate не повышает stage. Полный score без evidence/completeness gates не VERIFIED; blocker сам по себе VERIFIED не запрещает. Incompatible axis не VERIFIED, но допустимая evidence basis отдельных результатов может давать PRE/INTERVIEW без normal aggregate. Authority: S §§15,17,19; D:600–621; Y:6125–6457.

## 9. Determinism & reproducibility

**ADR-05: pure evaluation и два уровня идентичности.** Identical immutable invocation + exact config/engine/contracts/numeric/binding profiles должны давать byte-identical canonical result и structured trace. Engine не вызывает clock/random/network/LLM/store latest. Currentness оценивается относительно captured assessment_time, а не дня replay.

SemanticResultHash покрывает context/versioned input identity, package/engine/rule identities, criteria/components/reasons/structured trace, blockers, compatibility/aggregate/stage. Не включает operational attempt_id, storage locator, audit delivery times, presentation prose. Snapshot ID/version/calculated_at фиксируются до evaluation; replay сохраняет их. Новый assessment получает новую snapshot. Два envelopes с разными operational IDs/times не обязаны byte-match; semantic equality проверяется отдельно на одинаковых semantic inputs.

Canonicalization: UTF-8 без BOM; map keys по Unicode code points, set-like collections/refs по typed identity без localeCompare; duplicates invalid; numeric tokens канонические; timestamps к одному instant с сохранением original representation в evidence. Ordered decision rows, positional F2 components, explicit formula order не переставляются. Independent collection reorder не меняет semantic result; raw source archive сохраняет исходный порядок отдельно.

Архивируются config bytes/text+manifest, engine/compiler/binding build identities, immutable inputs и полная closure evidence/confirmations/qualifications/policies, trace/results. References разрешают историческую версию; live URL без captured content/digest не обеспечивает replay. Registry provenance включает координаты/original checksum, книга не переписывается. При утрате обязательного архива replay=NOT_REPRODUCIBLE, не предполагаемый score. Retention/access — отдельная dependency integration.

**ADR-06: reuse после доказательства всей closure.** Учитываются facts, authorities/sources/currentness/policies, qualification, owner/residual/completeness, selections/definitions, новые primary V4/V5 inputs, conflicts/dispositions, contexts/versions. Сравнение использованных чисел недостаточно. Missing alternative input также dependency selection.

Недоказанная compatibility→RECALCULATED; история immutable. REUSED имеет source snapshot и concrete-result provenance. Новая snapshot атомарна при mixed origins; blockers/aggregation/compatibility/stage пересчитываются/перепроверяются заново. Retry одного captured invocation идемпотентен; новый assessment — новая immutable snapshot. Authority: S:1010–1022; D:629–658; Y:6458–6608.

## 10. Compatibility, integration и безопасная активация

Фактические boundaries baseline:

| Evidence | Наблюдение и следствие |
|---|---|
| config.ts parseConfig/loadConfig | methodology1.1/schema1.0 и scoring_config_v1.1.yaml закреплены; v2 нельзя передать этому loader |
| engine.ts:11,66–90 | ENGINE_VERSION=slice-02-engine-1; calculatePreScore/assertPublishable привязаны к Slice02 |
| domain.ts:35–69 | Input хранит configYaml/checksum; snapshots в ProcessRecord; Database.schemaVersion=1; v2 authority/context отсутствуют |
| service.ts:126–190 | Card open создаёт v1.1 attempt, captures facts/config, checks idempotency и атомарно публикует |
| runtime.ts:1–8 | Singleton RegistryService/LocalStore; наличие Y не подключает v2 scorer |
| contracts.ts:84; scoreContract.ts:30–31 | marker slice02.pre-score.v1, methodology1.1/PRE_SCORE; v2 payload несовместим |
| C02 §§8,11–12 | Один immutable active snapshot двух осей/10 criteria; не контракт independent v2 axes |
| store.ts:27–37,57–69 | Local schema1 JSON store/atomic replace; не готовая v2 persistence |

**ADR-07: explicit routing, отдельные v2 contracts/store identities.** Integration не начинается до runtime conformance PASS (B:513–515). Затем отдельная задача проектирует/реализует versioned v2 API/read model/store namespace и adapters с сохранением старых endpoint semantics. Просто заменить injected scorer в RegistryService нельзя: текущие input/result contracts несовместимы.

Facts из parser/mapping переиспользуются после v2 requalification, без relabel старых записей. Historical v1.1 scores не превращаются в v2; v2 всегда новая evaluation identity. Legacy snapshot не получает фиктивную hypothesis. V2 read model хранит отдельные VALUE/FEASIBILITY refs и pair compatibility, frontend не выбирает latest pair и не считает score. Без hypothesis FEASIBILITY нет; partial null result не execution failure.

Publication transaction проверяет current attempt, captured input/context revision, config/engine identities и expected pointer. Устаревший job не заменяет новый active result. Сначала атомарно сохраняются payload/trace/closure refs, затем pointer; storage failure не AVAILABLE. Новые snapshots добавляются, история не меняется. Physical storage/migration/API design конкретизируется в E с проверкой этих инвариантов.

Methodology route задаётся явной versioned deployment/activation записью. Отсутствующий разрешённый v2 route — explicit failure v2 request, без fallback/relabel. Наличие YAML, build, feature flag или test PASS не меняет default. До отдельного explicit решения владельца default=v1.1, v2=FUTURE_NOT_ACTIVE. Rollback возвращает routing/pointers к проверенному v1.1 состоянию, сохраняет v2 history и не меняет labels snapshots.

## 11. LLM_PROVIDER_AGNOSTIC

Formal scoring выполняет Rule Engine с provider-neutral input/trace contracts. LLM/adapter не вычисляет/не переопределяет score, blocker status, VERIFIED или conflict disposition. LLM output остаётся FactCandidate/Inferred до confirmation/qualification gates. Upload документа/LLM extraction не authoritative attestation.

Provider/model/prompt identifiers могут быть provenance кандидата. Provider SDK/tokenization/confidence/response shape не входят в rules или формальные числовые inputs. При одинаковом подтверждённом snapshot замена LLM не меняет scoring semantics/semantic result/trace. Новые предложенные факты проходят те же gates и создают новый versioned input.

LLM explanation ссылается только на сохранённый structured trace и не source of scoring truth. Gateway, MCP, Multi-Agent и provider orchestration сейчас не проектируются. Основание: registry-core A/D; P:172–204; S:117,191,211; D:142,171; требование пользователя LLM_PROVIDER_AGNOSTIC.

## 12. Готовность контрактов к реализации

| Контракт | Достаточность после принятия design | Implementation deliverable |
|---|---|---|
| Loader→Validator | Bytes/AST/digest/failure boundaries заданы | Closed parser/schema profile, resource limits, negative fixtures |
| Validator→Engine | Opaque handle, typed IR, catalog90, fail-closed заданы | Полный schema/binding/lowering manifest, coverage каждого executable clause |
| Evidence→Engine | Versioned input families, две basis, qualification/Unknown заданы | Closed per-record schemas/adapters/gate tests; no trust confirmed flag |
| Engine→Result Validator | Пять criteria оси, blockers/trace/stage/aggregate/pair заданы | Runtime schemas, serialization, invariant tests |
| Engine→Storage/Frontend | Logical boundaries заданы, не готовый public API | Отдельный integration contract после D PASS, migration/store/read model |
| Reuse/replay | Closure/identity/origin/currentness/canonicalization заданы | Closure proofs, invalidation/archival/replay implementation |
| Activation | Gates заданы; switch не разрешён | Owner decision, конкретный activation/rollback plan |

Это достаточная основа постановки следующих задач, а не существующая schema/IR или утверждённые публичные DTO. Detailed implementation не вправе выбирать scoring rules за владельца; обнаруженный normative gap блокирует зависимую работу.

## 13. Runtime conformance и acceptance gates

Oracle строится по S §20 и exact mappings S/D независимо от interpreter. Запрещено получать expected score тем же evaluate кодом. Test manifest: case_id→S location→Y rule/pointer→fixture/hash→expected outcome/trace invariants→actual→PASS/BLOCKED. Для90 rules нужны handler/binding/case coverage; major rules D §21.2 также обязательны.

| Suite | Минимальное покрытие |
|---|---|
| Normative | Все V2D-*, V2I-*, V2C-B01-*/B02-* S:1034–1191 с сохранением IDs |
| Loader/schema | Invalid YAML, duplicate/unknown keys/types, wrong version/hash, missing/extra rule, bad refs/cycles, unsupported tags/DSL/forms, external URL ref |
| DSL | Arity/types, boolean/truth separation, missing selector, predicate_ref calls, required_when UNKNOWN, record order, overlap без порядка, explicit otherwise |
| Boundaries | Каждый enum mapping; endpoints и соседние допустимые значения; V1zero/fraction vs V2fraction/zero; V3 inclusive10/30/60/85; denominator0; rational comparisons |
| Evidence | Missing/Unknown/Inferred/invalid/conflict/context mismatch; обе basis без universal human binding source; qualification отдельно; scope/time/delegation/groups/distinct actors |
| Exclusion/owner | B02 allowlist/invalid validity/empty dimensions; optional/unselected/residual/compound/foreign penalties; one atomic cause→one primary owner |
| F1/F2/F3 | Mandatory Unknown при known1/override; selected/joint plans/paths; MATERIAL cap; no-path exception; topology; capability completeness/comparability/remediation/conclusive failure |
| F4/F5 | Все7 domains, candidates/dispositions/preservation; effects/design cardinality; joint indicators; exposure/baseline8 items; sources Unknown before UNAVAILABLE; method caps/attribution |
| Blockers | Все5 types; truth permutations; viable alternative при incomplete review; own-cause/F5 terminal reviews; score1 insufficient; same-subject inconsistency |
| Aggregation/stage | Full/partial/all-null обеих осей; no basis stage=null; used closure source types; VERIFIED gates/blocker coexistence; incompatible aggregate suppressed |
| Reuse/invalidation | Каждый Y trigger; новый primary/fallback/conflict; REVOKED vs INVALIDATED; policy/qualification change; failed proof→recalculate; immutable history |
| Determinism | Identical invocation byte equality; permutations independent collections; ordered rows/positional bindings preserved; numeric/canonical round-trip; restart replay |
| Isolation/migration | Legacy marker не v2 identity; no relabel/overwrite; v2 config error не меняет v1.1; LLM-provider metadata не влияет на fixed-input scoring |

Последовательность: operator/interpreter units → rules/components → cross-cutting engine fixtures → replay/negative/property suites → отдельная независимая runtime conformance acceptance. В DESIGN тесты runtime не создаются/не исполняются. Исторический S/D/Y review PASS не runtime PASS.

**Integration entry PASS:** принятый design; pinned frozen package и actual engine build; complete loader/validator/90-rule/major coverage; все mandatory suites PASS; нет normative gaps/blocker-level runtime defects; отчёт с commands/identities/fixtures/limitations. До этого integration BLOCKED.

**Production activation prerequisites:** D runtime PASS+E integration acceptance; versioned UI/API/storage compatibility; actual confirmation/authority/RBAC/conflict controls, включая NQ-09; архив/replay/audit; historical v1.1 preservation; проверенные backup/rollback и explicit routing plan; вопросы §14 решены для активируемого scope. Затем отдельное explicit owner activation decision с точным пакетом/окружением/объёмом. Без решения v2 остаётся FUTURE_NOT_ACTIVE даже при всех технических PASS. Authority: S:1242–1248; B:513–515; Y:6933–6954.

## 14. Implementation roadmap и открытые вопросы

Этапы не получают Slice numbers автоматически (B:504); данным документом не выполняются.

| Package | Dependency | Проверяемый результат / PASS | BLOCKED |
|---|---|---|---|
| A. Design review | Этот APPROVED design+frozen package | Independent review, resolved blockers, owner acceptance architecture/scope | Design не принят / нормативный конфликт |
| B1. Loader | A принят | Pinned bytes/text/AST/digests/profile, negative tests, no scoring calls | Непроверенная identity/format, partial/default loading, нерешённый codec |
| B2. Validator/compiler | A+B1 | Closed schemas, typed IR/binding manifest90/90, refs/types/cycles/major coverage tests | Unsupported clause/selector, unknown predicate meaning, missing gate/gap |
| C1. Evidence/context kernel | B2 | Input schemas/binder, eligibility/authority/owner/qualification/conflict operators, exact arithmetic+trace | confirmed=true shortcut, unknown owner guess, untyped external record |
| C2. Rule Engine | C1 | Все V/F/Screening/5 blockers, axes/stages/compatibility, pure evaluate/result validator | Не все90 rules, mixed contexts, config defect как process null |
| C3. Replay/reuse | C2 | Immutable closure/hash/origin proofs/invalidation; retry vs new assessment | Mutable latest ref, optimistic reuse, erased history |
| D. Runtime conformance | B1/B2/C1–C3 | Все suites §13 и independent acceptance PASS на pinned build | Mandatory case не выполнен/не проходит, normative gap |
| E. Integration | Только D PASS | Versioned contracts/store/migration/UI/API, publication/race/regression/rollback tests, v1.1 сохранён | Нет D PASS, unresolved storage/public contracts/authority gates |
| F. Activation preparation/decision | E accepted+D PASS | Prerequisites §13, activation/rollback plan и separate owner decision | Нет explicit decision, controls/replay/rollback не готовы |

План не назначает даты/реальных акторов и не разрешает activation.

| ID | Evidence / вопрос | Влияние и условие снятия |
|---|---|---|
| OQ-T01 — CLOSED (DESIGN ONLY) | D:41–51; Y:51–54; S:304,383; ADR-04 и утверждённый владельцем numeric-profile-v1 (§6.4) | Decimal codec/rational IR/wire boundaries/resource limits определены. B1/B2 реализуют профиль и проверки; runtime tests/conformance NOT_YET_COMPLETED. Silent rounding запрещён |
| OQ-T02 | S:233,843–845; D:198,721: external diagnostics/main reason/issues naming не утверждены | Предложен set причин без главного reason. Для E принять public projection, без потери причин; raw engine не блокирует |
| OQ-T03 | S:185,1024,1244; D:171: concrete policies/authority/UI/RBAC contracts — implementation inputs | C даёт schemas/enforcement; production требует проверенных bindings/source/policies и confirmation controls. Missing actual evidence→dependent null, не выдуманная роль |
| OQ-T04 | S:1012–1024; D:658: нет physical v2 storage/API schema | Для E выбрать versioned store/transactions/migration/read model с сохранением v1.1; schema1 не считается готовой v2 |
| OQ-T05 | S:1012–1018: evidence/trace нужны replay, duration/retention/access не заданы | Для E/F определить archive/access/backup/retention, обеспечивающие snapshots; отсутствие политики не разрешает потерю provenance |
| OQ-P01 | S:1199–1214: shortlist/warning policy/matrix/lifecycle/patterns/cases/multi-process | Вне raw scoring, не закрыты. При включении функции — отдельное продуктовое решение без defaults engine |
| OQ-N policy | S:51,231; D:725; Y:6924: обнаруженная неопределённая branch/predicate semantics | Подтверждённый новый нормативный gap сейчас не заявлен. При находке precise location/варианты/affected package; NORMATIVE_GAP/BLOCKED до owner decision |

Это зависимости будущих packages, а не разрешение переоткрыть CLOSED NQ-01–10/B-01/B-02 или объявить v2 реализованной. Отсутствие заявленного нового нормативного blocker в авторском design не independent review PASS. Исторические заголовки S/D и raw/LF digests разобраны §§1,3; при текущих P/B и совпавших canonical identities это non-blockers.

## 15. Acceptance criteria DESIGN и передача

| ID | Проверяемое условие | Evidence |
|---|---|---|
| AC-D01 | Обязательный baseline совпал, target не перезаписан | §3; Git/existence/history checks до записи |
| AC-D02 | registry-core/work-task применены; внутренняя постановка; registry-review не запускался | §2; .agents/skills/registry-core/SKILL.md и registry-work-task/SKILL.md прочитаны |
| AC-D03 | P/B/S/D/Y доступны, версии/status/digests проверены | §§1,3; B:33,484 актуализирует historical D heading |
| AC-D04 | Architecture/loading/validation/DSL/engine/contracts покрыты | §§4–8,12 |
| AC-D05 | Determinism/evidence/snapshots/compatibility/LLM independence определены | §§9–11 |
| AC-D06 | Conformance/integration/activation gates и roadmap PASS/BLOCKED | §§13–14 |
| AC-D07 | Вопросы с evidence/impact, no invented scoring rules/self approval/freeze | §§1,6,14 |
| AC-D08 | Только target изменён; frozen/code/Slice01/02 неизменны; git diff --check успешен | Итоговые status/diff и no-index check нового untracked файла |
| AC-D09 | Итоговый отчёт с baseline/evidence/ограничениями, остановка перед independent review | Передача пользователю после проверок |

AC-D04–07 подтверждают наличие design contents, не независимую правильность и не runtime acceptance. Независимый FULL REVIEW: PASS, blockers отсутствуют. Документ v0.1 APPROVED владельцем проекта 2026-11-22; FROZEN не присвоен. Runtime v1.1 ACTIVE; Methodology v2 FUTURE_NOT_ACTIVE.

**NEXT ACTION:** подготовить отдельные B1/B2 implementation tasks на основании принятого design v0.1. Approval не означает реализацию, runtime conformance или production activation; выполнение implementation tasks требует отдельного задания.
