import { createHash } from "node:crypto";
import { open } from "node:fs/promises";
import { isAlias, isMap, isNode, isScalar, isSeq, LineCounter, parseAllDocuments, Parser, type CST, type Node } from "yaml";
import { diagnostic, pointerPart, sortedDiagnostics, type Diagnostic } from "./diagnostics";
import { decimal, NumericFailure, type ExactDecimal } from "./numeric";
import { FROZEN_PACKAGE, LOADER_PROFILE } from "./profile";

export type ConfigValue = null | string | boolean | ExactDecimal | readonly ConfigValue[] | ConfigObject;
export type ConfigObject = { readonly [key: string]: ConfigValue };
export type SourceLocation = Readonly<{ start: number; end: number; line: number; column: number }>;
export type CapturedNode = Readonly<{
  path: string;
  role: "key" | "value";
  kind: "map" | "sequence" | "string" | "boolean" | "null" | "number";
  location: SourceLocation;
  raw: string;
  normalization?: "score-key-v1";
}>;
export type PackageIdentity = Readonly<{
  id: string;
  configSha256: string;
  sources: readonly Readonly<{ name: string; version: string; sha256: string }>[];
}>;
export type CapturedSource = Readonly<{
  name: string;
  version: string;
  rawSha256: string;
  canonicalSha256: string;
  rawBytesBase64: string;
  canonicalText: string;
}>;
declare const candidateBrand: unique symbol;
export type LoadedConfigCandidate = Readonly<{
  readonly [candidateBrand]: true;
  sourceLocator: string;
  rawBytesBase64: string;
  rawSha256: string;
  canonicalText: string;
  canonicalSha256: string;
  packageIdentity: PackageIdentity;
  sources: readonly CapturedSource[];
  parserProfile: typeof LOADER_PROFILE;
  value: ConfigValue;
  ast: readonly CapturedNode[];
}>;
export type LoadResult = Readonly<{ ok: true; candidate: LoadedConfigCandidate }> | Readonly<{ ok: false; diagnostics: readonly Diagnostic[] }>;

const issuedCandidates = new WeakSet<object>();
export const isLoadedCandidate = (value: unknown): value is LoadedConfigCandidate => !!value && typeof value === "object" && issuedCandidates.has(value);
export const sha256 = (value: Uint8Array | string): string => createHash("sha256").update(value).digest("hex");

class LoadProblem extends Error {
  constructor(readonly item: Diagnostic) { super(item.message); }
}
function reject(code: string, path: string, message: string, category: Diagnostic["category"] = "CONFIG", phase: Diagnostic["phase"] = "syntax"): never {
  throw new LoadProblem(diagnostic(phase, code, path, message, { category }));
}
function capture(bytes: Uint8Array, path: string): { rawBytesBase64: string; rawSha256: string; canonicalText: string; canonicalSha256: string } {
  if (bytes.byteLength > LOADER_PROFILE.yamlBytes) reject("YAML_BYTES", path, "Artifact exceeds 1 MiB.", "RESOURCE", "capture");
  const copy = Buffer.from(bytes); // Caller mutation cannot change the captured package.
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(copy); }
  catch { return reject("INVALID_UTF8", path, "Artifact must be strict UTF-8.", "CONFIG", "capture"); }
  const canonicalText = text.replace(/\r\n/g, "\n");
  return { rawBytesBase64: copy.toString("base64"), rawSha256: sha256(copy), canonicalText, canonicalSha256: sha256(canonicalText) };
}

/** Before recursive YAML composition, inspect the CST iteratively. Keys count as AST nodes.
 * Root depth is 1; pair wrappers and trivia do not count as nodes. Omitted values are null nodes.
 */
