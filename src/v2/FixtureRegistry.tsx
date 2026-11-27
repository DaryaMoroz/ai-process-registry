"use client";

import { RegistryPage } from "@/features/registry/RegistryPage";
import type { Api } from "@/shared/api";
import type { RegistryProcessingView, WorkbookMetadataResult } from "@/shared/contracts";
import { allowsV2, type Capability } from "./contracts";
import { registryVersion } from "./fixture-read";

const metadata: WorkbookMetadataResult = {
  registryVersionId: registryVersion, fileName: "fixture.xlsx", fileExtension: "xlsx", fileSize: 12000,
  checksum: "a".repeat(64), profileId: "registry_mlh", mappingVersion: "1.0.0",
  availableSheets: [{ name: "Реестр" }, { name: "С замечаниями" }, { name: "Несовместимый лист" }],
  defaultSheet: "Реестр", selectedSheet: "Реестр", state: "READING",
};
const stateBySheet: Record<string, RegistryProcessingView["state"]> = {
  "Реестр": "VALID", "С замечаниями": "WARNING", "Несовместимый лист": "ERROR",
};
export function fixtureRegistryAdapter(capability: Capability): Api {
  let run = 0;
  let result: RegistryProcessingView | null = null;
  const unavailable = async (): Promise<never> => { throw new Error("Операция недоступна в демонстрационных данных."); };
  return {
    async upload() { return structuredClone(metadata); },
    async selectSheet(id, sheet) {
      if (id !== registryVersion || !Object.hasOwn(stateBySheet, sheet) || !allowsV2(capability)) return unavailable();
      const state = stateBySheet[sheet];
      result = { ...metadata, selectedSheet: sheet, processingRunId: "fixture-run-" + ++run, state,
        canContinue: state === "VALID" || state === "WARNING", selectableProcesses: [],
        issues: state === "WARNING" ? [{ id: "fixture-warning", severity: "WARNING", code: "FIXTURE_WARNING",
          message: "В демонстрационном реестре есть замечание к данным.", sourceReferenceIds: [] }] : [],
        error: state === "ERROR" ? { code: "INCOMPATIBLE_SHEET", message: "Лист несовместим с профилем реестра." } : null,
      };
      return { ...result, state: "READING", canContinue: false, issues: [], error: null };
    },
    async readRegistry(id) {
      if (id !== registryVersion || !result || !allowsV2(capability)) return unavailable();
      return structuredClone(result);
    },
    openProcess: unavailable, readProcess: unavailable, retryScore: unavailable, readSource: unavailable,
  };
}
import { useState } from "react";

export function fixtureRegistryEntry(capability: Capability, registry: RegistryProcessingView): string | null {
  if (!allowsV2(capability) || !registry.canContinue || registry.registryVersionId !== registryVersion ||
    (registry.state !== "VALID" && registry.state !== "WARNING")) return null;
  return "/processes?" + new URLSearchParams({ registryVersion: registry.registryVersionId });
}
export function FixtureRegistry({ capability }: { capability: Capability }) {
  const [api] = useState(() => fixtureRegistryAdapter(capability));
  return <RegistryPage api={api} fixture={{
    sessionKey: "registry-v2-fixture-upload",
    entry: registry => fixtureRegistryEntry(capability, registry),
  }} />;
}
