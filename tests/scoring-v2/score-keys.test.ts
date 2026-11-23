import { describe, expect, it } from "vitest";
import { loadConfigV2, type ConfigObject } from "../../src/server/scoring-v2/loader";
import { frozenBytes, frozenSources, loadText } from "./helpers";

const maps = [
  { id: "DERIVE_F1_READINESS_v2.0", field: "output_level_from_score", levels: ["UNUSABLE", "MAJOR_PREPARATION", "MODERATE_PREPARATION", "MINOR_PREPARATION", "READY"] },
  { id: "DERIVE_F3_VALIDATION_REQUIREMENT_v2.0", field: "output_level_from_min_score", levels: ["R_AND_D", "CRITICAL_POC", "BOUNDED_POC", "CONFIRMATORY_TEST", "NONE"] },
];
function fixture(id: string, field: string, entries: string) {
  return `derivations:\n  rules:\n    ${id}:\n      definition:\n        ${field}:\n${entries.split("\n").map(line => `          ${line}`).join("\n")}\n`;
}

describe("owner-approved score-key-v1 AST normalization", () => {
  it("preserves all ten independent expected frozen score-to-enum pairs", () => {
    const result = loadConfigV2({ sourceLocator: "frozen", bytes: frozenBytes(), sources: frozenSources() });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const root = result.candidate.value as ConfigObject;
    const rules = (root.derivations as ConfigObject).rules as ConfigObject;
    for (const { id, field, levels } of maps) {
      const actual = (rules[id] as ConfigObject).definition as ConfigObject;
      expect(actual[field]).toEqual(Object.fromEntries(levels.map((level, index) => [String(index + 1), level])));
    }
  });
  for (const { id, field } of maps) {
    describe(`${id}/${field}`, () => {
      it.each(["1", "2", "3", "4", "5"])("normalizes canonical plain key %s", key => {
        const result = loadText(fixture(id, field, `${key}: VALUE`));
        expect(result.ok).toBe(true);
        if (result.ok) expect(result.candidate.ast.find(node => node.normalization)).toMatchObject({ raw: key, kind: "string", role: "key" });
      });
      it.each(["0", "6", "-1", "+1", "01", "1.0", "1e0", "0x1", "0o1", "!!int 1", "!!float 1.0", "true", "null", "[1]"])("rejects unsupported original key %s", key => {
        expect(loadText(fixture(id, field, `${key}: VALUE`))).toMatchObject({ ok: false, diagnostics: [{ code: "YAML_KEY_TYPE" }] });
      });
      it.each([
        '1: FIRST\n"1": SECOND', '"1": FIRST\n1: SECOND',
        "1: FIRST\n1: SECOND", '"1": FIRST\n"1": SECOND',
        '"\\u0031": FIRST\n1: SECOND', "'1': FIRST\n1: SECOND",
      ])("rejects duplicate/colliding keys before mapping conversion: %s", entries => {
        const result = loadText(fixture(id, field, entries));
        expect(result).toMatchObject({ ok: false, diagnostics: [{ code: "YAML_DUPLICATE_KEY" }] });
        expect(result).not.toHaveProperty("candidate");
      });
      it.each(['1: FIRST\n1.0: SECOND', '1.0: FIRST\n1: SECOND', 'true: FIRST\n"true": SECOND', '"true": FIRST\ntrue: SECOND'])("rejects coercion ambiguity %s", entries => {
        expect(loadText(fixture(id, field, entries)).ok).toBe(false);
      });
      it("does not normalize a similarly named dictionary or wrong ancestor", () => {
        expect(loadText(fixture(id, field + "_other", "1: X")).ok).toBe(false);
        expect(loadText(fixture("OTHER_" + id, field, "1: X")).ok).toBe(false);
        expect(loadText("wrapper:\n" + fixture(id, field, "1: X").split("\n").map(line => "  " + line).join("\n")).ok).toBe(false);
      });
      it("accepts unique mixed string/integer keys without changing values", () => {
        expect(loadText(fixture(id, field, '1: FIRST\n"2": SECOND')).ok).toBe(true);
      });
    });
  }
  it("rejects duplicate ancestors and non-string keys outside the allowlist", () => {
    expect(loadText("derivations: {}\nderivations: {}\n")).toMatchObject({ ok: false, diagnostics: [{ code: "YAML_DUPLICATE_KEY" }] });
    for (const text of ['1: x', '1: x\n"1": y', 'true: x\n"true": y']) expect(loadText(text).ok).toBe(false);
  });
});
