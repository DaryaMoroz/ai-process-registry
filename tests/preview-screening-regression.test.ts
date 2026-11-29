import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { columns } from "../src/server/registry/profile";
import { RegistryService } from "../src/server/service";
import { service } from "../src/server/runtime";
import { readWorkspace, readScreenedOpportunity, correctScreening, directory } from "../src/server/preview/service";
import { hypothesisOperation } from "../src/server/preview/hypotheses";
import { previewConfig } from "../src/server/preview/scoring";
import { refreshScreening } from "../src/server/preview/screening";
import { literal, synthetic, tempStore } from "./helpers";

vi.mock("../src/server/runtime", () => ({ service: vi.fn() }));
const warning = "HOURS_PER_INSTANCE_SEMANTIC_VERIFICATION_REQUIRED";
const owner = "Тестовый владелец";

function legacyRegistry(registryService: RegistryService) {
  const bytes = synthetic({ headers: [...columns.map(c => c.header), "Доля ручной работы, %"], rows: {
    9: literal("A9", "Отдел") + literal("D9", "Процесс") + literal("E9", owner) + literal("K9", 2) + literal("L9", 600) + literal("T9", 35),
  } });
  const meta = registryService.upload(bytes, "legacy.xlsx");
  const selected = registryService.selectSheet(meta.registryVersionId, "Лист3");
  registryService.processSheet(meta.registryVersionId, selected.runId); // legacy import without preview callback
  const id = registryService.readRegistry(meta.registryVersionId).selectableProcesses[0].processId;
  return { bytes, id, registryId: meta.registryVersionId };
}