function preflight(text: string): void {
  let documents = 0, nodes = 0;
  for (const token of new Parser().parse(text)) {
    if (token.type === "directive") reject("YAML_DIRECTIVE", "", "Directives are outside loader-profile-v2.");
    if (token.type !== "document") continue;
    if (++documents > 1) reject("YAML_DOCUMENT_COUNT", "", "Exactly one YAML document is required.");
    const stack: { token: CST.Token | null | undefined; depth: number }[] = [{ token: token.value, depth: 1 }];
    while (stack.length) {
      const current = stack.pop()!;
      if (current.depth > LOADER_PROFILE.depth) reject("YAML_DEPTH", "", "YAML depth exceeds 64.", "RESOURCE");
      if (++nodes > LOADER_PROFILE.nodes) reject("YAML_NODES", "", "YAML nodes exceed 50000.", "RESOURCE");
      const value = current.token;
      if (!value) continue;
      if (value.type === "alias") reject("YAML_ALIAS", "", "YAML aliases are unsupported.");
      if (value.type === "block-map" || value.type === "block-seq" || value.type === "flow-collection") {
        const isMapping = value.type === "block-map" || value.type === "flow-collection" && value.start.type === "flow-map-start";
        for (const item of value.items) {
          // A trailing comment-only CST item does not create an AST node.
          if (!item.key && !item.value && !item.sep && !item.start.some(s => s.type === "seq-item-ind")) continue;
          if (isMapping) stack.push({ token: item.key, depth: current.depth + 1 });
          stack.push({ token: item.value, depth: current.depth + 1 });
        }
      }
    }
  }
  if (documents !== 1) reject("YAML_DOCUMENT_COUNT", "", "Exactly one YAML document is required.");
}

/** Owner-approved 2026-11-23. Exact pointers and canonical plain integer tokens only. */
const scoreKeyMaps = new Set([
  "/derivations/rules/DERIVE_F1_READINESS_v2.0/definition/output_level_from_score",
  "/derivations/rules/DERIVE_F3_VALIDATION_REQUIREMENT_v2.0/definition/output_level_from_min_score",
]);

/** Validate every original key before mutating any AST scalar or constructing a JS mapping.
 * Parser retains pairs (uniqueKeys:false); a Set catches decoded string duplicates and
 * numeric/string collisions, independently of pair order, in linear time.
 */
function normalizeKeys(root: Node | null, text: string, lines: LineCounter): WeakSet<object> {
  const changes: { node: Node & { value: unknown }; key: string }[] = [];
  const stack: { node: Node | null; path: string }[] = [{ node: root, path: "" }];
  while (stack.length) {
    const { node, path } = stack.pop()!;
    if (isMap(node)) {
      const seen = new Set<string>();
      for (const pair of node.items) {
        const keyNode = pair.key;
        let key: string;
        if (isScalar(keyNode) && typeof keyNode.value === "string") key = keyNode.value;
        else {
          const offset = isNode(keyNode) ? keyNode.range?.[0] ?? 0 : 0;
          const raw = isNode(keyNode) ? text.slice(offset, keyNode.range?.[1] ?? offset) : "";
          if (!scoreKeyMaps.has(path) || !isScalar(keyNode) || typeof keyNode.value !== "bigint"
            || keyNode.type !== "PLAIN" || keyNode.tag || !/^[1-5]$/.test(raw)
            || keyNode.value !== BigInt(raw)) {
            const pos = lines.linePos(offset);
            throw new LoadProblem(diagnostic("syntax", "YAML_KEY_TYPE", path,
              "Keys must be strings; only canonical plain integer 1..5 keys in the two approved score maps may normalize.",
              { line: pos.line, column: pos.col }));
          }
          key = raw;
          changes.push({ node: keyNode, key });
        }
        const childPath = `${path}/${pointerPart(key)}`;
        if (seen.has(key)) reject("YAML_DUPLICATE_KEY", childPath, "Duplicate or colliding original YAML keys.");
        seen.add(key);
        if (key === "<<") reject("YAML_MERGE", path, "Merge keys are unsupported.");
        stack.push({ node: pair.value as Node | null, path: childPath });
      }
    } else if (isSeq(node)) {
      node.items.forEach((item, index) => stack.push({ node: item as Node | null, path: `${path}/${index}` }));
    }
  }
  const normalized = new WeakSet<object>();
  for (const { node, key } of changes) { node.value = key; normalized.add(node); }
  return normalized;
}

