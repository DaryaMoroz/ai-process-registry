export const PHASES = ["capture", "syntax", "structure", "identities", "catalog", "references", "dsl", "semantics", "dependencies", "coverage"] as const;
export type Phase = typeof PHASES[number];
export type Diagnostic = Readonly<{
  code: string;
  category: "CONFIG" | "RESOURCE" | "IO" | "IMPLEMENTATION";
  phase: Phase;
  path: string;
  message: string;
  rule_id?: string;
  line?: number;
  column?: number;
  affected_result_refs: readonly string[];
  evidence_refs: readonly string[];
}>;

export function diagnostic(phase: Phase, code: string, path: string, message: string, extra: Partial<Diagnostic> = {}): Diagnostic {
  return Object.freeze({ phase, code, path, message, category: "CONFIG", affected_result_refs: Object.freeze([]), evidence_refs: Object.freeze([]), ...extra });
}

const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
export function sortedDiagnostics(items: readonly Diagnostic[]): readonly Diagnostic[] {
  return Object.freeze([...items].sort((a, b) => PHASES.indexOf(a.phase) - PHASES.indexOf(b.phase)
    || compare(a.path, b.path) || compare(a.code, b.code) || compare(a.rule_id ?? "", b.rule_id ?? "")));
}

export const pointerPart = (key: string) => key.replace(/~/g, "~0").replace(/\//g, "~1");
