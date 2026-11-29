import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
import { strToU8, zipSync } from "fflate";
import { columns } from "../src/server/registry/profile.ts";

const url = process.env.PREVIEW_SMOKE_URL ?? "http://127.0.0.1:3054";
assert.equal(new URL(url).hostname, "127.0.0.1");
const artifacts = process.env.PREVIEW_SMOKE_ARTIFACTS ?? ".";
const owner = "Владелец тестового процесса";
const col = index => String.fromCharCode(65 + index);
const literal = (address, value) => typeof value === "number"
  ? `<c r="${address}"><v>${value}</v></c>`
  : `<c r="${address}" t="inlineStr"><is><t>${value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</t></is></c>`;
const row = (number, name, values) => `<row r="${number}">${Object.entries({
  A: "Учебный отдел", B: "SCREEN-" + number, D: name, E: owner, F: "в очереди на исследование", G: "Учебная группа",
  H: "Материалы", I: "Справка", J: "основной", L: 600, M: "несквозной", P: "бумажный",
  Q: "нецифровой", R: "немашиночитаемый", ...values,
}).map(([letter, value]) => literal(letter + number, value)).join("")}</row>`;
const workbook = Buffer.from(zipSync(Object.fromEntries(Object.entries({
  "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>',
  "xl/workbook.xml": '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Лист3" sheetId="1" r:id="rId1"/></sheets></workbook>',
  "xl/_rels/workbook.xml.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml" Type="worksheet"/></Relationships>',
  "xl/worksheets/sheet1.xml": `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
    <row r="8">${[...columns.map(({header}) => header), "Доля ручной работы, %"].map((header, index) => literal(col(index) + "8", header)).join("")}</row>
    ${row(9, "Контрольный процесс", { K: 2, T: 35 })}
    ${row(10, "Часы отсутствуют", {})}
    ${row(11, "Часы неоднозначны", { K: "2/3" })}
    ${row(12, "Дробная частота", { K: 2, L: 12.5 })}
  </sheetData></worksheet>`,
}).map(([name, content]) => [name, strToU8(content)]))));

