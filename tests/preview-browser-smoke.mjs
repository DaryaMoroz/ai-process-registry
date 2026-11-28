import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chromium, expect } from "@playwright/test";
import { strToU8, zipSync } from "fflate";
import { columns } from "../src/server/registry/profile.ts";

const url = process.env.PREVIEW_SMOKE_URL ?? "http://127.0.0.1:3012";
const channel = process.env.PREVIEW_SMOKE_BROWSER ?? "msedge";
const col = index => String.fromCharCode(65 + index);
const literal = (address, value) => typeof value === "number"
  ? `<c r="${address}"><v>${value}</v></c>`
  : `<c r="${address}" t="inlineStr"><is><t xml:space="preserve">${value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</t></is></c>`;
const owner = "Владелец тестового процесса";
const row = { A: "Тестовый отдел", B: "SMOKE-01", D: "Тестовый процесс V2", E: owner, K: 4, L: 12 };
const workbook = Buffer.from(zipSync(Object.fromEntries(Object.entries({
  "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>',
  "xl/workbook.xml": '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Лист3" sheetId="1" r:id="rId1"/></sheets></workbook>',
  "xl/_rels/workbook.xml.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet"/></Relationships>',
  "xl/worksheets/sheet1.xml": `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
    <row r="8">${columns.map(({ header }, index) => literal(col(index) + "8", header)).join("")}</row>
    <row r="9">${Object.entries(row).map(([column, value]) => literal(column + "9", value)).join("")}</row>
    </sheetData></worksheet>`,
}).map(([name, content]) => [name, strToU8(content)]))));