const allowedTags = new Set(["tag:yaml.org,2002:str", "tag:yaml.org,2002:int", "tag:yaml.org,2002:float", "tag:yaml.org,2002:bool", "tag:yaml.org,2002:null", "tag:yaml.org,2002:map", "tag:yaml.org,2002:seq"]);
function decode(text: string): { value: ConfigValue; ast: readonly CapturedNode[] } {
  preflight(text);
  const lines = new LineCounter();
  // String-key uniqueness is enforced below with own-property lookup in linear time.
  // The parser's generic pairwise equality check is quadratic for a large flat mapping.
  const documents = parseAllDocuments(text, { version: "1.2", schema: "core", merge: false, uniqueKeys: false, strict: true, prettyErrors: false, lineCounter: lines, keepSourceTokens: true, intAsBigInt: true, logLevel: "silent" });
  if (documents.length !== 1) reject("YAML_DOCUMENT_COUNT", "", "Exactly one YAML document is required.");
  const doc = documents[0];
  if (doc.errors.length || doc.warnings.length) {
    const error = doc.errors[0] ?? doc.warnings[0];
    const location = lines.linePos(error.pos[0]);
    throw new LoadProblem(diagnostic("syntax", error.code, "", error.message, { line: location.line, column: location.col }));
  }
  const normalized = normalizeKeys(doc.contents, text, lines);
  let count = 0;
  const ast: CapturedNode[] = [];
  function visit(node: Node | null, path: string, depth: number, role: CapturedNode["role"] = "value"): ConfigValue {
    if (depth > LOADER_PROFILE.depth) reject("YAML_DEPTH", path, "YAML depth exceeds 64.", "RESOURCE");
    if (++count > LOADER_PROFILE.nodes) reject("YAML_NODES", path, "YAML nodes exceed 50000.", "RESOURCE");
    if (isAlias(node)) reject("YAML_ALIAS", path, "YAML aliases are unsupported.");
    if (node?.tag && !allowedTags.has(node.tag)) reject("YAML_TAG", path, "Custom tags are unsupported.");
    const range = node?.range ?? [0, 0, 0];
    const pos = lines.linePos(range[0]);
    const location = Object.freeze({ start: range[0], end: range[1], line: pos.line, column: pos.col });
    const raw = text.slice(range[0], range[1]);
    const kind: CapturedNode["kind"] = isMap(node) ? "map" : isSeq(node) ? "sequence"
      : !node || isScalar(node) && node.value === null ? "null"
        : isScalar(node) && typeof node.value === "boolean" ? "boolean"
          : isScalar(node) && (typeof node.value === "number" || typeof node.value === "bigint") ? "number" : "string";
    ast.push(Object.freeze({ path, role, kind, location, raw,
      ...(node && normalized.has(node) ? { normalization: "score-key-v1" as const } : {}) }));
    if (isMap(node)) {
      const result: Record<string, ConfigValue> = Object.create(null);
      for (const pair of node.items) {
        if (!isScalar(pair.key) || typeof pair.key.value !== "string") {
          const keyOffset = isNode(pair.key) ? pair.key.range?.[0] ?? range[0] : range[0];
          const keyPosition = lines.linePos(keyOffset);
          throw new LoadProblem(diagnostic("syntax", "YAML_KEY_TYPE", path, "Mapping keys must be YAML strings (architecture §5.1); numeric/boolean/null keys are not coerced.", { line: keyPosition.line, column: keyPosition.col }));
        }
        const key = pair.key.value;
        if (key === "<<") reject("YAML_MERGE", path, "Merge keys are unsupported.");
        const childPath = `${path}/${pointerPart(key)}`;
        // Keep real JSON pointers; an explicit role distinguishes key/value locations.
        visit(pair.key, childPath, depth + 1, "key");
        if (Object.hasOwn(result, key)) reject("YAML_DUPLICATE_KEY", childPath, "Mapping keys must be unique.");
        result[key] = visit(pair.value as Node | null, childPath, depth + 1);
      }
      return Object.freeze(result);
    }
    if (isSeq(node)) return Object.freeze(node.items.map((item, index) => visit(item as Node | null, `${path}/${index}`, depth + 1)));
    if (!node) return null;
    if (!isScalar(node)) reject("YAML_NODE", path, "Unsupported YAML node.");
    if (kind === "number") {
      try { return decimal(raw); }
      catch (error) {
        if (error instanceof NumericFailure) reject(error.code, path, error.message, error.code === "NUMERIC_RESOURCE" ? "RESOURCE" : "CONFIG");
        throw error;
      }
    }
    if (node.value === null || typeof node.value === "string" || typeof node.value === "boolean") return node.value;
    return reject("YAML_SCALAR_TYPE", path, "Unsupported scalar type.");
  }
  const value = visit(doc.contents, "", 1);
  return { value, ast: Object.freeze(ast) };
}

export type ConfigArtifact = Readonly<{
  sourceLocator: string;
  bytes: Uint8Array;
  sources: readonly Readonly<{ name: string; bytes: Uint8Array }>[];
}>;

/** Trusted caller supplies an explicit expected package, never YAML self-attestation.
 * Production callers use FROZEN_PACKAGE; distinct identities also allow mutation tests.
 */