const browser = await chromium.launch({ channel: process.env.PREVIEW_SMOKE_BROWSER ?? "msedge" });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.route("**/*", route => route.request().url().startsWith(url + "/") ? route.continue() : route.abort());
  page.setDefaultTimeout(25000);
  const api = async (operation, input) => {
    const response = await page.request.post(url + "/api/preview", {
      headers: { origin: url }, data: { operation, ...input },
    });
    const body = await response.json();
    assert.ok(response.ok(), JSON.stringify(body));
    return body;
  };
  async function upload(name, buffer) {
    await page.goto(url + "/registry");
    await page.getByLabel("Файл реестра").setInputFiles({ name, mimeType: "application/octet-stream", buffer });
    await page.getByLabel(/Выбор листа/).selectOption("Лист3");
    await page.getByRole("button", { name: "Запустить обработку" }).click();
    const open = page.getByRole("link", { name: "Открыть процессы" });
    if (process.env.PREVIEW_SMOKE_STATE) {
      const href = await open.getAttribute("href");
      const id = new URL(href, url).searchParams.get("registryVersion");
      const state = JSON.parse(readFileSync(process.env.PREVIEW_SMOKE_STATE, "utf8"));
      const ready = state.registries[id].view.selectableProcesses;
      assert.ok(ready.length > 0);
      for (const row of ready) assert.equal(state.processes[row.processId].previewScreening.revisions.length, 1);
    }
    await open.click();
    await page.waitForURL("**/processes?registryVersion=*");
    const registryVersionId = new URL(page.url()).searchParams.get("registryVersion");
    const actual = await api("ReadWorkspace", { registryVersionId });
    return { registryVersionId, rows: actual.rows };
  }
  const officialName = "Реестр МЛХ.xlsm";
  if (process.env.PREVIEW_PILOT_EXCEL) {
    const pilot = await upload(officialName, readFileSync(process.env.PREVIEW_PILOT_EXCEL));
    const rows = pilot.rows.map(({ screening }) => ({
      row: screening.inputs.annual_instances.source.row, frequency: screening.inputs.annual_instances.value,
      hours: screening.inputs.hours_per_instance.value, v1: screening.v1, v2: screening.v2,
      annual: screening.annualLabor, reasons: screening.criteria,
    })).sort((a, b) => a.row - b.row);
    assert.deepEqual(rows.map(row => row.row), [9, 10, 11, 12, 14, 17]);
    const expected = row => {
      const frequency = row.frequency;
      const hours = frequency === null || row.hours === null ? null : frequency * row.hours;
      return [frequency === null || !Number.isInteger(frequency) || frequency === 0 ? null :
        frequency < 12 ? 1 : frequency < 52 ? 2 : frequency < 250 ? 3 : frequency < 1000 ? 4 : 5,
      hours === null ? null : hours < 100 ? 1 : hours < 500 ? 2 : hours < 2000 ? 3 : hours < 10000 ? 4 : 5];
    };
    for (const row of rows) assert.deepEqual([row.v1, row.v2], expected(row));
    assert.deepEqual(rows.find(row => row.row === 14), { row: 14, frequency: 1440, hours: 17.5,
      annual: "25200", v1: 5, v2: 5, reasons: { v1: null, v2: null } });
    await page.getByLabel("Сортировка").selectOption("source");
    await expect(page.getByRole("row")).toHaveCount(7);
    await expect(page.getByText("Ожидает расчёта", { exact: true }).filter({ visible: true })).toHaveCount(0);
    await page.screenshot({ path: path.join(artifacts, "pre-score-first-queue.png"), fullPage: true });
    writeFileSync(path.join(artifacts, "pre-score-pilot.json"), JSON.stringify(rows, null, 2));
    console.log("PASS: pilot six PROCESS rows, score table and first queue screenshot");
  }

  const { registryVersionId, rows } = await upload("pre-score-synthetic.xlsx", workbook);
  assert.equal(rows.length, 4);
  const control = rows.find(row => row.processName === "Контрольный процесс");
  const id = control.processId;
  assert.deepEqual([control.screening.v1, control.screening.v2, control.screening.annualLabor], [4, 3, "1200"]);
  for (const [name, reason] of [["Часы отсутствуют", "нет данных в реестре"], ["Часы неоднозначны", "нельзя однозначно"]]) {
    const row = rows.find(row => row.processName === name);
    assert.deepEqual([row.screening.v1, row.screening.v2], [4, null]);
    assert.ok(row.screening.criteria.v2.includes(reason));
    await expect(page.getByRole("row").filter({ hasText: name })).toContainText(reason);
  }
  const fractional = rows.find(row => row.processName === "Дробная частота");
  assert.deepEqual([fractional.screening.v1, fractional.screening.v2], [null, 1]);

  await page.getByRole("button", { name: control.processName }).click();
  const quick = page.getByRole("complementary", { name: control.processName });
  await expect(quick).toContainText("V1: 4 · V2: 3");
  await expect(quick).toContainText("Наблюдение: Бумажный документооборот");
  await expect(quick.getByRole("button", { name: "Из реестра · T9" })).toBeVisible();
  await page.getByRole("link", { name: "Открыть возможности процесса" }).click();
  const card = () => api("ReadOpportunity", { processId: id });
  const before = await card();
  assert.deepEqual(before.screening, control.screening);
  assert.equal(before.value, null);
  assert.match(before.screening.provenance.configHash, /^[a-f0-9]{64}$/);
  assert.match(before.screening.provenance.buildHash, /^[a-f0-9]{64}$/);
  assert.ok(before.screening.provenance.configVersion);
  assert.ok(before.screening.provenance.engineVersion);
  assert.ok(before.screening.provenance.trace.criteria.v1.outcome_pointer);
  assert.ok(before.screening.provenance.trace.criteria.v2.outcome_pointer);
  assert.ok(before.screening.provenance.trace.triage.outcome_pointer);
  const created = await api("CreateHypothesis", { processId: id, title: "Проверка истории скрининга", description: "Историческая оценка без VALUE" });
  const hypothesis = created.hypotheses.at(-1);
  const context = { processId: id, hypothesisId: hypothesis.id };
  const draft = await api("ReadHypothesis", context);
  const scoped = await api("DefineScope", { ...context, expectedRevision: draft.revision, scope: {
    target: "Контрольный сценарий", from: "2026-01-01", through: "2026-12-31", population: "Все случаи", caseUnit: "Случай",
    includedActions: "Обработка", includedStages: "Первый этап", includedCases: "Все", excludedActions: "", excludedStages: "", excludedCases: "", systems: "", organizations: "" } });
  const assessed = await api("CalculateFeasibility", { ...context, expectedRevision: scoped.revision });
  assert.equal(assessed.opportunity.value, null);
  const feasibilityId = assessed.hypothesis.result.id;
  assert.deepEqual(before.registrySignals.map(s => [s.criterion, s.kind, s.source.cell]), [["V3", "direct", "T9"], ["V3", "observation", "P9"]]);
  await expect(page.getByText("Годовая трудоёмкость: 1200 чел.-ч")).toBeVisible();
  await expect(page.getByText("35%", { exact: false })).toBeVisible();
  await expect(page.getByText("Наблюдение: Бумажный документооборот")).toBeVisible();
  await expect(page.getByText("Нет данных в реестре", { exact: true })).toHaveCount(2);
  await page.getByRole("button", { name: "Из реестра · T9" }).click();
  await expect(page.getByRole("dialog")).toContainText("T9");
  await page.getByRole("button", { name: "Закрыть источник" }).click();
  await page.getByRole("button", { name: "Данные и источники" }).click();
  await page.getByLabel("Новое значение").fill("100");
  await page.getByLabel("Источник исправления").fill("Контрольный замер частоты");
  await page.getByLabel("Владелец, подтверждающий исправление").fill(owner);
  await page.getByLabel("Основание полномочий для исправления").fill("Тестовое назначение");
  await page.getByLabel("Подтверждаю исправление от имени владельца процесса.").check();
  await page.getByRole("button", { name: "Подтвердить и пересчитать скрининг" }).click();
  await expect(page.getByText("Годовая трудоёмкость: 200 чел.-ч")).toBeVisible();
  const after = await card();
  assert.deepEqual([after.screening.v1, after.screening.v2], [3, 2]);
  assert.deepEqual(after.screeningHistory[0], before.screening);
  assert.equal(after.screeningHistory.length, 2);
  assert.equal(after.value, null);
  const historical = await api("ReadHypothesis", { ...context, snapshot: feasibilityId });
  assert.equal(historical.opportunity.value, null);
  assert.deepEqual(historical.opportunity.screening, before.screening);
  assert.deepEqual(historical.opportunity.screeningHistory, before.screeningHistory);
  await page.reload();
  await expect(page.getByText("Годовая трудоёмкость: 200 чел.-ч")).toBeVisible();
  await page.getByRole("button", { name: "История" }).click();
  await expect(page.getByText("Из реестра · V1: 4 · V2: 3")).toBeVisible();
  await page.getByRole("link", { name: "К списку процессов" }).click();
  await expect(page.getByRole("row").filter({ hasText: control.processName })).toContainText("V1: 3 · V2: 2");
  if (!(await quick.isVisible())) await page.getByRole("button", { name: control.processName }).click();
  await expect(quick).toContainText("V1: 3 · V2: 2");
  const latest = await api("ReadWorkspace", { registryVersionId });
  assert.deepEqual(latest.rows.find(row => row.processId === id).screening, after.screening);
  assert.deepEqual((await card()).screeningHistory, after.screeningHistory);
  console.log("PASS: synthetic screening, missing/invalid data, signals, correction and persisted history");
} finally {
  await browser.close();
}
