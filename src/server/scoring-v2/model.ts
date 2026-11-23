import { isExactDecimal } from "./numeric";
import type { ConfigObject, ConfigValue } from "./loader";
export const record = (value: unknown): value is ConfigObject => value !== null && typeof value === "object" && !Array.isArray(value) && !isExactDecimal(value);
export const escapePointer = (value: string) => value.replace(/~/g, "~0").replace(/\//g, "~1");
export function at(root: ConfigValue, pointer: string): ConfigValue | undefined {
  if (pointer === "" || pointer === "#") return root;
  const path = pointer.startsWith("#/") ? pointer.slice(1) : pointer;
  if (!path.startsWith("/") || /~(?![01])/u.test(path)) return undefined;
  let current: ConfigValue | undefined = root;
  for (const part of path.slice(1).split("/")) {
    const key = part.replace(/~1/g, "/").replace(/~0/g, "~");
    if (Array.isArray(current)) {
      if (!/^(0|[1-9][0-9]*)$/.test(key)) return undefined;
      current = current[Number(key)];
    } else if (record(current) && Object.hasOwn(current, key)) current = current[key];
    else return undefined;
  }
  return current;
}
export function walk(value: ConfigValue, visit: (value: ConfigValue, path: string) => void, path = ""): void {
  visit(value, path);
  if (Array.isArray(value)) value.forEach((item, i) => walk(item, visit, `${path}/${i}`));
  else if (record(value)) for (const [key, item] of Object.entries(value)) walk(item, visit, `${path}/${escapePointer(key)}`);
}
export function immutable<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const item of Object.values(value)) immutable(item);
    Object.freeze(value);
  }
  return value;
}