export function loadConfigV2(artifact: ConfigArtifact, expectedPackage: PackageIdentity = FROZEN_PACKAGE): LoadResult {
  try {
    if (!expectedPackage.id || !/^[a-f0-9]{64}$/.test(expectedPackage.configSha256)
      || expectedPackage.sources.some(s => !s.name || !s.version || !/^[a-f0-9]{64}$/.test(s.sha256))
      || new Set(expectedPackage.sources.map(s => s.name)).size !== expectedPackage.sources.length) {
      reject("PACKAGE_MANIFEST", "", "Expected package identity is invalid.", "CONFIG", "capture");
    }
    const packageIdentity: PackageIdentity = Object.freeze({ id: expectedPackage.id, configSha256: expectedPackage.configSha256,
      sources: Object.freeze(expectedPackage.sources.map(source => Object.freeze({ ...source }))) });
    const captured = capture(artifact.bytes, "");
    if (captured.canonicalSha256 !== packageIdentity.configSha256) reject("CONFIG_DIGEST", "", "Config canonical digest does not match the pinned package.", "CONFIG", "capture");
    const provided = new Map<string, Uint8Array>();
    for (const source of artifact.sources) {
      if (provided.has(source.name)) reject("SOURCE_DUPLICATE", "", "Duplicate captured source identity.", "CONFIG", "capture");
      provided.set(source.name, source.bytes);
    }
    if (provided.size !== packageIdentity.sources.length) reject("SOURCE_SET", "", "Exact pinned source set required.", "CONFIG", "capture");
    const sources = packageIdentity.sources.map(source => {
      const bytes = provided.get(source.name);
      if (!bytes) reject("SOURCE_MISSING", "", `Missing pinned source: ${source.name}.`, "CONFIG", "capture");
      const snapshot = capture(bytes, source.name);
      if (snapshot.canonicalSha256 !== source.sha256) reject("SOURCE_DIGEST", "", `Pinned source digest mismatch: ${source.name}.`, "CONFIG", "capture");
      return Object.freeze({ name: source.name, version: source.version, ...snapshot });
    });
    const decoded = decode(captured.canonicalText);
    const candidate = Object.freeze({ sourceLocator: artifact.sourceLocator, ...captured, ...decoded, packageIdentity,
      sources: Object.freeze(sources), parserProfile: LOADER_PROFILE }) as LoadedConfigCandidate;
    issuedCandidates.add(candidate);
    return Object.freeze({ ok: true, candidate });
  } catch (error) {
    if (error instanceof LoadProblem) return Object.freeze({ ok: false, diagnostics: sortedDiagnostics([error.item]) });
    throw error; // Programming faults must not be reclassified as config/null outcomes.
  }
}

/** A bounded single descriptor read, including one sentinel byte beyond the limit. */
async function readBounded(file: string): Promise<Uint8Array> {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(file)) reject("REMOTE_ARTIFACT", "", "Only explicit local files are supported.", "IO", "capture");
  const handle = await open(file, "r");
  try {
    if (!(await handle.stat()).isFile()) reject("ARTIFACT_NOT_FILE", "", "Artifact must be a regular local file.", "IO", "capture");
    const bytes = Buffer.alloc(LOADER_PROFILE.yamlBytes + 1);
    let length = 0;
    while (length < bytes.length) {
      const read = await handle.read(bytes, length, bytes.length - length, null);
      if (!read.bytesRead) break;
      length += read.bytesRead;
    }
    if (length > LOADER_PROFILE.yamlBytes) reject("YAML_BYTES", "", "Artifact exceeds 1 MiB.", "RESOURCE", "capture");
    return bytes.subarray(0, length);
  } finally { await handle.close(); }
}

export async function loadConfigFileV2(file: string, sourceFiles: readonly Readonly<{ name: string; file: string }>[], expectedPackage: PackageIdentity = FROZEN_PACKAGE): Promise<LoadResult> {
  try {
    const bytes = await readBounded(file);
    const sources = [];
    for (const source of sourceFiles) sources.push({ name: source.name, bytes: await readBounded(source.file) });
    return loadConfigV2({ sourceLocator: file, bytes, sources }, expectedPackage);
  } catch (error) {
    if (error instanceof LoadProblem) return Object.freeze({ ok: false, diagnostics: sortedDiagnostics([error.item]) });
    if (error instanceof Error && "code" in error && typeof error.code === "string") {
      return Object.freeze({ ok: false, diagnostics: Object.freeze([diagnostic("capture", "ARTIFACT_IO", "", `Local artifact read failed (${error.code}).`, { category: "IO" })]) });
    }
    throw error;
  }
}
