import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isLoadedCandidate, loadConfigFileV2, loadConfigV2, sha256, type ConfigObject } from "../../src/server/scoring-v2/loader";
import { FROZEN_PACKAGE, LOADER_PROFILE } from "../../src/server/scoring-v2/profile";
import { candidate, fixtureIdentity, frozenBytes, frozenSources, loadText } from "./helpers";

describe("B1 capture, parser and fail-closed boundaries", () => {
  it("loads the unchanged frozen package and retains ten normalization locations", () => {
    const bytes = frozenBytes();
    const result = loadConfigV2({ sourceLocator: "scoring_config_v2.0.yaml", bytes, sources: frozenSources() });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    expect(result.candidate.canonicalSha256).toBe(FROZEN_PACKAGE.configSha256);
    expect(result.candidate.rawSha256).toBe(sha256(bytes));
    expect(Buffer.from(result.candidate.rawBytesBase64, "base64")).toEqual(bytes);
    const nodes = result.candidate.ast.filter(node => node.normalization);
    expect(nodes).toHaveLength(10);
    expect(nodes.every(node => node.role === "key" && /^[1-5]$/.test(node.raw))).toBe(true);
    expect(nodes[0]).toMatchObject({ raw: "5", normalization: "score-key-v1", location: { line: 5042 } });
    expect(result.candidate.parserProfile.keyPolicy).toBe("score-key-v1");
  });
  // Separate test identity: quotes are applied ONLY to in-memory fixture bytes, not frozen sources.
  const stringKeyFixture = () => Buffer.from(frozenBytes().toString("utf8").replace(/^(\s+)([1-5]): /gm, "$1'$2': "));
  const testPackage = (bytes: Uint8Array) => ({ ...FROZEN_PACKAGE, id: "test-only-string-key-package", configSha256: fixtureIdentity(bytes).configSha256 });

  it("captures an explicit test package with independent source identities and exact AST numbers", () => {
    const bytes = stringKeyFixture();
    const result = loadConfigV2({ sourceLocator: "test:quoted-key-fixture", bytes, sources: frozenSources() }, testPackage(bytes));
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    expect(result.candidate.canonicalSha256).toBe(testPackage(bytes).configSha256);
    expect(result.candidate.canonicalSha256).not.toBe(FROZEN_PACKAGE.configSha256);
    expect(result.candidate.sources.map(s => s.canonicalSha256)).toEqual(FROZEN_PACKAGE.sources.map(s => s.sha256));
    expect(result.candidate.rawSha256).toBe(sha256(bytes));
    expect(Buffer.from(result.candidate.rawBytesBase64, "base64")).toEqual(bytes);
    const limit = result.candidate.ast.find(n => n.path === "/criteria/V1/inputs/annual_instances/domain/minimum" && n.role === "value");
    expect(limit).toMatchObject({ kind: "number", raw: "0" });
    expect(limit!.location.line).toBeGreaterThan(1);
    expect(result.candidate.parserProfile).toBe(LOADER_PROFILE);
    expect(isLoadedCandidate(result.candidate)).toBe(true);
    expect(isLoadedCandidate({ ...result.candidate })).toBe(false);
  });
  it("allows LF, CRLF and UTF-8 BOM while preserving distinct raw hashes", () => {
    const bytes = stringKeyFixture();
    const text = bytes.toString("utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
    const results = [text, text.replace(/\n/g, "\r\n"), "\uFEFF" + text].map(value => loadConfigV2({ sourceLocator: "fixture", bytes: Buffer.from(value), sources: frozenSources() }, testPackage(bytes)));
    expect(results.every(result => result.ok)).toBe(true);
    expect(new Set(results.map(result => result.ok && result.candidate.rawSha256)).size).toBe(3);
    expect(new Set(results.map(result => result.ok && result.candidate.canonicalSha256))).toEqual(new Set([testPackage(bytes).configSha256]));
  });
  it("repeats identical captures and ignores independent source collection order", () => {
    const bytes = stringKeyFixture();
    const artifact = { sourceLocator: "test:determinism", bytes, sources: frozenSources() };
    const a = loadConfigV2(artifact, testPackage(bytes));
    const b = loadConfigV2(artifact, testPackage(bytes));
    const c = loadConfigV2({ ...artifact, sources: [...artifact.sources].reverse() }, testPackage(bytes));
    expect(a.ok).toBe(true);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  });
  it("never trusts changed YAML, missing sources or historical/self-attested hashes", () => {
    for (const artifact of [
      { bytes: Buffer.concat([frozenBytes(), Buffer.from("\n")]), sources: frozenSources() },
      { bytes: frozenBytes(), sources: [] },
      { bytes: frozenBytes(), sources: frozenSources().map((s, i) => i ? s : { ...s, bytes: Buffer.from("changed") }) },
      { bytes: frozenBytes(), sources: [...frozenSources(), frozenSources()[0]] },
    ]) {
      const result = loadConfigV2({ sourceLocator: "fixture", ...artifact });
      expect(result.ok).toBe(false);
      expect(result).not.toHaveProperty("candidate");
    }
  });
  it("rejects a fixture with quoted keys under the original frozen identity", () => {
    const result = loadConfigV2({ sourceLocator: "test:quoted", bytes: stringKeyFixture(), sources: frozenSources() });
    expect(result).toMatchObject({ ok: false, diagnostics: [{ code: "CONFIG_DIGEST" }] });
  });
  it("rejects malformed UTF-8 before hashing/parsing", () => {
    const result = loadConfigV2({ sourceLocator: "fixture", bytes: Uint8Array.from([0xc3, 0x28]), sources: [] }, { id: "fixture", configSha256: "0".repeat(64), sources: [] });
    expect(result).toMatchObject({ ok: false, diagnostics: [{ code: "INVALID_UTF8" }] });
  });
  it.each([
    "", "# only comment\n", "x: [", "x: 1\nx: 2", "x: 1\n---\nx: 2", "x: &a [1]\ny: *a", "<<: { x: 1 }", "x: !custom 1", "? [x, y]\n: z", "1: x", "true: x", "%YAML 1.1\n---\nx: 1", "x: .nan", "x: .inf", "x: -.inf", "x: 0xff", "x: 0o10",
  ])("rejects unsupported representation %j without a candidate", text => {
    const result = loadText(text);
    expect(result.ok).toBe(false);
    expect(result).not.toHaveProperty("candidate");
  });
  it("retains numeric tokens, strings, booleans, null and missing as distinct values", () => {
    const result = candidate("exact: 9007199254740993\nquoted: '1.2'\nbool: true\n'null': null\ndate: 2026-11-22\nnegative: -0.10\n");
    const value = result.value as ConfigObject;
    expect(value.exact).toMatchObject({ coefficient: 9007199254740993n, rawToken: "9007199254740993" });
    expect(value.quoted).toBe("1.2");
    expect(value.bool).toBe(true);
    expect(value.null).toBe(null);
    expect(Object.hasOwn(value, "missing")).toBe(false);
    expect(value.date).toBe("2026-11-22");
    expect(value.negative).toMatchObject({ token: "-1e-1" });
  });
  it("does not traverse prototypes and owns immutable captures", () => {
    const bytes = Buffer.from("__proto__: { polluted: true }\nconstructor: x\na: [1]\n");
    const identity = fixtureIdentity(bytes);
    const result = loadConfigV2({ sourceLocator: "fixture", bytes, sources: [] }, identity);
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    bytes.fill(0);
    const value = result.candidate.value as ConfigObject;
    expect(Object.getPrototypeOf(value)).toBe(null);
    expect(Object.hasOwn(value, "__proto__")).toBe(true);
    expect(Object.hasOwn(value, "toString")).toBe(false);
    expect(Object.isFrozen(value)).toBe(true);
    expect(Object.isFrozen(value.a)).toBe(true);
    expect(Object.isFrozen(result.candidate.ast[0].location)).toBe(true);
    expect(result.candidate.canonicalText).toContain("polluted");
  });
  it("captures key/value locations with unambiguous JSON pointers and explicit roles", () => {
    const result = candidate("'a/b~c': 1\n'a/b~c#key': 2\n");
    expect(result.ast.filter(node => node.path === "/a~1b~0c").map(node => node.role)).toEqual(["key", "value"]);
    expect(result.ast.filter(node => node.path === "/a~1b~0c#key").map(node => node.role)).toEqual(["key", "value"]);
  });
  it("checks the exact 1 MiB byte limit", () => {
    const text = "x: y\n#" + " ".repeat(LOADER_PROFILE.yamlBytes - 6);
    expect(Buffer.byteLength(text)).toBe(LOADER_PROFILE.yamlBytes);
    expect(loadText(text).ok).toBe(true);
    expect(loadText(text + " ")).toMatchObject({ ok: false, diagnostics: [{ code: "YAML_BYTES", category: "RESOURCE" }] });
  });
  it("checks depth 64/65 before recursive composition", () => {
    expect(loadText("[".repeat(63) + "0" + "]".repeat(63)).ok).toBe(true);
    expect(loadText("[".repeat(64) + "0" + "]".repeat(64))).toMatchObject({ ok: false, diagnostics: [{ code: "YAML_DEPTH", category: "RESOURCE" }] });
    expect(loadText("[".repeat(5000) + "0" + "]".repeat(5000))).toMatchObject({ ok: false, diagnostics: [{ code: "YAML_DEPTH" }] });
  });
  it("checks 50000/50001 AST nodes, including mapping keys and implicit nulls", () => {
    expect(loadText("[" + Array(49_999).fill("0").join(",") + "]").ok).toBe(true);
    expect(loadText("[" + Array(50_000).fill("0").join(",") + "]")).toMatchObject({ ok: false, diagnostics: [{ code: "YAML_NODES", category: "RESOURCE" }] });
    // Root map + 24999 (key,value) pairs + one sequence item = 50000 nodes.
    const map = Array.from({ length: 24_999 }, (_, index) => `k${index}:`);
    map[0] = "k0: [0]";
    expect(loadText(map.join("\n")).ok).toBe(true);
    map[0] = "k0: [0,0]";
    expect(loadText(map.join("\n"))).toMatchObject({ ok: false, diagnostics: [{ code: "YAML_NODES" }] });
  });
  it("reads explicit local files with a bounded descriptor; I/O failure is not a scoring outcome", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "registry-b1-"));
    try {
      const file = path.join(directory, "config.yaml");
      const bytes = Buffer.from("x: 1\n");
      await writeFile(file, bytes);
      expect((await loadConfigFileV2(file, [], fixtureIdentity(bytes))).ok).toBe(true);
      await writeFile(file, Buffer.alloc(LOADER_PROFILE.yamlBytes + 1, 32));
      expect(await loadConfigFileV2(file, [], fixtureIdentity(bytes))).toMatchObject({ ok: false, diagnostics: [{ code: "YAML_BYTES" }] });
      expect(await loadConfigFileV2(path.join(directory, "missing"), [], fixtureIdentity(bytes))).toMatchObject({ ok: false, diagnostics: [{ code: "ARTIFACT_IO" }] });
      expect(await loadConfigFileV2("https://example.invalid/config", [], fixtureIdentity(bytes))).toMatchObject({ ok: false, diagnostics: [{ code: "REMOTE_ARTIFACT" }] });
    } finally {
      if (path.dirname(path.resolve(directory)) !== path.resolve(tmpdir()) || !path.basename(directory).startsWith("registry-b1-")) throw new Error("Unexpected temporary directory.");
      await rm(directory, { recursive: true, force: true });
    }
  });
});
