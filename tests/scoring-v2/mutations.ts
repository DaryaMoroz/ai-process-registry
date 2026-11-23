import { parseDocument, type Document } from "yaml";
import { loadConfigV2, type LoadedConfigCandidate } from "../../src/server/scoring-v2/loader";
import { FROZEN_PACKAGE } from "../../src/server/scoring-v2/profile";
import { fixtureIdentity, frozenBytes, frozenSources } from "./helpers";
export const frozenCandidate = (): LoadedConfigCandidate => {
  const result = loadConfigV2({ sourceLocator: "frozen", bytes: frozenBytes(), sources: frozenSources() });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.candidate;
};
export function mutate(change: (doc: Document) => void): LoadedConfigCandidate {
  const doc = parseDocument(frozenBytes().toString("utf8"), { intAsBigInt: true });
  change(doc);
  const bytes = Buffer.from(doc.toString());
  const result = loadConfigV2({ sourceLocator: "test:mutation", bytes, sources: frozenSources() }, { ...FROZEN_PACKAGE, id: "test:mutation", configSha256: fixtureIdentity(bytes).configSha256 });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.candidate;
}