const browser = await chromium.launch({ channel });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const failures = [];
  page.on("pageerror", error => failures.push(error.message));
  await page.goto(url + "/registry");
  const upload = page.waitForResponse(response => response.url().endsWith("/api/operations") &&
    response.request().headers()["content-type"]?.startsWith("multipart/form-data"));
  await page.getByLabel("Файл реестра").setInputFiles({ name: "preview-smoke.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: workbook });
  const uploaded = await upload;
  const uploadedBody = await uploaded.json();
  assert.ok(uploaded.ok(), JSON.stringify(uploadedBody));
  assert.equal(uploadedBody.checksum, createHash("sha256").update(workbook).digest("hex"));
  await expect(page.getByRole("button", { name: "Запустить обработку" })).toBeEnabled();
  await page.getByRole("button", { name: "Запустить обработку" }).click();
  await page.getByRole("link", { name: "Открыть процессы" }).click();
  await page.getByRole("button", { name: row.D }).click();
  await page.getByRole("link", { name: "Открыть возможности процесса" }).click();
  await expect(page.getByRole("heading", { name: row.D })).toBeVisible();

  async function calculation(button, operation) {
    const network = page.waitForResponse(response => response.url().endsWith("/api/preview") &&
      response.request().postDataJSON()?.operation === operation);
    await page.getByRole("button", { name: button, exact: true }).click();
    const response = await network;
    const result = await response.json();
    assert.ok(response.ok(), JSON.stringify(result));
    return result;
  }
  const initial = await calculation("Рассчитать VALUE", "Calculate");
  assert.equal(initial.value.aggregate.knownCount, 0);
  await page.getByRole("button", { name: "Дополнить данные" }).click();
  await page.getByLabel("Начало периода").fill("2025-01-01");
  await page.getByLabel("Конец периода").fill("2025-12-31");
  await page.getByLabel("Совокупность").fill("Все заявления");
  await page.getByLabel("Единица случая").fill("Заявление");
  async function attest(form) {
    await form.getByLabel("Имя владельца из реестра").fill(owner);
    await form.getByLabel("Основание полномочий").fill("Тестовое назначение владельца SMOKE-01");
    await form.getByLabel("Подтверждаю полномочия", { exact: false }).check();
  }
  await attest(page.locator("form").filter({ has: page.getByLabel("Начало периода") }));
  const baseline = await calculation("Подтвердить контекст и пересчитать", "SetBaseline");
  assert.deepEqual(baseline.value.criteria.map(item => item.score), [2, 1, null, null, null]);
  assert.deepEqual(baseline.value.aggregate.range, [6, 18]);

  await page.getByRole("button", { name: "Дополнить данные" }).click();
  const manual = page.locator("form").filter({ has: page.getByRole("combobox", { name: "Критерий", exact: true }) });
  await manual.getByLabel("Доля, %").fill("35");
  await manual.getByLabel("Источник значения").fill("Тестовый замер SMOKE-01: 35 из 100 случаев выполняются вручную.");
  await manual.getByLabel("Подтвердить значение как владелец процесса").check();
  await attest(manual);
  const updated = await calculation("Сохранить и пересчитать", "AddFact");
  assert.deepEqual(updated.value.criteria.map(item => item.score), [2, 1, 3, null, null]);
  assert.deepEqual(updated.value.aggregate.range, [8, 16]);
  assert.notEqual(updated.value.resultHash, baseline.value.resultHash);
  await expect(page.getByText("8–16", { exact: false }).first()).toBeVisible();
  await page.getByRole("row", { name: /V3 · Доля ручной работы/ }).getByRole("button", { name: "Подробнее" }).click();
  await expect(page.getByRole("dialog").getByText("Тестовый замер", { exact: false })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "История", exact: true }).click();
  await page.locator(`a[href*="baseline=${baseline.value.id}"]`).click();
  await expect(page.getByText("Исторический снимок")).toBeVisible();
  await expect(page.getByText("6–18", { exact: false }).first()).toBeVisible();
  await page.getByRole("link", { name: "Вернуться к текущему результату" }).click();
  await page.getByRole("link", { name: "Гипотезы процесса" }).click();
  await page.getByRole("button", { name: "Создать гипотезу" }).click();
  await page.getByLabel("Название").fill("Проверить маршрутизацию");
  await page.getByLabel("Описание").fill("Изменить передачу заявлений между этапами.");
  await calculation("Сохранить гипотезу", "CreateHypothesis");
  await page.getByRole("link", { name: "Открыть оценку" }).click();
  await expect(page.getByText("Оценка реализуемости ещё не создана.")).toBeVisible();
  assert.equal(await page.getByRole("row", { name: /F1 · Данные/ }).count(), 0);
  await page.getByRole("button", { name: "Задать границы" }).click();
  await page.getByLabel("Целевое изменение").fill("Маршрутизация обращений");
  await page.getByLabel("Начало периода").fill("2025-01-01");
  await page.getByLabel("Конец периода").fill("2025-12-31");
  await page.getByLabel("Совокупность").fill("Все заявления");
  await page.getByLabel("Единица случая").fill("Заявление");
  await page.getByLabel("Включённые действия").fill("Передача заявления");
  await page.getByLabel("Включённые этапы").fill("Регистрация");
  await page.getByLabel("Включённые случаи").fill("Обычное заявление");
  await calculation("Сохранить границы", "DefineScope");
  const empty = await calculation("Рассчитать FEASIBILITY", "CalculateFeasibility");
  assert.deepEqual(empty.hypothesis.result.criteria.map(item => item.score), [null, null, null, null, null]);
  assert.ok(empty.hypothesis.result.criteria.every(item => item.missing.length || item.reasons.length));
  await expect(page.getByRole("heading", { name: "VALUE · V1–V5" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "FEASIBILITY · F1–F5" })).toBeVisible();
  await page.getByRole("button", { name: "Дополнить данные F1–F5" }).click();
  let count = 0;
  for (const criterion of ["F1", "F2", "F3"]) {
    await page.getByLabel("Критерий FEASIBILITY").selectOption(criterion);
    const data = await page.getByLabel("Вход критерия").locator("option").evaluateAll(items =>
      items.map(item => item.value).filter(value => value.endsWith("requirement_status") || value.includes("/rules/")));
    count += data.length;
    for (const pointer of data) {
      await page.getByLabel("Вход критерия").selectOption(pointer);
      await page.getByLabel("Значение", { exact: true }).selectOption(pointer.endsWith("requirement_status") ? "CONFIRMED_NOT_REQUIRED" : "true");
      await page.getByLabel("Источник и подтверждающий фрагмент").fill("Акт тестовой проверки условного сценария: критерий " + criterion + ".");
      await calculation("Сохранить кандидата", "AddFeasibilityFact");
    }
  }
  await page.getByRole("button", { name: "Оценка", exact: true }).click();
  const pending = await calculation("Пересчитать FEASIBILITY", "CalculateFeasibility");
  assert.equal(pending.hypothesis.result.criteria[0].score, null);
  await page.getByRole("button", { name: "Данные F1–F5", exact: true }).click();
  for (let index = 0; index < count; index++) {
    await page.getByRole("button", { name: "Подтвердить", exact: true }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Подтверждающий").fill(owner);
    await dialog.getByLabel("Кто предоставил полномочия").fill("Руководитель тестового подразделения");
    await dialog.getByLabel("Роль").selectOption({ index: 1 });
    await dialog.getByLabel("Основание полномочий", { exact: true }).fill("Тестовый приказ SMOKE-01");
    await dialog.getByLabel("Подтверждаю значение", { exact: false }).check();
    await calculation("Подтвердить значение", "ConfirmFeasibilityFact");
  }
  await page.getByRole("button", { name: "Оценка", exact: true }).click();
  const feasibility = await calculation("Пересчитать FEASIBILITY", "CalculateFeasibility");
  assert.deepEqual(feasibility.hypothesis.result.criteria.map(item => item.score), [5, 5, 5, null, null]);
  await expect(page.getByText("Подтверждено отсутствие требования")).toHaveCount(3);
  const suffix = new URL(page.url()).pathname.split("/processes/")[1].split("/");
  const [processId, , hypothesisId] = suffix;
  let revision = feasibility.revision;
  async function assessment(operation, payload = {}) {
    const response = await page.request.post(url + "/api/preview", {
      headers: { Origin: url },
      data: { operation, processId, hypothesisId, expectedRevision: revision, ...payload },
    });
    const result = await response.json();
    assert.ok(response.ok(), JSON.stringify(result));
    revision = result.revision;
    return result;
  }
  const scoped = (name) => ({ $context: name });
  const legal = "legal_regulatory_mandatory";
  const security = "information_security_personal_data";
  const mandate = "external_authority_requirement";
  const effectDomain = "expected_effect_kpi_meaning";
  const typed = (record_type, id) => ({ record_type, id, version: "1" });
  const qualified = (kind, id, domain, value, additional = {}) => ({ $qualified: { kind, id, domain, value, ...additional } });
  const complete = { completeness: "COMPLETE", completeness_evidence_refs: [scoped("evidence")] };
  async function submitEvidence(descriptor, value, domains) {
    const view = await assessment("AddFeasibilityFact", { fact: { descriptor, value, source: "Синтетическое свидетельство для проверки Preview." } });
    const factId = view.facts.at(-1).id;
    for (const domain of domains) {
      const input = view.inputs.find(item => item.descriptor === descriptor);
      await assessment("ConfirmFeasibilityFact", { factId, declaration: { domain, role: input.roles[domain][0], actor: domain,
        issuer: "Руководитель тестового подразделения", authority: "Тестовый акт полномочий", accepted: true } });
    }
  }
  const reviewId = "#/criteria/F4/inputs/constraint_domain_reviews";
  const constraintsId = "#/criteria/F4/inputs/mandatory_constraints";
  const source = typed("AuthoritativeSource", "legal-rule");
  const constraint = typed("MandatoryConstraint", "constraint");
  const cause = typed("AtomicRootCause", "cause");
  const domains = { LEGAL_REGULATORY: legal, INFORMATION_SECURITY: security, PERSONAL_DATA: security, MANDATORY_HUMAN_ROLE: legal,
    MANDATORY_PROCESS_RULES: legal, EXTERNAL_PARTIES: mandate, AUTHORITY_AND_MANDATE: mandate };
  const reviewItems = Object.entries(domains).map(([name, domain]) => {
    const applies = name === "LEGAL_REGULATORY";
    return qualified("ConstraintDomainReview", name, domain, { domain_id: name, authority_domain: domain,
      domain_applicability: applies ? "APPLIES" : "CONFIRMED_NOT_APPLICABLE", domain_review_completeness: "COMPLETE",
      domain_review_outcome: applies ? "CONSTRAINTS_IDENTIFIED" : "UNKNOWN", hypothesis_ref: scoped("hypothesis"),
      reviewed_scope: scoped("scope"), sources_currentness: applies ? [source] : [], relevant_obligations: applies ? ["ban"] : [],
      review_items: applies ? [qualified("F4ReviewItem", "ban", legal, { obligation_id: "ban", status: "ADMITTED",
        candidate_evidence: "EVIDENCE_ATTACHED", candidate_evidence_refs: [scoped("evidence")], source_refs: [source],
        disposition: "Сфера действия подтверждена", constraint_refs: [constraint] })] : [], additional_domain: null,
    }, { excluded: !applies, subject: "F4_DOMAIN" });
  });
  await submitEvidence(reviewId, { $value: qualified("F4ConstraintDomainReviews", "review-set", legal,
    { ...complete, authority_domain: legal, items: reviewItems }),
    authoritativeSources: [{ id: source.id, domain: legal, issuer: "Тестовый регулятор", content: "Условный запрет изменения.",
      sourceType: "document", effectivePeriod: { from: "2025-01-01T00:00:00Z", until: null }, status: "CURRENT" }],
  }, [legal, security, mandate]);
  const noPath = qualified("F4NoPreservingPathReview", "review-no-path", legal, { authority_domain: legal,
    hypothesis_ref: scoped("hypothesis"), scope_ref: scoped("scope"), applicable_prohibition: "ban", essential_hypothesis_affected: "TRUE",
    internal_paths_review: "Допустимых внутренних вариантов нет", external_normative_paths_review: "Применимость внешних вариантов проверена",
    review_completeness: "COMPLETE", no_preserving_compliant_path: "TRUE" });
  await submitEvidence(constraintsId, { $value: qualified("F4MandatoryConstraints", "constraint-set", legal, {
    ...complete, authority_domain: legal, items: [qualified("MandatoryConstraint", constraint.id, legal, { constraint_id: constraint.id,
      domain_id: "LEGAL_REGULATORY", authority_domain: legal, concrete_obligation: "ban", competent_source: source, applicability: "APPLIES",
      mandatory: "TRUE", subject_bounds: scoped("scope"), hypothesis_connection: scoped("hypothesis"), own_cause_ref: cause,
      resolution_mode: "NO_COMPLIANT_PATH", effect: "TARGET_CHANGE_PROHIBITED",
      compliant_path_review: { paths: [], selected_path_ref: null, no_preserving_path: noPath } })] }),
    atomicCauses: [{ id: cause.id, domain: legal, details: { statement: "Прямой запрет изменения", atomicity_status: "ATOMIC",
      primary_scoring_owner: "F4", candidate_scoring_owners: ["F4"], confirmed_atomic_piece_refs: [], unresolved_residual_refs: [],
      affected_propositions: [{ criterion_id: "F4", proposition_ref: { $proposition: "MandatoryConstraint-constraint" },
        relation: "PRIMARY_SCORING_EFFECT", input_descriptor_ref: constraintsId }] } }],
  }, [legal]);
  const effect = qualified("ExpectedEffect", "effect", effectDomain, { effect_id: "effect", role: "PRIMARY",
    defined_outcome_change: "Сократить повторные обращения", scope_link: scoped("scope"), hypothesis_ref: scoped("hypothesis"),
    expected_effect_defined: true });
  await submitEvidence("#/criteria/F5/inputs/expected_effects",
    qualified("F5ExpectedEffects", "effects", effectDomain, { ...complete, items: [effect] }), [effectDomain]);
  await submitEvidence("#/criteria/F5/inputs/expected_effect_set_completeness", "COMPLETE", [effectDomain]);
  const restricted = await assessment("CalculateFeasibility");
  assert.equal(restricted.hypothesis.result.criteria[3].score, 1, JSON.stringify(restricted.hypothesis.result.criteria[3]));
  assert.equal(restricted.hypothesis.result.criteria[4].score, null);
  assert.ok(restricted.hypothesis.result.criteria[4].missing.every(pointer => !pointer.endsWith("/expected_effects")));
  assert.ok(restricted.hypothesis.result.blockers.some(item => item.type === "MANDATORY_CONSTRAINT_PROHIBITS_CHANGE" && item.status === "CONFIRMED"));
  await page.reload();
  await expect(page.getByText("Обязательное ограничение запрещает изменение", { exact: false })).toBeVisible();
  await expect(page.getByRole("row", { name: /F5 · Измеримость эффекта/ }).getByText("Недостаточно данных")).toBeVisible();
  const designDomain = "measurement_design_comparability_attribution";
  const sourceDomain = "measurement_baseline_source";
  const f5Context = { hypothesis_ref: scoped("hypothesis"), scope_ref: scoped("scope"), population: scoped("population"), case_unit: scoped("case_unit") };
  const effectRef = typed("ExpectedEffect", "effect");
  const designRef = typed("MeasurementDesign", "design");
  const indicatorRef = typed("F5Indicator", "indicator");
  const baselineRef = typed("F5Baseline", "baseline");
  const methodRef = typed("F5Method", "method");
  const comparisonRef = typed("F5Comparability", "comparison");
  const attributionRef = typed("F5Attribution", "attribution");
  const before = { from: "2025-01-01T00:00:00Z", until: "2025-07-01T00:00:00Z" };
  const after = { from: "2025-08-01T00:00:00Z", until: "2025-11-01T00:00:00Z" };
  const indicator = qualified("F5Indicator", indicatorRef.id, designDomain, {
    indicator_id: indicatorRef.id, definition: "Повторные обращения", unit: "заявление", effect_ref: effectRef, effect_scope_population_case_unit: f5Context,
    indicator_evidence_type: "DIRECT_QUANTITATIVE", effect_relation: "Учёт повторных обращений", proxy: null, material_limitations: null,
    structured_qualitative_design: null, admissible_indicator_space_review: null, own_cause_ref: null, measurement_scope_fit: "DIRECT_FIT",
    covered_cases_and_exclusions: "Все обращения в границах оценки", scope_adjustments: null, unaffected_cases_treatment: "Исключены из сравнения",
    coverage: "SELECTED_SCOPE", baseline: baselineRef, method: methodRef, comparison: comparisonRef, attribution: attributionRef,
  });
  const design = qualified("MeasurementDesign", designRef.id, designDomain, {
    design_id: designRef.id, version: designRef.version, effect_ref: effectRef, context: f5Context, selected: "TRUE", indicator_set_mode: "SINGLE_SUFFICIENT",
    formal_indicator_refs: [indicatorRef], indicators: [indicator], source_completeness: "COMPLETE", source_completeness_evidence_refs: [scoped("evidence")],
    measurement_sources: [qualified("F5MeasurementSource", "source", sourceDomain, { source_ref: scoped("evidence"), role: "REQUIRED", status: "AVAILABLE",
      context: f5Context, collection_method: "Выгрузка журнала", confirmed_ability: "TRUE", owner: "Владелец журнала", period: before, units: "заявление",
      design_fitness: "TRUE", limitations: null, positive_unavailability: null, own_cause_ref: null })],
    exposure: qualified("F5Exposure", "exposure", sourceDomain, { context: f5Context, effect_ref: effectRef, state: "NOT_STARTED", start_time: null }),
    baseline_specs: [qualified("F5Baseline", baselineRef.id, sourceDomain, { indicator_ref: indicatorRef, context: f5Context,
      baseline_status: "AVAILABLE_AND_COMPATIBLE", source: scoped("evidence"), method: "Выгрузка журнала", period: before, units: "заявление",
      responsible_source_owner: "Владелец журнала", observed: "TRUE", confirmed_ability_to_collect_before_process_change: "TRUE",
      minor_alignment: null, reconstruction: null, confirmed_proxy_fitness: null, positive_impossibility: null, own_cause_ref: null })],
    method_specs: [qualified("F5Method", methodRef.id, designDomain, { indicator_ref: indicatorRef, measurement_method_status: "REPRODUCIBLE_AND_VALIDATED",
      method_definition: "Повторный подсчёт по идентификатору обращения", level_justification: "Воспроизведено по журналу", own_cause_ref: null })],
    comparability_specs: [qualified("F5Comparability", comparisonRef.id, designDomain, { indicator_ref: indicatorRef, before_after_comparability_level: "DIRECTLY_COMPARABLE",
      indicator_definition: "Повторные обращения", units: "заявление", context: f5Context, baseline_window: before, post_exposure_window: after,
      changed_case_mix: "Состав выборки зафиксирован", adjustments: "Корректировки не требуются", residual_comparability: "Одинаковые правила", own_cause_ref: null })],
    attribution_specs: [qualified("F5Attribution", attributionRef.id, designDomain, { effect_ref: effectRef, context: f5Context, indicator_refs: [indicatorRef],
      effect_attribution_level: "ATTRIBUTABLE_WITH_CONTROLS", intervention_effect_link: "Сравнение после маршрутизации", material_confounder_review: "Проверена сезонность",
      material_confounders_resolved_for_classification: "TRUE", controls: "Сопоставимая группа", level_justification: "Известен набор поправок", own_cause_ref: null })],
    attribution_mode: "INDICATOR_SPECIFIC_STRICT_MIN", alternative_review_ref: null,
  });
  await submitEvidence("#/criteria/F5/inputs/measurement_designs",
    qualified("F5MeasurementDesigns", "designs", designDomain, { ...complete, items: [design] }), [designDomain, sourceDomain]);
  await submitEvidence("#/criteria/F5/inputs/assessment_definition_freeze",
    qualified("AssessmentDefinitionFreeze", "freeze", designDomain, { context: f5Context, frozen_at: new Date().toISOString(),
      effect_set_ref: typed("F5ExpectedEffects", "effects"), effect_roles: [{ effect_ref: effectRef, role: "PRIMARY" }],
      selections: [{ effect_ref: effectRef, design_ref: designRef, indicator_set_mode: "SINGLE_SUFFICIENT", formal_indicator_refs: [indicatorRef] }] }),
    [designDomain]);
  const full = await assessment("CalculateFeasibility");
  assert.equal(full.hypothesis.result.criteria[4].score, 4, JSON.stringify(full.hypothesis.result.criteria[4]));
  assert.equal(full.hypothesis.result.aggregate.fullScore, 20);
  await page.reload();
  await expect(page.getByRole("row", { name: /F5 · Измеримость эффекта/ }).getByText("Рассчитан")).toBeVisible();
  await page.getByRole("button", { name: "История", exact: true }).click();
  await page.locator(`a[href*="snapshot=${empty.hypothesis.result.id}"]`).click();
  await expect(page.getByText("Исторический снимок")).toBeVisible();
  await expect(page.getByRole("row", { name: /F1 · Данные/ }).getByText("Недостаточно данных")).toBeVisible();
  const historicalUrl = new URL(page.url());
  const menu = page.getByRole("navigation", { name: "Основные разделы" });
  await menu.getByRole("link", { name: "Интервью", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Интервью", exact: true })).toBeVisible();
  const interviewUrl = new URL(page.url());
  for (const key of ["registryVersion", "process", "hypothesis", "version", "scope", "snapshot"]) {
    assert.equal(interviewUrl.searchParams.get(key), historicalUrl.searchParams.get(key), key);
    assert.ok(interviewUrl.searchParams.get(key), key);
  }
  await page.reload();
  await expect(page.getByRole("link", { name: "Открыть оценку", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Открыть оценку", exact: true }).click();
  await expect(page.getByText("Исторический снимок")).toBeVisible();
  await menu.getByRole("link", { name: "Приоритизация", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Приоритизация гипотез" })).toBeVisible();
  await page.getByRole("link", { name: "Открыть оценку", exact: true }).click();
  await expect(page.getByText("Исторический снимок")).toBeVisible();
  await menu.getByRole("link", { name: "Реестр", exact: true }).click();
  await expect(page.getByRole("link", { name: "Открыть процессы", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Открыть процессы", exact: true }).click();
  await expect(page.getByRole("link", { name: "Открыть возможности процесса", exact: true })).toBeVisible();
  assert.deepEqual(failures, []);
  console.log("PASS: S-01–S-07, VALUE, FEASIBILITY, historical context across Interview and Prioritization, return to registry and selected process.");
} finally {
  await browser.close();
}
