import { afterEach, describe, expect, it, vi } from "vitest";
import { RegistryService } from "../src/server/service";
import { configuredHypothesisProvider, generateHypotheses } from "../src/server/preview/hypothesis-generation";
import { importOfficial, tempStore } from "./helpers";

const approved = new Set(["P04", "P13"]);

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
    expect(await generateHypotheses({ ...process, sourceFacts: [] }, approved, provider)).toEqual({
      status: "NO_MATCH", hypotheses: [],
    });
    expect(provider).not.toHaveBeenCalled();
  });

  it("rejects unapproved, unrelated, duplicate and malformed model replies as a whole", async () => {
    const process = mlhProcess();
    for (const reply of [{ patternIds: ["P04", "H02-M05"] }, { patternIds: ["P02"] }, { patternIds: ["P04", "P04"] },
      { patternIds: ["P13"], savings: "40%" }, { patternIds: "P04" }]) {
      await expect(generateHypotheses(process, approved, async () => reply)).rejects.toMatchObject({
        code: "HYPOTHESIS_PROVIDER_RESPONSE_INVALID",
      });
    }
    expect((await generateHypotheses(process, approved, async () => ({ patternIds: [] }))).status).toBe("NO_MATCH");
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
    await expect(generateHypotheses(process, approved, configuredHypothesisProvider)).rejects.toMatchObject({ code: "HYPOTHESIS_PROVIDER_RESPONSE_INVALID" });
    fetch.mockResolvedValueOnce(new Response(null, { status: 403 }));
    await expect(generateHypotheses(process, approved, configuredHypothesisProvider)).rejects.toMatchObject({ code: "HYPOTHESIS_PROVIDER_UNAVAILABLE" });
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});
