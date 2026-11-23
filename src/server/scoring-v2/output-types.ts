import { lowerRequirementGatesV2 } from "./gate-outcomes";
import { diagnostic, pointerPart, sortedDiagnostics, type Diagnostic } from "./diagnostics";
import { isLoadedCandidate, type ConfigObject, type ConfigValue, type LoadedConfigCandidate } from "./loader";
import { compareDecimal, decimal, isExactDecimal, isInteger } from "./numeric";

const object = (value: ConfigValue | undefined): value is ConfigObject =>
  value !== null && typeof value === "object" && !Array.isArray(value) && !isExactDecimal(value);

/** Partial B2 type guard, NOT a Config Validator or compiler.
 * Checks direct literal outcomes of score_or_null ordered tables. Rule calls and
 * other DSL forms need the remaining B2 compiler; no validated handle is issued.
 */
export function checkScoreOutputLiteralsV2(candidate: LoadedConfigCandidate): readonly Diagnostic[] {
  if (!isLoadedCandidate(candidate)) return Object.freeze([diagnostic("capture", "CANDIDATE_IDENTITY", "", "An authentic loader capture is required.")]);
  const lowered = lowerRequirementGatesV2(candidate, false);
  const approvedPaths = new Set(lowered.gates.map(gate => gate.sourcePath));
  const diagnostics: Diagnostic[] = [...lowered.diagnostics];
  const locations = new Map(candidate.ast.filter(node => node.role === "value").map(node => [node.path, node.location]));
  function report(path: string, ruleId: string) {
    const location = locations.get(path);
    diagnostics.push(diagnostic("dsl", "DSL_OUTPUT_TYPE", path,
      "Direct literal outcome is incompatible with declared score_or_null (integer 1..5 or null); no string/control-token coercion is authorized.",
      { rule_id: ruleId, ...(location ? { line: location.line, column: location.column } : {}) }));
  }
  function checkLiteral(value: ConfigValue, path: string, ruleId: string) {
    if (value === null) return;
    if (!object(value) || !Object.hasOwn(value, "literal")) return; // Other forms are outside this partial guard.
    const literal = value.literal;
    if (literal === null) return;
    if (!isExactDecimal(literal) || !isInteger(literal)
      || compareDecimal(literal, decimal("1")) < 0 || compareDecimal(literal, decimal("5")) > 0) report(`${path}/literal`, ruleId);
  }
  function visit(value: ConfigValue, path: string): void {
    if (Array.isArray(value)) { value.forEach((item, index) => visit(item, `${path}/${index}`)); return; }
    if (!object(value)) return;
    if (typeof value.rule_id === "string" && object(value.output) && value.output.type === "score_or_null"
      && object(value.definition) && value.definition.operator === "ordered_decision_table" && !approvedPaths.has(path)) {
      const definition = value.definition;
      if (Array.isArray(definition.rows)) definition.rows.forEach((row, index) => {
        if (object(row) && Object.hasOwn(row, "then")) checkLiteral(row.then, `${path}/definition/rows/${index}/then`, value.rule_id as string);
      });
      if (Object.hasOwn(definition, "otherwise")) checkLiteral(definition.otherwise, `${path}/definition/otherwise`, value.rule_id);
    }
    for (const [key, item] of Object.entries(value)) visit(item, `${path}/${pointerPart(key)}`);
  }
  visit(candidate.value, "");
  return sortedDiagnostics(diagnostics);
}
