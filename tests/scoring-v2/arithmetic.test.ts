import { describe, expect, it } from "vitest";
import { EvaluationBudget, evaluateExactBinary, evaluateExactCollection, evaluateStrictScoreMinimum } from "../../src/server/scoring-v2/arithmetic";
import { decimal, decimalRational, rational } from "../../src/server/scoring-v2/numeric";

const exact = (token: string) => decimalRational(decimal(token));

describe("exact rational arithmetic", () => {
  it("multiplies 1/3 by 100 and preserves the exact trace", () => {
    const invoke = () => evaluateExactBinary(new EvaluationBudget(), "multiply", rational(1n, 3n), exact("100"));
    expect(invoke().result).toEqual(rational(100n, 3n));
    expect(invoke().trace.result).toEqual({ kind: "rational", numerator: "100", denominator: "3" });
    expect(JSON.stringify(invoke().trace)).toBe(JSON.stringify(invoke().trace));
  });

  it.each([
    ["add", "0.1", "0.2", "0.3"],
    ["subtract", "0.1", "0.2", "-0.1"],
    ["subtract", "0.2", "0.2", "0"],
    ["multiply", "2.5", "4", "10"],
    ["divide", "10", "-2.5", "-4"],
  ] as const)("%s %s and %s exactly", (operation, a, b, expected) => {
    expect(evaluateExactBinary(new EvaluationBudget(), operation, exact(a), exact(b)).result).toEqual(exact(expected));
  });

  it.each([
    ["29.999999999999999999999999999999", "30", -1],
    ["30", "30", 0],
    ["30.000000000000000000000000000001", "30", 1],
    ["-0.2", "-0.1", -1],
    ["-0.1", "-0.2", 1],
    ["-0.1", "0", -1],
  ] as const)("compares %s and %s without rounding", (a, b, expected) => {
    expect(evaluateExactBinary(new EvaluationBudget(), "compare", exact(a), exact(b)).result).toBe(expected);
  });

  it("cancels common factors before multiplication and compares without cross-product growth", () => {
    const limit = (1n << 16_384n) - 1n;
    const a = rational(limit, limit - 1n), b = rational(limit - 1n, limit);
    expect(evaluateExactBinary(new EvaluationBudget(), "multiply", a, b).result).toEqual(exact("1"));
    expect(evaluateExactBinary(new EvaluationBudget(), "compare", a, b).result).toBe(1);
  });

  it("handles the exact BigInt boundary and rejects overflow before forming the result", () => {
    const limit = (1n << 16_384n) - 1n;
    const top = rational(limit, 1n);
    expect(evaluateExactBinary(new EvaluationBudget(), "add", top, exact("0")).result).toEqual(top);
    expect(() => evaluateExactBinary(new EvaluationBudget(), "add", top, exact("1")))
      .toThrow(expect.objectContaining({ code: "EXECUTION_LIMIT_EXCEEDED" }));
    expect(() => evaluateExactBinary(new EvaluationBudget(), "multiply", top, exact("2")))
      .toThrow(expect.objectContaining({ code: "EXECUTION_LIMIT_EXCEEDED" }));
  });

  it("rejects malformed operands and unexpected division by zero", () => {
    expect(() => evaluateExactBinary(new EvaluationBudget(), "divide", exact("1"), exact("0")))
      .toThrow(expect.objectContaining({ code: "INTERNAL_EXECUTION_FAILURE" }));
    expect(() => evaluateExactBinary(new EvaluationBudget(), "add", exact("1"), { numerator: 2n, denominator: 4n }))
      .toThrow(expect.objectContaining({ code: "INTERNAL_EXECUTION_FAILURE" }));
  });

  it("records all minimum inputs and ties with no rounding", () => {
    const input = [exact("0.2"), rational(1n, 10n), exact("0.1"), exact("0.2")];
    const min = evaluateExactCollection(new EvaluationBudget(), "min", input);
    expect(min.result).toEqual(exact("0.1"));
    expect(min.trace.operands).toHaveLength(4);
    expect(min.trace.ties).toEqual([1, 2]);
    const max = evaluateExactCollection(new EvaluationBudget(), "max", input);
    expect(max.result).toEqual(exact("0.2"));
    expect(max.trace.ties).toEqual([0, 3]);
    expect(evaluateExactCollection(new EvaluationBudget(), "sum", input).result).toEqual(exact("0.6"));
    expect(evaluateExactCollection(new EvaluationBudget(), "min", []).result).toBeNull();
  });

  it("fails closed at the collection, step, and trace resource limits", () => {
    const max = Array.from({ length: 10_000 }, () => exact("1"));
    expect(evaluateExactCollection(new EvaluationBudget(), "sum", max).result).toEqual(exact("10000"));
    expect(() => evaluateExactCollection(new EvaluationBudget(), "sum", [...max, max[0]]))
      .toThrow(expect.objectContaining({ code: "EXECUTION_LIMIT_EXCEEDED" }));
    const budget = new EvaluationBudget();
    for (let step = 0; step < 1_000_000; step++) budget.visit();
    expect(() => budget.visit()).toThrow(expect.objectContaining({ code: "EXECUTION_LIMIT_EXCEEDED" }));
    budget.accountTraceBytes(64 * 1024 * 1024);
    expect(() => budget.accountTraceBytes(1)).toThrow(expect.objectContaining({ code: "EXECUTION_LIMIT_EXCEEDED" }));
  });
});


it("keeps a mandatory unknown in strict minimum even when the known minimum is 1", () => {
  expect(evaluateStrictScoreMinimum(new EvaluationBudget(), "COMPLETE", [1, null]).result).toBeNull();
  expect(evaluateStrictScoreMinimum(new EvaluationBudget(), "INCOMPLETE", [1, 3]).result).toBeNull();
  expect(evaluateStrictScoreMinimum(new EvaluationBudget(), "COMPLETE", []).result).toBeNull();
  expect(evaluateStrictScoreMinimum(new EvaluationBudget(), "COMPLETE", [4, 3, 3, 5])).toMatchObject({
    result: 3, trace: { requiredScores: [4, 3, 3, 5], missing: [], ties: [1, 2] },
  });
  expect(() => evaluateStrictScoreMinimum(new EvaluationBudget(), "COMPLETE", [0])).toThrow();
});
