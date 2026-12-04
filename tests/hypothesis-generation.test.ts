import { afterEach, describe, expect, it, vi } from "vitest";
import { RegistryService } from "../src/server/service";
import { approvedHypothesisPatterns, configuredHypothesisProvider, generateHypotheses } from "../src/server/preview/hypothesis-generation";
import { importOfficial, official, tempStore } from "./helpers";
import { patternRules } from "../src/server/preview/hypothesis-patterns";
import { columns } from "../src/server/registry/profile";

const approved = new Set(["P04", "P13"]);
const allApproved = new Set(Array.from({ length: 20 }, (_, i) => "P" + String(i + 1).padStart(2, "0")));

function mlhProcess() {
  const temporary = tempStore();
  try {
    const registry = new RegistryService(temporary.store);
    const row = importOfficial(registry).selectableProcesses.find(item => item.processName.includes("лесосеменного"))!;
    return registry.readProcess(row.processId);
  } finally {
    temporary.cleanup();
  }
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("HYP-03", () => {
  it.each([
    { value: undefined, expected: [...allApproved] },
    { value: "", expected: [] },
    { value: "   ", expected: [] },
    { value: " P03, P20, P99, P03, H02-M05 ", expected: ["P03", "P20"] },
  ])("selects supported patterns for approval setting $value", ({ value, expected }) => {
    vi.stubEnv("REGISTRY_HYP_APPROVED_PATTERNS", value);
    expect([...approvedHypothesisPatterns()]).toEqual(expected);
  });

  it("uses the actual МЛХ row, keeps evidence and literature separate and leaves scoring alone", async () => {
    const process = mlhProcess();
    const provider = vi.fn(async () => ({ patternIds: ["P13", "P04"] }));
    const result = await generateHypotheses(process, approved, provider);
    expect(result.status).toBe("GENERATED");
    expect(provider).toHaveBeenCalledWith({
      processName: process.processName, options: [
        expect.objectContaining({ patternId: "P04", object: "Данные от подведомственных ИОГВ учреждений" }),
        expect.objectContaining({ patternId: "P13", object: "Отчет" }),
      ],
    });
    expect(result.hypotheses.map(item => item.knowledge.patternId)).toEqual(["P13", "P04"]);
    const first = result.hypotheses[0];
    expect(first.evidence).toMatchObject({ value: "Отчет", sourceReferenceIds: [expect.any(String)] });
    expect(first.problem).toMatch(/^Проверить/);
    expect(first.missingData).toHaveLength(3);
    expect(first).not.toHaveProperty("score");
    expect(process.activeScoreSnapshot).toBeNull();
  });

  it("makes no model request without approved canonical patterns or relevant known facts", async () => {
    const process = mlhProcess();
    const provider = vi.fn();
    expect(await generateHypotheses(process, new Set(["H02-M05", "P99"]), provider)).toEqual({
      status: "NO_APPROVED_PATTERNS", hypotheses: [],
    });
    const sourceFacts = [{ label: "Результат на выходе", value: "без данных", factStatus: "Confirmed" as const, sourceReferenceIds: ["cell"] }];
    expect(await generateHypotheses({ ...process, sourceFacts }, approved, provider)).toMatchObject({
      status: "NO_MATCH", hypotheses: [], guidance: [expect.stringContaining("вход"), expect.stringContaining("результат"), expect.any(String)],
    });
    expect(provider).not.toHaveBeenCalled();
  });

  it("rejects unapproved, unrelated, duplicate and malformed model replies as a whole", async () => {
    const process = mlhProcess();
    for (const reply of [{ patternIds: ["P04", "H02-M05"] }, { patternIds: ["P02"] }, { patternIds: ["P04", "P04"] },
      { patternIds: ["P13"], savings: "40%" }, { patternIds: "P04" }]) {
      const result = await generateHypotheses(process, approved, async () => reply);
      expect(result).toMatchObject({
        selection: "LOCAL", providerMessage: "Модель вернула ответ, который не прошёл проверку.",
        hypotheses: [{ knowledge: { patternId: "P04" } }],
      });
    }
    expect(await generateHypotheses(process, approved, async () => ({ patternIds: [] }))).toMatchObject({
      status: "GENERATED", selection: "LOCAL", providerMessage: "Модель не выбрала ни одного варианта.",
    });
  });

  it("has a source-backed matching route for each approved canonical ID", async () => {
    const examples = [
      "Копирование актов", "Согласование плана", "Повторный ввод данных", "Разные форматы отчёта",
      "Поэтапная проверка документов", "Передача документов в отдел", "Категории дел", "Очередь заявлений",
      "Распределение работы", "Дублирование функций", "Централизация закупок", "Разграничение полномочий",
      "Автозаполнение договора", "Выгрузка заявлений из АИС", "Маршрут обработки решения", "Ручной ввод сведений",
      "Проверка реквизитов договора", "Категория риска объектов", "Уведомление заявителя", "Возвраты заявок",
    ];
    const process = mlhProcess();
    expect(patternRules.map(rule => rule.id)).toEqual([...allApproved]);
    for (const [index, rule] of patternRules.entries()) {
      const value = examples[index];
      const label = columns.find(column => column.field === rule.fields[0])!.header.replaceAll("*", "");
      const sourceFacts = [{ label, value, factStatus: "Confirmed" as const, sourceReferenceIds: ["cell"] }];
      const provider = vi.fn(async () => ({ patternIds: [rule.id] }));
      const result = await generateHypotheses({ ...process, sourceFacts }, new Set([rule.id, "H02-M05"]), provider);
      expect(provider).toHaveBeenCalledWith(expect.objectContaining({ options: [
        expect.objectContaining({ patternId: rule.id, object: value, basis: "signal" }),
      ] }));
      expect(result.hypotheses).toMatchObject([{ knowledge: { patternId: rule.id }, evidence: { value, sourceReferenceIds: ["cell"] } }]);
    }
  });

  it("uses the configured HTTP adapter and reports malformed or unavailable responses", async () => {
    vi.stubEnv("REGISTRY_HYP_LLM_URL", "http://127.0.0.1:9030/api");
    vi.stubEnv("REGISTRY_HYP_LLM_AUTH", "api-key");
    vi.stubEnv("REGISTRY_HYP_LLM_API_KEY", "test-key");
    vi.stubEnv("REGISTRY_HYP_LLM_MODEL", "test-model");
    vi.stubEnv("REGISTRY_HYP_LLM_USER_AGENT", "test-agent");
    const fetch = vi.fn<typeof globalThis.fetch>();
    vi.stubGlobal("fetch", fetch);
    fetch.mockResolvedValueOnce(Response.json({ choices: [{ message: { content: '{"patternIds":["P04"]}' } }] }, { status: 201 }));
    const process = mlhProcess();
    expect((await generateHypotheses(process, approved, configuredHypothesisProvider)).status).toBe("GENERATED");
    const [, request] = fetch.mock.calls[0];
    expect(new Headers(request?.headers).get("X-API-Key")).toBe("test-key");
    expect(JSON.parse(String(request?.body))).toMatchObject({ model: "test-model", stream: false });
    fetch.mockResolvedValueOnce(Response.json({ choices: [{ message: { content: "not JSON" } }] }));
    expect(await generateHypotheses(process, approved, configuredHypothesisProvider)).toMatchObject({
      selection: "LOCAL", providerMessage: expect.stringContaining("не прошёл проверку"),
    });
    fetch.mockResolvedValueOnce(new Response(null, { status: 403 }));
    expect(await generateHypotheses(process, approved, configuredHypothesisProvider)).toMatchObject({ selection: "LOCAL" });
    expect(fetch).toHaveBeenCalledTimes(3);
    fetch.mockRejectedValueOnce(new DOMException("timeout", "TimeoutError"))
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: '{"patternIds":["P04"]}' } }] }));
    expect((await generateHypotheses(process, approved, configuredHypothesisProvider)).selection).toBeUndefined();
    fetch.mockResolvedValueOnce(new Response(null, { status: 503 })).mockRejectedValueOnce(new TypeError("connect"));
    expect(await generateHypotheses(process, approved, configuredHypothesisProvider)).toMatchObject({
      selection: "LOCAL", providerMessage: expect.stringContaining("недоступен"),
    });
    expect(fetch).toHaveBeenCalledTimes(7);
    fetch.mockRejectedValueOnce(new DOMException("timeout", "TimeoutError"))
      .mockRejectedValueOnce(new DOMException("timeout", "TimeoutError"));
    expect(await generateHypotheses(process, approved, configuredHypothesisProvider)).toMatchObject({
      selection: "LOCAL", providerMessage: expect.stringContaining("не ответил вовремя"),
    });
    expect(fetch).toHaveBeenCalledTimes(9);
  });

  it("runs selection on both МЛХ sheets and keeps pilot rows 14 and 17 actionable", async () => {
    const temporary = tempStore();
    const registry = new RegistryService(temporary.store);
    try {
      for (const sheet of ["Лист3", "10_МЛХ"]) {
        const metadata = registry.upload(official(), "Реестр МЛХ.xlsm");
        const processing = registry.selectSheet(metadata.registryVersionId, sheet);
        registry.processSheet(metadata.registryVersionId, processing.runId);
        const processes = registry.readRegistry(metadata.registryVersionId).selectableProcesses;
        expect(processes).toHaveLength(sheet === "Лист3" ? 6 : 217);
        let candidates = 0, clarification = 0, local = 0;
        const unclassified: number[] = [];
        for (const { processId } of processes) {
          const process = registry.readProcess(processId);
          const { rowNumber } = process.sourceRegistry;
          const result = await generateHypotheses(process, allApproved, async ({ options }) => {
            if (sheet === "Лист3" && rowNumber === 17) throw new TypeError("simulated provider failure");
            return { patternIds: options.slice(0, 2).map(option => option.patternId) };
          });
          if (result.hypotheses.length) candidates++;
          else {
            clarification++;
            unclassified.push(rowNumber);
            expect(result.guidance?.length).toBeGreaterThan(0);
          }
          if (result.selection === "LOCAL") local++;
          for (const hypothesis of result.hypotheses) {
            expect(allApproved.has(hypothesis.knowledge.patternId)).toBe(true);
            expect(process.sourceFacts).toContainEqual(expect.objectContaining({
              value: hypothesis.evidence.value, sourceReferenceIds: hypothesis.evidence.sourceReferenceIds,
            }));
          }
          if (sheet === "Лист3" && rowNumber === 14) expect(result.hypotheses.length).toBeGreaterThan(0);
          if (sheet === "Лист3" && rowNumber === 17) expect(result).toMatchObject({ selection: "LOCAL" });
        }
        console.info(JSON.stringify({ sheet, processes: processes.length, candidates, clarification, local, unclassified }));
      }
    } finally {
      temporary.cleanup();
    }
  }, 45_000);
});
