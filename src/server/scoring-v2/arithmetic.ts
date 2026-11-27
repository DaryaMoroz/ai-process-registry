import { bitLength, type Rational, type RationalWire } from "./numeric";
import { NUMERIC_PROFILE } from "./profile";

const highestBit = 1n << BigInt(NUMERIC_PROFILE.bigintBits - 1);
const magnitudeLimit = highestBit | (highestBit - 1n);
const abs = (value: bigint) => value < 0n ? -value : value;
const limits = Object.freeze({ steps: 1_000_000, collectionItems: 10_000, traceBytes: 64 * 1024 * 1024 });

export class KernelFailure extends Error {
  constructor(readonly code: "EXECUTION_LIMIT_EXCEEDED" | "INTERNAL_EXECUTION_FAILURE", message: string) {
    super(message);
    this.name = "KernelFailure";
  }
}

function resource(message: string): never {
  throw new KernelFailure("EXECUTION_LIMIT_EXCEEDED", message);
}

export class EvaluationBudget {
  #steps = 0;
  #traceBytes = 0;

  visit(): void {
    if (this.#steps === limits.steps) resource("Evaluation step limit exceeded.");
    this.#steps++;
  }

  accountTraceBytes(size: number): void {
    if (!Number.isSafeInteger(size) || size < 0) throw new TypeError("Expected a nonnegative byte count.");
    if (size > limits.traceBytes - this.#traceBytes) resource("Structured trace size limit exceeded.");
    this.#traceBytes += size;
  }
}

function check(value: bigint): void {
  if (bitLength(value) > NUMERIC_PROFILE.bigintBits) resource("Rational operand exceeds the BigInt limit.");
}

function product(a: bigint, b: bigint): bigint {
  if (a !== 0n && b !== 0n && bitLength(a) + bitLength(b) > NUMERIC_PROFILE.bigintBits
    && abs(a) > magnitudeLimit / abs(b)) resource("Multiplication exceeds the BigInt limit.");
  return a * b;
}

function plus(a: bigint, b: bigint): bigint {
  if ((a < 0n) === (b < 0n) && abs(a) > magnitudeLimit - abs(b)) {
    resource("Addition exceeds the BigInt limit.");
  }
  return a + b;
}

function gcd(a: bigint, b: bigint, budget: EvaluationBudget): bigint {
  a = abs(a);
  b = abs(b);
  while (b !== 0n) {
    budget.visit();
    [a, b] = [b, a % b];
  }
  return a;
}

function normalized(numerator: bigint, denominator: bigint, budget: EvaluationBudget): Rational {
  const factor = gcd(numerator, denominator, budget);
  return { numerator: numerator / factor, denominator: denominator / factor };
}

function operand(value: Rational, budget: EvaluationBudget): Rational {
  if (typeof value?.numerator !== "bigint" || typeof value?.denominator !== "bigint" || value.denominator <= 0n) {
    throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Invalid rational operand.");
  }
  check(value.numerator);
  check(value.denominator);
  const result = normalized(value.numerator, value.denominator, budget);
  if (result.numerator !== value.numerator || result.denominator !== value.denominator) {
    throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Rational operand is not canonical.");
  }
  return result;
}

function multiply(a: Rational, b: Rational, budget: EvaluationBudget): Rational {
  const left = gcd(a.numerator, b.denominator, budget);
  const right = gcd(b.numerator, a.denominator, budget);
  return {
    numerator: product(a.numerator / left, b.numerator / right),
    denominator: product(a.denominator / right, b.denominator / left),
  };
}

function add(a: Rational, b: Rational, budget: EvaluationBudget): Rational {
  const common = gcd(a.denominator, b.denominator, budget);
  const numerator = plus(product(a.numerator, b.denominator / common), product(b.numerator, a.denominator / common));
  const reduction = gcd(numerator, common, budget);
  return {
    numerator: numerator / reduction,
    denominator: product(a.denominator / common, b.denominator / reduction),
  };
}

function invert(value: Rational): Rational {
  if (value.numerator === 0n) {
    throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Unexpected division by zero.");
  }
  return {
    numerator: value.numerator < 0n ? -value.denominator : value.denominator,
    denominator: abs(value.numerator),
  };
}

// Compare by Euclidean quotients to avoid widening two valid operands into an oversized cross product.
function compare(a: Rational, b: Rational, budget: EvaluationBudget): -1 | 0 | 1 {
  if ((a.numerator < 0n) !== (b.numerator < 0n)) return a.numerator < 0n ? -1 : 1;
  let direction: -1 | 1 = a.numerator < 0n ? -1 : 1;
  let n = abs(a.numerator), d = a.denominator;
  let p = abs(b.numerator), q = b.denominator;
  for (;;) {
    budget.visit();
    const left = n / d, right = p / q;
    if (left !== right) return left < right ? (direction === 1 ? -1 : 1) : direction;
    const leftRemainder = n % d, rightRemainder = p % q;
    if (leftRemainder === 0n && rightRemainder === 0n) return 0;
    if (leftRemainder === 0n) return direction === 1 ? -1 : 1;
    if (rightRemainder === 0n) return direction;
    [n, d, p, q] = [d, leftRemainder, q, rightRemainder];
    direction = direction === 1 ? -1 : 1;
  }
}

const wire = (value: Rational): RationalWire => Object.freeze({
  kind: "rational", numerator: String(value.numerator), denominator: String(value.denominator),
});

type BinaryOperation = "add" | "subtract" | "multiply" | "divide" | "compare";

export function evaluateExactBinary(
  budget: EvaluationBudget, operation: BinaryOperation, left: Rational, right: Rational,
) {
  budget.visit();
  const a = operand(left, budget), b = operand(right, budget);
  let result: Rational | -1 | 0 | 1;
  switch (operation) {
    case "add": result = add(a, b, budget); break;
    case "subtract": result = add(a, { numerator: -b.numerator, denominator: b.denominator }, budget); break;
    case "multiply": result = multiply(a, b, budget); break;
    case "divide": result = multiply(a, invert(b), budget); break;
    case "compare": result = compare(a, b, budget); break;
    default: throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Unsupported rational operation.");
  }
  const trace = Object.freeze({
    operation, operands: Object.freeze([wire(a), wire(b)]),
    result: typeof result === "number" ? result : wire(result),
  });
  budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(trace), "utf8"));
  return Object.freeze({ result: Object.freeze(result), trace });
}

