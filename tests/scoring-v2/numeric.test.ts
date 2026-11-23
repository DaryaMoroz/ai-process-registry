import { describe, expect, it } from "vitest";
import { captureBinary64, compareDecimal, decimal, decimalRational, decodeDecimal, decodeRational, encodeDecimal, encodeRational, isInteger, NumericFailure, rational } from "../../src/server/scoring-v2/numeric";

describe("numeric-profile-v1 codec (architecture §6.4)", () => {
  it.each(["1.20", "12e-1", "0.120e1"])("normalizes %s without losing raw provenance", raw => {
    expect(decimal(raw)).toMatchObject({ coefficient: 12n, exponent10: -1, token: "12e-1", rawToken: raw, provenance: "exact_token" });
  });
  it.each(["-0", "0.000", "0e1024", "-0e-1024"])("normalizes zero %s", raw => {
    expect(decimal(raw)).toMatchObject({ coefficient: 0n, exponent10: 0, token: "0" });
  });
  it("preserves the integer beyond binary64 precision and mathematical integer types", () => {
    expect(decimal("9007199254740993").coefficient).toBe(9007199254740993n);
    expect(isInteger(decimal("1.0"))).toBe(true);
    expect(isInteger(decimal("1.5"))).toBe(false);
    expect(isInteger(decimal("0.00"))).toBe(true);
  });
  it.each(["0", "-1", "1.20", "9007199254740993", "1e1024", "1e-1024", "1".repeat(128)])("round-trips %s and serializes canonically", raw => {
    const encoded = encodeDecimal(decimal(raw));
    expect(encodeDecimal(decodeDecimal(encoded))).toEqual(encoded);
    expect(JSON.stringify(encodeDecimal(decodeDecimal(JSON.parse(JSON.stringify(encoded)))))).toBe(JSON.stringify(encoded));
  });
  it.each(["", "+1", "01", "1.", ".1", "1e", "1e+", "1e-", "1_000", "0xff", "0o10", ".nan", "NaN", "Infinity", "true", " 1", "1\n", "１", "1/3"])("rejects invalid exact token %j", raw => {
    expect(() => decimal(raw)).toThrow(NumericFailure);
  });
  it("checks token, mantissa, source exponent and normalized exponent before excessive allocation", () => {
    expect(decimal("1e" + "0".repeat(253) + "1").token).toBe("1e1"); // 256 bytes
    expect(() => decimal("1e" + "0".repeat(254) + "1")).toThrow(/256/);
    expect(decimal("1".repeat(128)).rawToken).toHaveLength(128);
    expect(() => decimal("1".repeat(129))).toThrow(/128/);
    expect(decimal("1e1024").exponent10).toBe(1024);
    expect(decimal("1e-1024").exponent10).toBe(-1024);
    for (const raw of ["1e1025", "1e-1025", "10e1024", "0.1e-1024", "0e1025"]) expect(() => decimal(raw)).toThrow(/exponent/);
  });
  it("orders threshold ±1e-30 exactly", () => {
    const middle = decimal("10");
    expect(compareDecimal(decimal("9.999999999999999999999999999999"), middle)).toBe(-1);
    expect(compareDecimal(decimal("10.000000000000000000000000000001"), middle)).toBe(1);
    expect(compareDecimal(middle, decimal("1e1"))).toBe(0);
    expect(compareDecimal(decimal("-1e1024"), decimal("1e-1024"))).toBe(-1);
  });
  // Frozen S §9.1 / Y numeric mappings: endpoints from all seven ranges tables.
  // This tests capture/codec/order only, not criterion scoring or range coverage (B2/C).
  it.each([0, 1, 5, 10, 11, 12, 15, 20, 30, 40, 51, 52, 60, 70, 85, 90, 100, 249, 250, 500, 999, 1000, 2000, 10000])("preserves boundary %s and adjacent 1e-30 values", threshold => {
    const scaled = BigInt(threshold) * 10n ** 30n;
    const below = decimal(`${scaled - 1n}e-30`);
    const at = decimal(String(threshold));
    const above = decimal(`${scaled + 1n}e-30`);
    expect(compareDecimal(below, at)).toBe(-1);
    expect(compareDecimal(above, at)).toBe(1);
    for (const value of [below, at, above]) expect(encodeDecimal(decodeDecimal(encodeDecimal(value)))).toEqual(encodeDecimal(value));
  });
  it("converts to reduced rationals without approximation", () => {
    expect(decimalRational(decimal("1.20"))).toEqual({ numerator: 6n, denominator: 5n });
    expect(encodeRational(rational(100n, 3n))).toEqual({ kind: "rational", numerator: "100", denominator: "3" });
    expect(decimalRational(decimal("1e1024")).denominator).toBe(1n);
    expect(decimalRational(decimal("1e-1024")).denominator).toBe(10n ** 1024n);
  });
  it("enforces canonical, closed wire records without coercion", () => {
    for (const value of ["1.2", true, 1.2, { kind: "decimal", token: 1.2 }, { kind: "decimal", token: "1.20" }, { kind: "decimal", token: "12e-1", extra: true }, Object.create({ kind: "decimal", token: "1" })]) {
      expect(() => decodeDecimal(value)).toThrow(NumericFailure);
    }
    for (const [numerator, denominator] of [["2", "4"], ["0", "2"], ["-0", "1"], ["01", "1"], ["1", "0"], ["1", "-1"], ["1", "1.0"]]) {
      expect(() => decodeRational({ kind: "rational", numerator, denominator })).toThrow(NumericFailure);
    }
    expect(() => decodeRational({ kind: "rational", numerator: 1, denominator: "1" })).toThrow(NumericFailure);
  });
  it("round-trips internal rationals at the 16384-bit boundary and rejects one bit over", () => {
    const max = (1n << 16384n) - 1n;
    for (const value of [rational(0n, 1n), rational(-100n, 3n), rational(max, 1n), rational(1n, max)]) {
      expect(decodeRational(encodeRational(value))).toEqual(value);
    }
    expect(() => decodeRational({ kind: "rational", numerator: (1n << 16384n).toString(), denominator: "1" })).toThrow(/16384/);
    expect(() => decodeRational({ kind: "rational", numerator: "1", denominator: "9".repeat(100_000) })).toThrow(NumericFailure);
  });
  it("captures existing binary64 honestly; replay does not restore upstream precision", () => {
    const captured = captureBinary64(0.1 + 0.2);
    expect(captured).toMatchObject({ rawToken: "0.30000000000000004", provenance: "binary64_capture" });
    expect(encodeDecimal(decodeDecimal(encodeDecimal(captured)))).toEqual(encodeDecimal(captured));
    for (const invalid of [NaN, Infinity, -Infinity, true, "1"]) expect(() => captureBinary64(invalid as number)).toThrow(NumericFailure);
  });
});
