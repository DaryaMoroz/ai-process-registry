import { NUMERIC_PROFILE as P } from "./profile";

export class NumericFailure extends Error {
  constructor(readonly code: "NUMERIC_TOKEN" | "NUMERIC_RESOURCE" | "NUMERIC_WIRE", message: string) {
    super(message);
    this.name = "NumericFailure";
  }
}

export type ExactDecimal = Readonly<{
  kind: "exact_decimal";
  coefficient: bigint;
  exponent10: number;
  token: string;
  rawToken: string;
  provenance: "exact_token" | "binary64_capture";
}>;
export type Rational = Readonly<{ numerator: bigint; denominator: bigint }>;
export type DecimalWire = Readonly<{ kind: "decimal"; token: string }>;
export type RationalWire = Readonly<{ kind: "rational"; numerator: string; denominator: string }>;

function fail(code: NumericFailure["code"], message: string): never { throw new NumericFailure(code, message); }
const abs = (n: bigint) => n < 0n ? -n : n;
export const bitLength = (n: bigint) => abs(n).toString(2).length;
function bounded(n: bigint): bigint {
  if (bitLength(n) > P.bigintBits) fail("NUMERIC_RESOURCE", "BigInt exceeds numeric-profile-v1.");
  return n;
}

/** Parse digits directly. JS numbers are used only for the bounded exponent. */
export function decimal(rawToken: string): ExactDecimal {
  if (typeof rawToken !== "string" || rawToken.length === 0 || !/^[\x00-\x7f]*$/.test(rawToken)) fail("NUMERIC_TOKEN", "Expected an ASCII decimal token.");
  if (rawToken.length > P.tokenBytes) fail("NUMERIC_RESOURCE", "Numeric token exceeds 256 ASCII bytes.");
  const match = /^(-?)(0|[1-9][0-9]*)(?:\.([0-9]+))?(?:[eE]([+-]?)([0-9]+))?$/.exec(rawToken);
  if (!match || match[0].length !== rawToken.length) fail("NUMERIC_TOKEN", "Invalid decimal token; coercion is forbidden.");
  const digits = match[2] + (match[3] ?? "");
  if (digits.length > P.mantissaDigits) fail("NUMERIC_RESOURCE", "Mantissa exceeds 128 digits.");
  let exponent = 0;
  for (const digit of match[5] ?? "") {
    exponent = exponent * 10 + digit.charCodeAt(0) - 48;
    if (exponent > P.exponentMaximum) fail("NUMERIC_RESOURCE", "Source exponent exceeds numeric-profile-v1.");
  }
  if (match[4] === "-") exponent = -exponent;
  let coefficient = BigInt((match[1] || "") + digits);
  let exponent10 = exponent - (match[3]?.length ?? 0);
  if (coefficient === 0n) exponent10 = 0;
  else while (coefficient % 10n === 0n) { coefficient /= 10n; exponent10++; }
  if (exponent10 < P.exponentMinimum || exponent10 > P.exponentMaximum) fail("NUMERIC_RESOURCE", "Normalized exponent exceeds numeric-profile-v1.");
  const token = coefficient.toString() + (exponent10 === 0 ? "" : `e${exponent10}`);
  return Object.freeze({ kind: "exact_decimal", coefficient, exponent10, token, rawToken, provenance: "exact_token" });
}

export function captureBinary64(value: number): ExactDecimal {
  if (typeof value !== "number" || !Number.isFinite(value)) fail("NUMERIC_TOKEN", "Expected finite upstream binary64.");
  return Object.freeze({ ...decimal(String(value)), provenance: "binary64_capture" });
}

export function isExactDecimal(value: unknown): value is ExactDecimal {
  return value !== null && typeof value === "object" && Object.hasOwn(value, "kind")
    && (value as ExactDecimal).kind === "exact_decimal";
}

export function isInteger(value: ExactDecimal): boolean { return value.coefficient === 0n || value.exponent10 >= 0; }

function gcd(a: bigint, b: bigint): bigint {
  a = abs(a); b = abs(b);
  while (b !== 0n) { const remainder = a % b; a = b; b = remainder; }
  return a;
}

export function rational(numerator: bigint, denominator: bigint): Rational {
  bounded(numerator); bounded(denominator);
  if (denominator <= 0n) fail("NUMERIC_WIRE", "Denominator must be positive.");
  const divisor = gcd(numerator, denominator);
  return Object.freeze({ numerator: numerator / divisor, denominator: denominator / divisor });
}

export function decimalRational(value: ExactDecimal): Rational {
  const power = 10n ** BigInt(Math.abs(value.exponent10)); // bounded exponent: at most 3402 bits
  return value.exponent10 >= 0 ? rational(value.coefficient * power, 1n) : rational(value.coefficient, power);
}

/** Exact decimal ordering for static bounds. Alignment is bounded by the decimal profile. */
export function compareDecimal(a: ExactDecimal, b: ExactDecimal): -1 | 0 | 1 {
  const exponent = Math.min(a.exponent10, b.exponent10);
  const left = bounded(a.coefficient * 10n ** BigInt(a.exponent10 - exponent));
  const right = bounded(b.coefficient * 10n ** BigInt(b.exponent10 - exponent));
  return left < right ? -1 : left > right ? 1 : 0;
}

function closedWire(value: unknown, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)
    || Object.keys(value).length !== keys.length || !keys.every(k => Object.hasOwn(value, k))) fail("NUMERIC_WIRE", "Invalid closed numeric wire record.");
  return value as Record<string, unknown>;
}
export function encodeDecimal(value: ExactDecimal): DecimalWire { return Object.freeze({ kind: "decimal", token: value.token }); }
export function decodeDecimal(value: unknown): ExactDecimal {
  const wire = closedWire(value, ["kind", "token"]);
  if (wire.kind !== "decimal" || typeof wire.token !== "string") fail("NUMERIC_WIRE", "Invalid decimal wire types.");
  const result = decimal(wire.token);
  if (result.token !== wire.token) fail("NUMERIC_WIRE", "Wire decimal must use canonical representation.");
  return result;
}

function wireInteger(value: unknown): bigint {
  if (typeof value !== "string" || !/^(0|-?[1-9][0-9]*)$/.test(value)) fail("NUMERIC_WIRE", "Expected canonical integer string.");
  // Check length and lexicographic bound BEFORE BigInt allocation (no huge wire integers).
  const digits = value.startsWith("-") ? value.slice(1) : value;
  const maximum = ((1n << BigInt(P.bigintBits)) - 1n).toString();
  if (digits.length > maximum.length || digits.length === maximum.length && digits > maximum) fail("NUMERIC_RESOURCE", "Wire integer exceeds 16384 bits.");
  return BigInt(value);
}
export function encodeRational(value: Rational): RationalWire {
  const normalized = rational(value.numerator, value.denominator);
  return Object.freeze({ kind: "rational", numerator: normalized.numerator.toString(), denominator: normalized.denominator.toString() });
}
/** Internal Derived/snapshot/trace codec only; not a raw fact decoder. */
export function decodeRational(value: unknown): Rational {
  const wire = closedWire(value, ["kind", "numerator", "denominator"]);
  if (wire.kind !== "rational") fail("NUMERIC_WIRE", "Invalid rational kind.");
  const numerator = wireInteger(wire.numerator), denominator = wireInteger(wire.denominator);
  const result = rational(numerator, denominator);
  if (result.numerator !== numerator || result.denominator !== denominator) fail("NUMERIC_WIRE", "Wire rational must be reduced (zero is 0/1).");
  return result;
}