describe("PRE-SCORE targeted regression", () => {
  it("B-01 migrates old extra headers, preserves identities and previous revisions; R-01/R-02 preserve warnings and provenance", async () => {
    const storage = tempStore();
    try {
      const registryService = new RegistryService(storage.store);
      vi.mocked(service).mockReturnValue(registryService);
      const { bytes, id, registryId } = legacyRegistry(registryService);
      const before = storage.store.read().processes[id];
      storage.store.transaction(db => {
        const p = db.processes[id];
        const row = db.registries[registryId].sheets[p.sheetName].rows.find(r => r.sourceRowId === p.sourceRowId)!;
        expect(row.cells.find(c => c.coordinate === "T9")?.officialHeader).toBe("");
        p.facts.push({ factId: randomUUID(), analysisUnitId: p.analysisUnit.analysisUnitId,
          field: "hours_per_instance_semantic_verification_required", value: true, unit: null,
          factStatus: "Confirmed", sourceType: "registry", sourceReferenceIds: [] });
      });
      const first = await readWorkspace(registryId);
      const screen = first.rows[0].screening!;
      expect(first.rows[0].registrySignals).toEqual(expect.arrayContaining([expect.objectContaining({ criterion: "V3", kind: "direct", value: "35%", source: expect.objectContaining({ cell: "T9" }) })]));
      expect(screen.warnings).toContain(warning);
      expect([screen.v1, screen.v2]).toEqual([4, 3]);
      expect(screen.provenance).toMatchObject({ configHash: expect.stringMatching(/^[a-f0-9]{64}$/), buildHash: expect.stringMatching(/^[a-f0-9]{64}$/), engineVersion: expect.any(String), trace: expect.objectContaining({ criteria: expect.any(Object), triage: expect.any(Object) }) });
      const saved = storage.store.read().processes[id];
      expect(saved.analysisUnit).toEqual(before.analysisUnit);
      expect(saved.sourceRowId).toBe(before.sourceRowId);
      expect(storage.store.readOriginal(registryId)).toEqual(Buffer.from(bytes));
      // Simulate a record persisted by the preceding PRE-SCORE patch, lacking the migration marker.
      storage.store.transaction(db => {
        const p = db.processes[id];
        delete p.previewScreening!.signalsVersion;
        p.previewScreening!.signals = [];
        const row = db.registries[registryId].sheets[p.sheetName].rows.find(r => r.sourceRowId === p.sourceRowId)!;
        row.cells.find(c => c.coordinate === "T9")!.officialHeader = "";
      });
      const migrated = await readWorkspace(registryId);
      expect(migrated.rows[0].registrySignals).toEqual(first.rows[0].registrySignals);
      expect((await readScreenedOpportunity(id)).screeningHistory).toEqual([screen]);
      const corrected = await correctScreening(id, { expectedScreening: screen.id, correction: { field: "annual_instances", value: "100", evidence: "Контрольный замер", declaration: { owner, authority: "Тест", accepted: true } } });
      expect(corrected.screening?.warnings).toContain(warning);
      expect(corrected.screeningHistory[0]).toEqual(screen);
      expect(corrected.screeningHistory).toHaveLength(2);
      expect(corrected.value).toBeNull();
    } finally { storage.cleanup(); vi.clearAllMocks(); }
  });

  it("B-01 restores cached sheet during processing, without creating another process", async () => {
    const storage = tempStore();
    try {
      const registryService = new RegistryService(storage.store);
      vi.mocked(service).mockReturnValue(registryService);
      const { id, registryId } = legacyRegistry(registryService);
      const runtime = await previewConfig();
      const selected = registryService.selectSheet(registryId, "Лист3");
      registryService.processSheet(registryId, selected.runId, (process, row, registry) => {
        process.previewScreening = refreshScreening(runtime, row, registry, process);
      });
      const view = registryService.readRegistry(registryId);
      expect(view.selectableProcesses.map(p => p.processId)).toEqual([id]);
      const saved = storage.store.read().processes[id].previewScreening!;
      expect(saved.signals).toEqual(expect.arrayContaining([expect.objectContaining({ criterion: "V3", value: "35%" })]));
      expect(saved.revisions).toHaveLength(1);
      expect(saved.revisions[0].warnings).toEqual([]);
    } finally { storage.cleanup(); vi.clearAllMocks(); }
  });

  it("B-02 uses captured screening for FEASIBILITY without VALUE; legacy missing capture stays unknown", async () => {
    const storage = tempStore();
    try {
      const registryService = new RegistryService(storage.store);
      vi.mocked(service).mockReturnValue(registryService);
      const { id } = legacyRegistry(registryService);
      const first = await readScreenedOpportunity(id);
      const created = await hypothesisOperation(id, { operation: "CreateHypothesis", title: "Гипотеза", description: "Проверка истории" });
      if (!("hypotheses" in created)) throw new Error("Expected workspace");
      const hypothesisId = created.hypotheses[0].id;
      const context = { hypothesisId };
      const draft = await hypothesisOperation(id, { ...context, operation: "ReadHypothesis" });
      if (!("revision" in draft)) throw new Error("Expected assessment");
      const scoped = await hypothesisOperation(id, { ...context, operation: "DefineScope", expectedRevision: draft.revision,
        scope: { target: "Проверка", from: "2026-01-01", through: "2026-12-31", population: "Все случаи", caseUnit: "Случай",
          includedActions: "Обработка", includedStages: "Этап", includedCases: "Все", excludedActions: "", excludedStages: "", excludedCases: "", systems: "", organizations: "" } });
      if (!("revision" in scoped)) throw new Error("Expected assessment");
      const evaluated = await hypothesisOperation(id, { ...context, operation: "CalculateFeasibility", expectedRevision: scoped.revision });
      if (!("hypothesis" in evaluated)) throw new Error("Expected assessment");
      const snapshot = evaluated.hypothesis.result!.id;
      expect(evaluated.opportunity.value).toBeNull();
      await correctScreening(id, { expectedScreening: first.screening!.id, correction: { field: "annual_instances", value: "100", evidence: "Замер", declaration: { owner, authority: "Тест", accepted: true } } });
      const historical = await hypothesisOperation(id, { ...context, operation: "ReadHypothesis", snapshot });
      expect(historical.opportunity.screening).toEqual(first.screening);
      expect(historical.opportunity.screeningHistory).toEqual(first.screeningHistory);
      // Convert this test-only fixture to the old on-disk schema. Never rewrite a real historical record.
      const file = path.join(directory(id), hypothesisId, snapshot + ".json");
      const legacy = JSON.parse(readFileSync(file, "utf8"));
      delete legacy.screening; delete legacy.screeningHistory;
      writeFileSync(file, JSON.stringify(legacy));
      const old = await hypothesisOperation(id, { ...context, operation: "ReadHypothesis", snapshot });
      expect(old.opportunity.value).toBeNull();
      expect(old.opportunity.screening).toBeNull();
      expect(old.opportunity.screeningHistory).toEqual([]);
    } finally { storage.cleanup(); vi.clearAllMocks(); }
  });
});
