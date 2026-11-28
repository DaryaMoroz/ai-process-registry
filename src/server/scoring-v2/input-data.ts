import { createHash } from "node:crypto";
import { KernelFailure } from "./arithmetic";
import { immutable } from "./model";

export type Check<T> = (value: unknown) => value is T;
type Checked<P> = P extends Check<infer T> ? T : never;

export function plain(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && [null, Object.prototype].includes(Object.getPrototypeOf(value));
}

type RecordVisitor = (entry: unknown) => boolean;
type RecordWalk = (value: unknown, visit: RecordVisitor) => boolean;
const recordWalks = new WeakMap<Check<unknown>, RecordWalk>();

export function visitSchemaRecords(schema: Check<unknown>, value: unknown, visit: RecordVisitor): boolean {
  return recordWalks.get(schema)?.(value, visit) ?? true;
}

// Record positions remain discoverable even when validation of one field fails.
export function recordDefinition<T>(schema: Check<T>): Check<T> {
  const children = recordWalks.get(schema);
  recordWalks.set(schema, (value, visit) =>
    (!plain(value) || !anyRef(value.ref) || visit(value)) && (children?.(value, visit) ?? true));
  return schema;
}

export function shape<const S extends Record<string, Check<unknown>>>(fields: S) {
  const validate = (value: unknown): value is { readonly [K in keyof S]: Checked<S[K]> } =>
    plain(value) && Object.keys(value).length === Object.keys(fields).length
    && Object.entries(fields).every(([key, check]) => Object.hasOwn(value, key) && check(value[key]));
  const children = Object.entries(fields).filter(([, schema]) => recordWalks.has(schema));
  if (children.length) recordWalks.set(validate, (value, visit) => !plain(value) ||
    children.every(([field, schema]) => visitSchemaRecords(schema, value[field], visit)));
  return validate;
}

export const id: Check<string> = (value): value is string => typeof value === "string" && value.length > 0;
export const yesNo: Check<boolean> = (value): value is boolean => typeof value === "boolean";
export const hash: Check<string> = (value): value is string => typeof value === "string" && /^[a-f0-9]{64}$/u.test(value);
export const oneOf = <const T extends readonly string[]>(...tokens: T): Check<T[number]> =>
  (value): value is T[number] => typeof value === "string" && tokens.includes(value);
export function nullable<T>(check: Check<T>): Check<T | null> {
  const validate = (value: unknown): value is T | null => value === null || check(value);
  const walk = recordWalks.get(check);
  if (walk) recordWalks.set(validate, walk);
  return validate;
}
export function list<T>(check: Check<T>): Check<readonly T[]> {
  const validate = (value: unknown): value is readonly T[] => Array.isArray(value) && value.every(check);
  const walk = recordWalks.get(check);
  if (walk) recordWalks.set(validate, (value, visit) => !Array.isArray(value) || value.every(item => walk(item, visit)));
  return validate;
}
export const idSet: Check<readonly string[]> = (value): value is readonly string[] =>
  list(id)(value) && new Set(value).size === value.length;
export const typedRef = <const T extends string>(kind: T) => shape({ record_type: oneOf(kind), id, version: id });
export const anyRef = shape({ record_type: id, id, version: id });
export type TypedRef<T extends string = string> = Readonly<{ record_type: T; id: string; version: string }>;
export const refKey = (ref: TypedRef): string => JSON.stringify([ref.record_type, ref.id, ref.version]);
export const sameRef = (a: TypedRef, b: TypedRef): boolean => refKey(a) === refKey(b);

export function codePointOrder(a: string, b: string): number {
  const left = Array.from(a);
  const right = Array.from(b);
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const difference = left[i].codePointAt(0)! - right[i].codePointAt(0)!;
    if (difference !== 0) return difference;
  }
  return left.length - right.length;
}

