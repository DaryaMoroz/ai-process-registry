import { describe, expect, it } from "vitest";
import { checkScoreOutputLiteralsV2 } from "../../src/server/scoring-v2/output-types";
import { loadConfigV2, type LoadedConfigCandidate } from "../../src/server/scoring-v2/loader";
import { candidate, frozenBytes, frozenSources } from "./helpers";

function table(literal: string, output = "score_or_null") {
  return candidate(`rules:\n  TEST:\n    rule_id: TEST\n    output: {type: ${output}}\n    definition:\n      operator: ordered_decision_table\n      rows:\n      - when: {literal: true}\n        then: {literal: ${literal}}\n      otherwise: null\n`);
}

describe("B2 direct literal output type guard (partial, no validated handle)", () => {
  it("accepts only the three exact owner-approved frozen gate forms", () => {
    const result = loadConfigV2({ sourceLocator: "frozen", bytes: frozenBytes(), sources: frozenSources() });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    expect(checkScoreOutputLiteralsV2(result.candidate)).toEqual([]);
  });
  it.each(["1", "2", "3", "4", "5", "null", "1.0"])("accepts compatible exact score literal %s", literal => {
    expect(checkScoreOutputLiteralsV2(table(literal))).toEqual([]);
  });
  it.each(["EVALUATE_REQUIRED", "'1'", "true", "false", "0", "6", "1.5", "{kind: decimal, token: '1'}"])("rejects incompatible score literal %s without coercion", literal => {
    expect(checkScoreOutputLiteralsV2(table(literal))).toMatchObject([{ code: "DSL_OUTPUT_TYPE", rule_id: "TEST" }]);
  });
  it("does not reinterpret the separate gate_result output as score_or_null", () => {
    expect(checkScoreOutputLiteralsV2(table("EVALUATE_REQUIRED", "gate_result"))).toEqual([]);
  });
  it("rejects a forged candidate", () => {
    expect(checkScoreOutputLiteralsV2({ ...table("1") } as LoadedConfigCandidate)).toMatchObject([{ code: "CANDIDATE_IDENTITY" }]);
  });
});
