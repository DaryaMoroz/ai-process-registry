import { diagnostic, sortedDiagnostics, type Diagnostic } from "./diagnostics";
import { isLoadedCandidate, type ConfigValue, type LoadedConfigCandidate } from "./loader";
import { at, immutable, record, walk } from "./model";

export const GATE_LOWERING_ID = "gate-outcome-compat-v1";
export type GateOutcome = Readonly<{ kind: "ABSENCE_SCORE_5" } | { kind: "CONTINUE_REQUIRED" } | { kind: "INSUFFICIENT" }>;
export type GateLowering = Readonly<{
  ruleId: string; sourcePath: string; sourceOutputType: "score_or_null";
  effectiveType: "requirement_gate_outcome"; loweringIdentity: typeof GATE_LOWERING_ID;
  sourceConfigSha256: string; specRefs: readonly string[];
  branches: readonly [
    Readonly<{ when: "CONFIRMED_NOT_REQUIRED"; requireRuleRef: string; outcome: "ABSENCE_SCORE_5" }>,
    Readonly<{ when: "REQUIRED"; sourceLiteral: "EVALUATE_REQUIRED"; outcome: "CONTINUE_REQUIRED" }>,
    Readonly<{ when: "otherwise"; outcome: "INSUFFICIENT" }>
  ];
  consumerTests: readonly Readonly<{ sourcePath: string; matches: GateOutcome["kind"] }>[];
}>;
export const gateSpecs = immutable([
  { criterion: "F1", section: "10", selector: "data_requirement_status", root: "F1_DATA_AVAILABILITY_READINESS_v2.0", nullRow: 0, absenceRow: 2 },
  { criterion: "F2", section: "11", selector: "integration_requirement_status", root: "F2_INTEGRATION_COMPLEXITY_v2.0", nullRow: 0, absenceRow: 1 },
  { criterion: "F3", section: "12", selector: "technical_solution_requirement_status", root: "F3_TECHNICAL_SOLUTION_MATURITY_v2.0", nullRow: 0, absenceRow: 1 },
]);
function expectedRule(criterion: string, section: string, selector: string): ConfigValue {
  const absent = `#/criteria/${criterion}/rules/${criterion}_CONFIRMED_NOT_REQUIRED_v2.0`;
  return { rule_id: `${criterion}_REQUIREMENT_GATE_v2.0`, spec_refs: [`SCORING_ENGINE_SPEC_V2_DRAFT.md:0.4:\u00a7${section}`], kind: "GATE",
    input_refs: [`#/criteria/${criterion}/inputs`], precondition_refs: [],
    definition: { operator: "ordered_decision_table", first_true_wins: true, unknown_condition: "continue_without_treating_as_false_evidence",
      rows: [ { when: { op: "eq", args: [{ select: selector }, { literal: "CONFIRMED_NOT_REQUIRED" }] }, then: { rule_ref: absent, bindings: {} } },
        { when: { op: "eq", args: [{ select: selector }, { literal: "REQUIRED" }] }, then: { literal: "EVALUATE_REQUIRED" } } ], otherwise: null },
    output: { type: "score_or_null" }, dependency_refs: [absent] };
}
function equal(a: ConfigValue | undefined, b: ConfigValue): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => equal(x, b[i]));
  if (record(a) && record(b)) return Object.keys(a).length === Object.keys(b).length && Object.entries(b).every(([key, x]) => Object.hasOwn(a, key) && equal(a[key], x));
  return false;
}
/** Static compatibility lowering only; no facts, eligibility decisions or scoring are executed. */
export function lowerRequirementGatesV2(candidate: LoadedConfigCandidate, requireAll = true): Readonly<{
  gates: readonly GateLowering[]; diagnostics: readonly Diagnostic[];
}> {
  if (!isLoadedCandidate(candidate)) return immutable({ gates: [], diagnostics: [diagnostic("capture", "CANDIDATE_IDENTITY", "", "Authentic capture required.")] });
  const gates: GateLowering[] = [], diagnostics: Diagnostic[] = [];
  const allowed = new Set(gateSpecs.map(s => `/criteria/${s.criterion}/rules/${s.criterion}_REQUIREMENT_GATE_v2.0`));
  const locations = new Map(candidate.ast.filter(n => n.role === "value").map(n => [n.path, n.location]));
  function fail(path: string, id: string, message: string) {
    const loc = locations.get(path);
    diagnostics.push(diagnostic("dsl", "GATE_COMPAT_SHAPE", path, message, { rule_id: id, ...(loc ? { line: loc.line, column: loc.column } : {}) }));
  }
  for (const s of gateSpecs) {
    const id = `${s.criterion}_REQUIREMENT_GATE_v2.0`, path = `/criteria/${s.criterion}/rules/${id}`;
    const rule = at(candidate.value, path);
    if (rule === undefined && !requireAll) continue;
    if (!equal(rule, expectedRule(s.criterion, s.section, s.selector))) { fail(path, id, "Gate compatibility requires the complete exact approved source structure."); continue; }
    const root = `/criteria/${s.criterion}/rules/${s.root}/definition/rows`;
    const tests = [{ sourcePath: `${root}/${s.nullRow}/when`, matches: "INSUFFICIENT" as const },
      { sourcePath: `${root}/${s.absenceRow}/when`, matches: "ABSENCE_SCORE_5" as const }];
    gates.push(immutable({ ruleId: id, sourcePath: path, sourceOutputType: "score_or_null", effectiveType: "requirement_gate_outcome", loweringIdentity: GATE_LOWERING_ID,
      sourceConfigSha256: candidate.canonicalSha256, specRefs: [`SCORING_ENGINE_SPEC_V2_DRAFT.md:0.4:\u00a7${s.section}`],
      branches: [{ when: "CONFIRMED_NOT_REQUIRED", requireRuleRef: `#/criteria/${s.criterion}/rules/${s.criterion}_CONFIRMED_NOT_REQUIRED_v2.0`, outcome: "ABSENCE_SCORE_5" },
        { when: "REQUIRED", sourceLiteral: "EVALUATE_REQUIRED", outcome: "CONTINUE_REQUIRED" }, { when: "otherwise", outcome: "INSUFFICIENT" }], consumerTests: tests }));
  }
  walk(candidate.value, (value, path) => {
    if (record(value) && typeof value.rule_id === "string" && gateSpecs.some(s => value.rule_id === `${s.criterion}_REQUIREMENT_GATE_v2.0`) && !allowed.has(path))
      fail(path, value.rule_id, "Approved gate ID at an unauthorized path.");
  });
  return immutable({ gates: diagnostics.length ? [] : gates, diagnostics: sortedDiagnostics(diagnostics) });
}