type CollectionOperation = "min" | "max" | "sum";

export function evaluateExactCollection(
  budget: EvaluationBudget, operation: CollectionOperation, values: readonly Rational[],
) {
  budget.visit();
  if (values.length > limits.collectionItems) resource("Collection size limit exceeded.");
  if (operation !== "min" && operation !== "max" && operation !== "sum") {
    throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Unsupported rational collection operation.");
  }
  let result: Rational | null = operation === "sum" ? { numerator: 0n, denominator: 1n } : null;
  const operands: RationalWire[] = [];
  const ties: number[] = [];
  // Count the fixed JSON structure and append each member before retaining it.
  const emptyTrace = { operation, operands: [], result: null, ties: [] };
  budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(emptyTrace), "utf8") - 4);
  for (const [index, value] of values.entries()) {
    budget.visit();
    const current = operand(value, budget);
    const encoded = wire(current);
    budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(encoded), "utf8") + (index === 0 ? 0 : 1));
    operands.push(encoded);
    if (operation === "sum") {
      result = add(result!, current, budget);
      continue;
    }
    const ordering = result === null ? null : compare(current, result, budget);
    if (ordering === null || (operation === "min" ? ordering < 0 : ordering > 0)) {
      result = current;
      ties.length = 0;
      ties.push(index);
    } else if (ordering === 0) {
      ties.push(index);
    }
  }
  const encodedResult = result === null ? null : wire(result);
  budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(encodedResult), "utf8")
    + Buffer.byteLength(JSON.stringify(ties), "utf8") - 2);
  const trace = Object.freeze({ operation, operands: Object.freeze(operands), result: encodedResult, ties: Object.freeze(ties) });
  return Object.freeze({ result: result === null ? null : Object.freeze(result), trace });
}


export function evaluateStrictScoreMinimum(
  budget: EvaluationBudget, completeness: "COMPLETE" | "INCOMPLETE" | "UNKNOWN", requiredScores: readonly (number | null)[],
) {
  budget.visit();
  if (requiredScores.length > limits.collectionItems) resource("Collection size limit exceeded.");
  let min: number | null = null;
  const ties: number[] = [];
  const missing: number[] = [];
  for (const [index, score] of requiredScores.entries()) {
    budget.visit();
    if (score === null) {
      missing.push(index);
    } else {
      if (!Number.isInteger(score) || score < 1 || score > 5) {
        throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Invalid score in strict minimum.");
      }
      if (min === null || score < min) {
        min = score;
        ties.length = 0;
      }
      if (score === min) ties.push(index);
    }
  }
  const value = completeness === "COMPLETE" && missing.length === 0 ? min : null;
  const trace = Object.freeze({ sourcePath: "/aggregation/rules/COMMON_STRICT_MIN_v2.0",
    completeness, requiredScores: Object.freeze([...requiredScores]), missing: Object.freeze(missing),
    ties: Object.freeze(ties), result: value });
  budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(trace), "utf8"));
  return Object.freeze({ result: value, trace });
}
