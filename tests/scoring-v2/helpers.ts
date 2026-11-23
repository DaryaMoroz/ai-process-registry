import { readFileSync } from "node:fs";
import { FROZEN_PACKAGE } from "../../src/server/scoring-v2/profile";
import { loadConfigV2, sha256, type LoadedConfigCandidate, type PackageIdentity } from "../../src/server/scoring-v2/loader";

export const frozenBytes = () => readFileSync("scoring_config_v2.0.yaml");
export const frozenSources = () => FROZEN_PACKAGE.sources.map(source => ({ name: source.name, bytes: readFileSync(source.name) }));
export function fixtureIdentity(bytes: Uint8Array): PackageIdentity {
  return { id: "test-only-mutation-package", configSha256: sha256(new TextDecoder().decode(bytes).replace(/\r\n/g, "\n")), sources: [] };
}
export function loadText(text: string) {
  const bytes = Buffer.from(text);
  return loadConfigV2({ sourceLocator: "test:fixture", bytes, sources: [] }, fixtureIdentity(bytes));
}
export function candidate(text: string): LoadedConfigCandidate {
  const result = loadText(text);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.candidate;
}
