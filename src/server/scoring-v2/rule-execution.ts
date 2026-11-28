import { EvaluationBudget, evaluateExactBinary, KernelFailure } from "./arithmetic";
import type { Truth } from "./confirmation-eligibility";
import type { GateOutcome } from "./gate-outcomes";
import { decodeDecimal, decodeRational, decimalRational, isExactDecimal } from "./numeric";
import type { IRNode } from "./validator";

export function invariant(message: string): never {
  throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", message);
}

export function field(node: IRNode, name: string): IRNode | undefined {
  return "fields" in node ? node.fields.find(field => field.name === name)?.value : undefined;
}

export function need(node: IRNode, name: string): IRNode {
  return field(node, name) ?? invariant("Missing rule field " + node.sourcePath + "/" + name);
}

export function items(node: IRNode): readonly IRNode[] {
  return node.kind === "sequence" ? node.items : invariant("Expected a rule sequence at " + node.sourcePath);
}

function literal(node: IRNode): unknown {
  if (node.kind === "constant") return literal(node.value);
  if (node.kind === "sequence") return node.items.map(literal);
  if (node.kind === "literal") return isExactDecimal(node.value) ? Number(node.value.token) : node.value;
  return invariant("Expected a rule literal at " + node.sourcePath);
}

function truth(value: unknown): Truth {
  if (value === true || value === "TRUE") return "TRUE";
  if (value === false || value === "FALSE") return "FALSE";
  if (value == null || value === "UNKNOWN") return "UNKNOWN";
  return invariant("Invalid condition operand.");
}

export function choose(rule: IRNode, values: Readonly<Record<string, unknown>>, budget: EvaluationBudget, gate?: GateOutcome["kind"],
  rows = "rows") {
  function read(node: IRNode): unknown {
    budget.visit();
    if (node.kind === "selector") {
      if (!Object.hasOwn(values, node.binding.name)) return invariant("Unbound selector " + node.sourcePath);
      return values[node.binding.name];
    }
    if (node.kind === "gate_test") {
      if (gate === undefined) return invariant("Missing requirement gate " + node.producer);
      return node.matches === gate;
    }
    if (node.kind !== "operation") return literal(node);
    const args = items(need(node, "args")).map(read);
    switch (node.opcode) {
      case "is_null": return args[0] === null;
      case "eq":
      case "ne": {
        if (args[0] == null || args[1] == null || args[0] === "UNKNOWN" || args[1] === "UNKNOWN") return "UNKNOWN";
        return node.opcode === "eq" ? args[0] === args[1] : args[0] !== args[1];
      }
      case "in": {
        if (args[0] == null || args[1] == null) return "UNKNOWN";
        if (!Array.isArray(args[1])) return invariant("Expected membership collection.");
        return args[1].includes(args[0]);
      }
      case "and":
      case "all":
      case "or":
      case "any": {
        const terms = args.flat().map(truth);
        const positive = node.opcode === "and" || node.opcode === "all";
        if (!terms.length) return "UNKNOWN";
        if (terms.includes(positive ? "FALSE" : "TRUE")) return !positive;
        return terms.includes("UNKNOWN") ? "UNKNOWN" : positive;
      }
      default: return invariant("Unsupported condition " + node.sourcePath);
    }
  }
  const conditions: { pointer: string; truth: Truth }[] = [];
  for (const row of items(need(rule, rows))) {
    const condition = need(row, "when");
    const evaluated = truth(read(condition));
    conditions.push({ pointer: condition.sourcePath, truth: evaluated });
    if (evaluated === "TRUE") return { selected: need(row, "then"), conditions };
  }
  return { selected: field(rule, "otherwise") ?? need(rule, "otherwise_rule_ref"), conditions };
}

export function mappedScore(rule: IRNode, input: unknown, budget: EvaluationBudget) {
  if (typeof input === "string") {
    const mapping = need(rule, "qualitative_mapping");
    const entry = need(mapping, input);
    return { value: score(literal(entry)), pointer: entry.sourcePath };
  }
  const value = (input as { kind?: unknown }).kind === "rational"
    ? decodeRational(input) : decimalRational(decodeDecimal(input));
  const compare = (node: IRNode) => {
    if (node.kind !== "literal" || !isExactDecimal(node.value)) return invariant("Invalid exact boundary " + node.sourcePath);
    return evaluateExactBinary(budget, "compare", value, decimalRational(node.value)).result as -1 | 0 | 1;
  };
  for (const row of items(need(rule, "special_branches"))) {
    if (compare(need(row, "equals")) === 0) return { value: score(literal(need(row, "result"))), pointer: row.sourcePath };
  }
  for (const row of items(need(rule, "ranges"))) {
    budget.visit();
    const bound = (name: "lower" | "upper") => {
      const node = need(row, name);
      if (node.kind === "literal" && node.value === null) return true;
      const order = compare(node);
      return order === (name === "lower" ? 1 : -1) || order === 0 && literal(need(row, name + "_inclusive")) === true;
    };
    if (bound("lower") && bound("upper")) return { value: score(literal(need(row, "score"))), pointer: row.sourcePath };
  }
  return invariant("Eligible numeric input did not map at " + rule.sourcePath);
}

export function score(value: unknown): number | null {
  if (value === null) return null;
  if (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5) return value;
  return invariant("Invalid score outcome.");
}

export function output(node: IRNode) { return literal(node); }