function instant(value: string): { second: number; fraction: string } | undefined {
  const tokens = /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d:\d\d)(?:\.(\d+))?(Z|[+-]\d\d:\d\d)$/u.exec(value);
  if (!tokens) return;
  const base = Date.parse(tokens[1] + "T" + tokens[2] + "Z");
  const offset = tokens[4];
  if (!Number.isFinite(base) || new Date(base).toISOString().slice(0, 19) !== tokens[1] + "T" + tokens[2]) return;
  const hours = offset === "Z" ? 0 : Number(offset.slice(1, 3));
  const minutes = offset === "Z" ? 0 : Number(offset.slice(4, 6));
  if (hours > 23 || minutes > 59) return;
  const shift = (offset.startsWith("-") ? -1 : 1) * (hours * 3600 + minutes * 60);
  return { second: base / 1000 - shift, fraction: (tokens[3] ?? "").replace(/0+$/u, "") };
}

export const timestamp: Check<string> = (value): value is string =>
  typeof value === "string" && instant(value) !== undefined;

export function compareTime(a: string, b: string): number {
  const left = instant(a), right = instant(b);
  if (!left || !right) throw new TypeError("Invalid zoned timestamp.");
  return left.second - right.second || codePointOrder(left.fraction, right.fraction);
}

export const period = shape({ from: timestamp, until: nullable(timestamp) });
export type Period = Checked<typeof period>;

export function containsPeriod(outer: Period, inner: Period): boolean {
  if (outer.until !== null && compareTime(outer.from, outer.until) > 0
    || inner.until !== null && compareTime(inner.from, inner.until) > 0) return false;
  return compareTime(outer.from, inner.from) <= 0
    && (outer.until === null || inner.until !== null && compareTime(outer.until, inner.until) >= 0);
}

type Json = null | boolean | number | string | { [key: string]: Json } | Json[];

function encoding(value: Json): string {
  if (Array.isArray(value)) return "[" + value.map(encoding).join(",") + "]";
  if (value !== null && typeof value === "object") {
    return "{" + Object.keys(value).sort(codePointOrder).map(key => JSON.stringify(key) + ":" + encoding(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

const maxInput = Object.freeze({ bytes: 16 * 1024 * 1024, depth: 64, nodes: 100_000, collection: 10_000 });

/** Capture JSON data without retaining aliases, consulting prototypes or invoking getters. */
export function captureInputData(value: unknown) {
  let nodes = 0;
  let bytes = 0;
  const active = new Set<object>();
  const resource = () => new KernelFailure("EXECUTION_LIMIT_EXCEEDED", "Input snapshot exceeds numeric-profile-v1.");
  function addBytes(amount: number) {
    bytes += amount;
    if (bytes > maxInput.bytes) throw resource();
  }
  function read(current: unknown, depth: number): Json {
    nodes++;
    if (nodes > maxInput.nodes || depth > maxInput.depth) throw resource();
    if (current === null || typeof current === "boolean" || typeof current === "string"
      || typeof current === "number" && Number.isSafeInteger(current)) {
      addBytes(Buffer.byteLength(JSON.stringify(current), "utf8"));
      return current;
    }
    if ((!plain(current) && !Array.isArray(current)) || active.has(current)) throw new TypeError("Snapshot must be plain acyclic JSON data.");
    active.add(current);
    const keys = Reflect.ownKeys(current);
    if (Array.isArray(current)) {
      if (current.length > maxInput.collection) throw resource();
      if (keys.length !== current.length + 1) throw new TypeError("Expected a dense JSON array.");
      addBytes(2 + Math.max(0, current.length - 1));
      const array: Json[] = [];
      for (let i = 0; i < current.length; i++) array.push(read(property(current, String(i)), depth + 1));
      active.delete(current);
      return array;
    }
    addBytes(2 + Math.max(0, keys.length - 1));
    const result = Object.create(null) as Record<string, Json>;
    if (!keys.every(key => typeof key === "string")) throw new TypeError("JSON object keys must be strings.");
    for (const key of keys.sort(codePointOrder)) {
      addBytes(1 + Buffer.byteLength(JSON.stringify(key), "utf8"));
      result[key] = read(property(current, key), depth + 1);
    }
    active.delete(current);
    return result;
  }
  const captured = immutable(read(value, 0));
  const sha256 = createHash("sha256").update(encoding(captured), "utf8").digest("hex");
  return { captured, sha256 };
}

function property(value: object, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) throw new TypeError("Expected an own JSON data property.");
  return descriptor.value;
}
