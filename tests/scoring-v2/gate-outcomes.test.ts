import { describe, expect, it } from "vitest";
import { gateSpecs, GATE_LOWERING_ID, lowerRequirementGatesV2 } from "../../src/server/scoring-v2/gate-outcomes";
import { validateConfigV2, type IRNode } from "../../src/server/scoring-v2/validator";
import { record } from "../../src/server/scoring-v2/model";
import { frozenCandidate, mutate } from "./mutations";

function nodes(node: IRNode): IRNode[] {
  return [node, ...(node.kind === "constant" ? nodes(node.value) : node.kind === "sequence" ? node.items.flatMap(nodes) : node.kind === "record" || node.kind === "operation" || node.kind === "call" ? node.fields.flatMap(f => nodes(f.value)) : [])];
}
const frozen = frozenCandidate();
const compiled = validateConfigV2(frozen);
if (!compiled.ok) throw new Error(JSON.stringify(compiled.diagnostics));
for (const spec of gateSpecs) {
  const id = `${spec.criterion}_REQUIREMENT_GATE_v2.0`, path = ["criteria", spec.criterion, "rules", id];
  describe(`approved ${id} lowering`, () => {
    it("preserves the source type, identity, evidence dependency and all three typed outcomes", () => {
      const result = lowerRequirementGatesV2(frozen);
      expect(result.diagnostics).toEqual([]);
      const gate = result.gates.find(g => g.ruleId === id)!;
      expect(gate).toMatchObject({ sourcePath: "/" + path.join("/"), sourceOutputType: "score_or_null", effectiveType: "requirement_gate_outcome", loweringIdentity: GATE_LOWERING_ID, sourceConfigSha256: frozen.canonicalSha256 });
      expect(gate.branches).toEqual([
        { when: "CONFIRMED_NOT_REQUIRED", requireRuleRef: `#/criteria/${spec.criterion}/rules/${spec.criterion}_CONFIRMED_NOT_REQUIRED_v2.0`, outcome: "ABSENCE_SCORE_5" },
        { when: "REQUIRED", sourceLiteral: "EVALUATE_REQUIRED", outcome: "CONTINUE_REQUIRED" },
        { when: "otherwise", outcome: "INSUFFICIENT" },
      ]);
      expect(Object.isFrozen(gate.branches)).toBe(true);
      if (!compiled.ok) throw new Error("compiler failed");
      const ir = compiled.config.rules.find(r => r.id === id)!.ir;
      expect(nodes(ir).filter(n => n.kind === "gate_outcome").map(n => n.outcome)).toEqual(["INSUFFICIENT", "CONTINUE_REQUIRED"]);
      expect(nodes(ir).find(n => n.kind === "gate_absence_call")).toMatchObject({ target: gate.branches[0].requireRuleRef, onValidatedFive: "ABSENCE_SCORE_5", onNull: "INSUFFICIENT", onOther: "FAIL_CLOSED" });

    });
    it("lowers only consumer tests, preserving continuation and source row order", () => {
      if (!compiled.ok) throw new Error("compiler failed");
      const root = compiled.config.rules.find(r => r.id === spec.root)!;
      const tests = nodes(root.ir).filter(n => n.kind === "gate_test");
      expect(tests.map(t => t.sourcePath)).toEqual([
        `/criteria/${spec.criterion}/rules/${spec.root}/definition/rows/${spec.nullRow}/when`,
        `/criteria/${spec.criterion}/rules/${spec.root}/definition/rows/${spec.absenceRow}/when`,
      ]);
      for (const outcome of ["INSUFFICIENT", "ABSENCE_SCORE_5", "CONTINUE_REQUIRED"] as const) {
        // Discriminant matching requires no string/number comparison or scoring.
        expect(tests.filter(t => t.kind === "gate_test" && t.matches === outcome)).toHaveLength(outcome === "CONTINUE_REQUIRED" ? 0 : 1);
      }
      expect(root.effectiveOutputType).toBe("score_or_null");
      expect(nodes(root.ir).some(n => n.kind === "call")).toBe(true);
      if (spec.criterion === "F1") expect(nodes(root.ir).some(n => n.sourcePath.endsWith("/rows/1/when"))).toBe(true); // Conflict row remains before absence return.
    });
    it.each([
      ["kind", "NUMERIC_MAPPING"], ["output", { type: "gate_result" }],
      ["input_refs", []], ["precondition_refs", ["#/axes/VALUE"]], ["dependency_refs", []],
      ["definition/first_true_wins", false], ["definition/unknown_condition", "false"],
      ["definition/rows/1/then/literal", "UNKNOWN_SIGNAL"], ["definition/rows/1/then/literal", "5"],
      ["definition/rows/1/then/literal", true], ["definition/rows/1/when/args/0/select", "other_input"],
      ["definition/rows/1/when/args/1/literal", "CONFIRMED_NOT_REQUIRED"],
      ["definition/rows/0/then", { literal: 5 }], ["definition/rows/0/then/rule_ref", "#/axes/VALUE"],
      ["definition/rows/0/then/bindings", { invented: true }], ["definition/otherwise", 5],
      ["definition/unrecognized", true], ["unexpected", true],
    ] as const)("rejects altered source gate %s", (field, value) => {
      const candidate = mutate(doc => doc.setIn([...path, ...field.split("/")], value));
      const result = lowerRequirementGatesV2(candidate);
      expect(result.gates).toEqual([]);
      expect(result.diagnostics.some(d => d.code === "GATE_COMPAT_SHAPE" && d.rule_id === id)).toBe(true);
      const validated = validateConfigV2(candidate);
      expect(validated.ok).toBe(false);
      expect(validated).not.toHaveProperty("config");
    });
    it("rejects a duplicate approved rule ID at a different path", () => {
      const candidate = mutate(doc => doc.setIn(["other", id], doc.getIn(path, true)));
      expect(lowerRequirementGatesV2(candidate).diagnostics.some(d => d.code === "GATE_COMPAT_SHAPE")).toBe(true);
    });
    it("rejects missing source fields", () => {
      for (const field of ["rule_id", "definition", "output"]) {
        const candidate = mutate(doc => doc.deleteIn([...path, field]));
        expect(lowerRequirementGatesV2(candidate).diagnostics.length).toBeGreaterThan(0);
      }
    });
  });
}
describe("gate compatibility boundary", () => {
  it("does not turn generic GATE rules into control-outcome rules", () => {
    const candidate = mutate(doc => doc.setIn(["criteria", "F4", "rules", "F4_REGULATORY_ORGANIZATIONAL_CONSTRAINTS_v2.0", "definition", "rows", 0, "then"], { literal: "EVALUATE_REQUIRED" }));
    const result = validateConfigV2(candidate);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.diagnostics.some(d => d.code === "DSL_OUTPUT_TYPE")).toBe(true);
  });
  it("keeps raw source output and AST literal unchanged", () => {
    expect(frozen.ast.filter(n => n.raw === "EVALUATE_REQUIRED" && n.role === "value")).toHaveLength(3);
    expect(record(frozen.value)).toBe(true);
  });
});
