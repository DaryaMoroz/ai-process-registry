import { describe, expect, it } from "vitest";
import { fixtureRegistryAdapter, fixtureRegistryEntry } from "@/v2/FixtureRegistry";
import { validSnapshot, type AxisSnapshot } from "@/v2/contracts";
import { latestRead, localCapability, processPath, readFixture } from "@/v2/fixture-read";
import { parseRoute } from "@/v2/routes";
import { deferred, registry } from "./helpers";
import { slice02SnapshotFixture } from "../fixtures/contracts";

const enabled = localCapability("1");
const process = processPath.split("/").at(-1)!;
const hypothesis = "v2-fixture-hypothesis";
const detail = ["processes", process, "hypotheses", hypothesis];

describe("CX-V2-01", () => {
  it("requires the local flag and exact contract before reading v2 fixtures", async () => {
    const route = parseRoute(["processes", process], {})!;
    const source = () => { throw new Error("The transport must never run"); };
    for (const capability of [localCapability(undefined), { ...enabled, contractVersion: "1.1" }]) {
      expect(await readFixture(capability, route, source)).toMatchObject({ error: { code: "CAPABILITY_DISABLED" } });
    }
    expect(await readFixture(enabled, route)).toMatchObject({ readState: "READY" });
  });

  it("validates supported path shapes and exact assessment return context", async () => {
    const selection = { version: "hypothesis-current", scope: "scope-current" };
    const route = parseRoute(detail, selection)!;
    expect(await readFixture(enabled, route)).toMatchObject({ readState: "READY", context: { kind: "FEASIBILITY" } });
    const link = "/" + detail.join("/") + "?" + new URLSearchParams(selection);
    expect(parseRoute(["interviews"], { ...selection, process, hypothesis, returnTo: link })).not.toBeNull();
    expect(parseRoute(["interviews"], { ...selection, process, hypothesis, returnTo: link.replace("scope-current", "foreign") })).toBeNull();
    expect(parseRoute(["interviews"], { returnTo: "//example.com" })).toBeNull();
    expect(parseRoute(["interviews"], { returnTo: "/processes/%2Fexample.com" })).toBeNull();
    expect(parseRoute(detail, { scope: ["a", "b"] })).toBeNull();
    expect(parseRoute(["processes", process, "unrecognized"], {})).toBeNull();
    expect(await readFixture(enabled, parseRoute(detail, { scope: "foreign" })!)).toMatchObject({ error: { code: "NOT_FOUND" } });
  });

  it("CT-02 and FX-C03 reject legacy, wrong stage and wrong axis contexts without fallback", async () => {
    for (const path of [["processes", process], detail]) {
      const route = parseRoute(path, {})!;
      const ready = await readFixture(enabled, route);
      if (ready.readState !== "READY" || !ready.snapshot || !ready.context) throw new Error("Missing fixture");
      const snapshot: AxisSnapshot = ready.snapshot;
      const wrongContext = ready.context.kind === "VALUE"
        ? { ...ready.context, baselineRef: { ...ready.context.baselineRef, version: "999" } }
        : { ...ready.context, hypothesisVersionRef: { ...ready.context.hypothesisVersionRef, version: "999" },
            scopeRef: { ...ready.context.scopeRef, version: "999" } };
      expect(validSnapshot(snapshot, ready.context)).toBe(true);
      expect(validSnapshot(snapshot, wrongContext)).toBe(false);
      for (const input of [slice02SnapshotFixture, { ...snapshot, context: wrongContext },
        { ...snapshot, snapshot: { ...snapshot.snapshot, evidenceStage: "INVALID" } }]) {
        expect(await readFixture(enabled, route, () => input)).toMatchObject({ readState: "ERROR", error: { code: "CONTRACT_ERROR" } });
      }
      expect(await readFixture(enabled, route, () => { throw new Error("internal stack"); })).toEqual({
        readState: "ERROR", error: { code: "READ_ERROR", message: "Не удалось прочитать демонстрационные данные." },
      });
    }
  });

  it("FX-L06 publishes only the latest response when A → B → A resolves out of order", async () => {
    const pending = [deferred<string>(), deferred<string>(), deferred<string>()];
    const reader = latestRead<string>();
    const published: string[] = [];
    const requests = pending.map(value => reader.run(() => value.promise, result => published.push(result)));
    pending[2].resolve("A, latest");
    pending[1].resolve("B");
    pending[0].resolve("A, stale");
    await Promise.all(requests);
    expect(published).toEqual(["A, latest"]);
  });

  it("R-01…R-05 use the Slice 01 processing contract and only enter v2 for authorized fixture results", async () => {
    const adapter = fixtureRegistryAdapter(enabled);
    const metadata = await adapter.upload({} as File);
    await expect(adapter.readRegistry(metadata.registryVersionId)).rejects.toThrow();
    expect(fixtureRegistryEntry(enabled, registry())).toBeNull();
    for (const [sheet, state, canContinue] of [
      ["Реестр", "VALID", true], ["С замечаниями", "WARNING", true], ["Несовместимый лист", "ERROR", false],
    ] as const) {
      const processing = await adapter.selectSheet(metadata.registryVersionId, sheet);
      expect(processing.state).toBe("READING");
      expect(fixtureRegistryEntry(enabled, processing)).toBeNull();
      const result = await adapter.readRegistry(metadata.registryVersionId);
      expect(result).toMatchObject({ state, canContinue, processingRunId: processing.processingRunId });
      expect(Boolean(fixtureRegistryEntry(enabled, result))).toBe(canContinue);
      expect(fixtureRegistryEntry(localCapability(undefined), result)).toBeNull();
    }
  });
});
