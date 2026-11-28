export type Section = "workspace" | "opportunity" | "hypotheses" | "assessment" | "interviews" | "prioritization";
export type Route = { section: Section; processId?: string; hypothesisId?: string; query: URLSearchParams };
export type Query = Record<string, string | string[] | undefined>;
const id = /^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$/;
const identifiers = ["version", "scope", "snapshot", "baseline", "registryVersion", "selected", "process", "hypothesis", "view"];
const single = [...identifiers, "page", "sort", "tab", "mode", "returnTo", "search", "priority", "attention"];
export function parseRoute(path: string[], input: Query, nested = false): Route | null {
  if (!path.every(part => id.test(part))) return null;
  const [root, processId, child, hypothesisId] = path;
  let section: Section;
  if (root === "processes" && path.length <= 4 && (!child || child === "hypotheses")) {
    section = hypothesisId ? "assessment" : child ? "hypotheses" : processId ? "opportunity" : "workspace";
  } else if (path.length === 1 && (root === "interviews" || root === "prioritization")) {
    section = root;
  } else return null;

  const query = new URLSearchParams();
  for (const [key, raw] of Object.entries(input)) {
    if (!id.test(key)) return null;
    const values = typeof raw === "string" ? [raw] : raw ?? [];
    if (single.includes(key) && values.length > 1) return null;
    for (const value of values) {
      if (!value.trim() || value.length > 512 || /[\u0000-\u001f\u007f]/.test(value)) return null;
      if (identifiers.includes(key) && !id.test(value)) return null;
      if (section === "workspace") {
        if (key === "priority" && !["A", "B", "INSUFFICIENT_DATA"].includes(value)) return null;
        if (key === "attention" && !["missing", "conflicts", "blockers", "risks"].includes(value)) return null;
        if (key === "sort" && !["name", "name-desc"].includes(value)) return null;
      }
      if (key === "page" && !/^\d{1,9}$/.test(value)) return null;
      if (key === "mode" && !["contexts", "experts", "questions"].includes(value.toLowerCase())) return null;
      if (key === "tab" && section === "opportunity" && !["opportunity", "data", "history"].includes(value)) return null;
      if (key === "returnTo" && (nested || section !== "interviews" || !validReturn(value, input))) return null;
      query.append(key, value);
    }
  }
  return { section, processId: root === "processes" ? processId : undefined, hypothesisId, query };
}
function validReturn(value: string, context: Query): boolean {
  const [path, raw = ""] = value.split("?");
  if (!/^\/[A-Za-z0-9._~/-]+$/.test(path) || path.includes("//") || value.includes("#") || value.split("?").length > 2) return false;
  const query = Object.create(null) as Query;
  for (const [key, item] of new URLSearchParams(raw)) {
    const previous = query[key];
    query[key] = previous === undefined ? item : [...(Array.isArray(previous) ? previous : [previous]), item];
  }
  const route = parseRoute(path.slice(1).split("/"), query, true);
  if (!route) return false;
  if (route.section === "assessment") {
    return route.processId === context.process && route.hypothesisId === context.hypothesis &&
      route.query.get("version") === (context.version ?? null) && route.query.get("scope") === (context.scope ?? null);
  }
  if (route.section === "workspace") {
    return !route.query.has("selected") || route.query.get("selected") === context.process;
  }
  return !route.processId || route.processId === context.process;
}
