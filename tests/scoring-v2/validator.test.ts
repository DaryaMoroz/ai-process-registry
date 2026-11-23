import { readFileSync } from "node:fs";
import { isMap } from "yaml";
import { frozenCandidate, mutate } from "./mutations";
import { record, at } from "../../src/server/scoring-v2/model";
import { describe, expect, it } from "vitest";
import { validateConfigV2, isValidatedRuntimeConfig } from "../../src/server/scoring-v2/validator";
import { loadConfigV2 } from "../../src/server/scoring-v2/loader";
import { frozenBytes, frozenSources } from "./helpers";

describe("B2 first-package compiler", () => {
  it("compiles the actual frozen package to authentic immutable IR with 90/90 bindings", () => {
    const loaded = loadConfigV2({ sourceLocator: "frozen", bytes: frozenBytes(), sources: frozenSources() });
    if (!loaded.ok) throw new Error(JSON.stringify(loaded.diagnostics));
    const result = validateConfigV2(loaded.candidate);
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    expect(result.config.rules).toHaveLength(90);
    expect(result.config.bindingManifest).toHaveLength(90);
    expect(result.config.majorCoverage).toHaveLength(53);
    expect(result.config.gateLowerings).toHaveLength(3);
    expect(isValidatedRuntimeConfig(result.config)).toBe(true);
    expect(isValidatedRuntimeConfig({ ...result.config })).toBe(false);
    expect(Object.isFrozen(result.config.rules[0].ir)).toBe(true);
    const unresolved = result.config.rules.flatMap(r => r.bindings.filter(b => b.type === "qualified_rule_input").map(b => `${r.id}:${b.name}`));
    expect(unresolved).toEqual([]);
  });
});

const frozen = frozenCandidate();
const accepted = validateConfigV2(frozen);
if (!accepted.ok) throw new Error(JSON.stringify(accepted.diagnostics));
const design = readFileSync("SCORING_CONFIG_V2_DESIGN.md", "utf8");
const ruleSection = design.slice(design.indexOf("### 21.1."), design.indexOf("### 21.2."));
const specRuleIds = [...new Set([...ruleSection.matchAll(/`([A-Z0-9_]+_v2\.0)`/g)].map(m => m[1]))];
const v1 = ["criteria", "V1", "rules", "V1_FREQUENCY_v2.0", "definition"];
const v3 = ["criteria", "V3", "rules", "V3_MANUAL_WORK_v2.0", "definition"];

describe("B2 independent catalog and compiler coverage", () => {
  it("matches all 90 independent design IDs and covers each major path in emitted IR", () => {
    expect(specRuleIds).toHaveLength(90);
    expect(accepted.config.bindingManifest.map(m=>m.ruleId).sort()).toEqual([...specRuleIds].sort());
    expect(accepted.config.majorCoverage.every(m => m.paths.length > 0 && m.paths.length === m.compiledPaths.length)).toBe(true);
    for (const rule of accepted.config.rules) {
      expect(rule.executableClausePaths.length).toBeGreaterThan(0);
      for (const binding of rule.bindings) {
        expect(binding.descriptorRefs.length).toBeGreaterThan(0);
        expect(binding.specRefs.length).toBeGreaterThan(0);
        expect(binding.missing).toBe("DEPENDENT_UNKNOWN");
      }
    }
    expect(accepted.config.validationReport.compiledClauseCount).toBe(3281);
  });
  it.each(specRuleIds)("B2:%s rejects a missing required executable rule", id => {
    const entry = accepted.config.rules.find(r => r.id === id)!;
    const result = validateConfigV2(mutate(doc => doc.deleteIn(entry.sourcePath.slice(1).split("/"))));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.diagnostics.some(d => d.code === "RULE_INDEX" || d.code === "RULE_COUNT")).toBe(true);
    expect(result).not.toHaveProperty("config");
  });
  it("produces deterministic IR/manifests and rejects forged handles", () => {
    const again = validateConfigV2(frozen);
    expect(again).toEqual(accepted);
    expect(isValidatedRuntimeConfig({ ...accepted.config })).toBe(false);
    expect(validateConfigV2({ ...frozen })).toMatchObject({ ok: false, diagnostics: [{ code: "CANDIDATE_IDENTITY" }] });
  });
  it("accepts equivalent dictionary order and distinct explicitly trusted test identity", () => {
    const candidate = mutate(doc => { const map = doc.getIn(["criteria", "F2", "rules"], true); if (!isMap(map)) throw new Error("map"); map.items.reverse(); });
    const result = validateConfigV2(candidate);
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    expect(result.config.rules).toEqual(accepted.config.rules);
    expect(result.config.bindingManifest).toEqual(accepted.config.bindingManifest);
    expect(result.config.capture.canonicalSha256).not.toBe(frozen.canonicalSha256);
  });
  it("accepts mathematically equivalent exact numeric spelling without binary64", () => {
    const candidate = mutate(doc => { const number = doc.getIn([...v1, "ranges", 0, "lower"], true); if (!number || typeof number !== "object" || !("source" in number)) throw new Error("scalar"); number.source = "1.0"; });
    expect(validateConfigV2(candidate).ok).toBe(true);
  });
  it("schedules producers before consumers and distinguishes local predicate edges", () => {
    const graph = accepted.config.dependencyGraph;
    expect(new Set(graph.order).size).toBe(graph.nodes.length);
    for (const edge of graph.edges) expect(graph.order.indexOf(edge.to)).toBeLessThan(graph.order.indexOf(edge.from));
    expect(graph.nodes.some(n=>n.includes("/local_predicates/"))).toBe(true);
    const root = accepted.config.rules.find(r => r.id === "F2_INTEGRATION_COMPLEXITY_v2.0")!;
    const binding = root.bindings.find(b => b.name === "component_scores.0")!;
    expect(binding.type).toBe("score_or_null");
    expect(binding.producerRefs).toEqual(["#/criteria/F2/rules/F2_INTERFACE_v2.0"]);
    const critical = accepted.config.rules.find(r => r.id === "F2_CRITICAL_NO_MECHANISM_v2.0")!;
    expect(critical.bindings.find(b => b.name === "review.no_viable_full_path.value")?.type).toBe("boolean");
    expect(accepted.config.globalBindings.some(b => b.name === "context.stage_under_evaluation" && b.type === "enum")).toBe(true);
    expect(graph.nodes.some(n => n.startsWith("external:#"))).toBe(true);
    expect(graph.edges.some(e => e.from === "/aggregation/common_formula/fields/coverage" && e.to === "/aggregation/common_formula/fields/known_count")).toBe(true);
    expect(graph.edges.some(e => e.from === "/criteria/V2/inputs/active_person_hours_confirmed" && e.to.endsWith("/active_person_hours_confirmed/required_when"))).toBe(true);
  });
});

describe("B2 closed schemas, refs, DSL, semantic controls and cycles", () => {
  const cases: { name: string; path: (string|number|bigint)[]; value: unknown; code?: string }[] = [
    { name: "unknown top-level field", path: ["extra"], value: true, code: "UNKNOWN_FIELD" },
    { name: "metadata version type", path: ["metadata", "methodology_version"], value: 2, code: "FIELD_TYPE" },
    { name: "schema version identity", path: ["metadata", "schema_version"], value: "999", code: "CLOSED_LITERAL" },
    { name: "axis denominator", path: ["axes", "VALUE", "maximum"], value: 50, code: "NUMERIC_BOUND_OR_LITERAL" },
    { name: "extra criterion", path: ["criteria", "V6"], value: {}, code: "UNKNOWN_FIELD" },
    { name: "criterion axis", path: ["criteria", "F1", "axis"], value: "VALUE", code: "CLOSED_LITERAL" },
    { name: "unknown operator", path: [...v1, "operator"], value: "eval", code: "DSL_OPERATOR" },
    { name: "unknown selector", path: [...v1, "input", "select"], value: "guessed", code: "CLOSED_LITERAL" },
    { name: "wrong numeric type", path: [...v1, "ranges", 0, "score"], value: "1", code: "NUMERIC_TYPE" },
    { name: "boolean numeric type", path: [...v1, "ranges", 0, "score"], value: true, code: "NUMERIC_TYPE" },
    { name: "wire codec cannot bypass numeric schema", path: [...v1, "ranges", 0, "score"], value: { kind: "decimal", token: "1" }, code: "NUMERIC_TYPE" },
    { name: "fractional score", path: [...v1, "ranges", 0, "score"], value: 1.5, code: "RANGE_SCORE" },
    { name: "out of range score", path: [...v1, "ranges", 0, "score"], value: 6, code: "RANGE_SCORE" },
    { name: "integer domain gap", path: [...v1, "ranges", 1, "lower"], value: 13, code: "DOMAIN_GAP" },
    { name: "integer domain overlap", path: [...v1, "ranges", 1, "lower"], value: 11, code: "DOMAIN_OVERLAP" },
    { name: "special zero branch cannot be removed", path: [...v1, "special_branches"], value: [], code: "DOMAIN_START" },
    { name: "continuous inclusive overlap", path: [...v3, "ranges", 1, "lower_inclusive"], value: true, code: "DOMAIN_OVERLAP" },
    { name: "continuous inclusive gap", path: [...v3, "ranges", 0, "upper_inclusive"], value: false, code: "DOMAIN_GAP" },
    { name: "domain endpoint uncovered", path: [...v3, "ranges", 4, "upper"], value: 99, code: "DOMAIN_END" },
    { name: "changed units", path: [...v3, "domain", "unit"], value: "fraction", code: "CLOSED_LITERAL" },
    { name: "unresolved root ref", path: ["criteria", "V1", "root_rule_ref"], value: "#/missing", code: "UNRESOLVED_REFERENCE" },
    { name: "wrong reference target type", path: ["criteria", "V1", "root_rule_ref"], value: "#/axes/VALUE", code: "REFERENCE_TYPE" },
    { name: "URL ref never fetched", path: ["criteria", "V1", "root_rule_ref"], value: "https://example.invalid/rule", code: "REMOTE_REFERENCE" },
    { name: "empty default becomes five", path: ["aggregation", "rules", "COMMON_STRICT_MIN_v2.0", "definition", "on_empty"], value: 5 },
    { name: "unknown converted to numeric", path: ["criteria", "F1", "rules", "F1_COMPONENT_MIN_v2.0", "definition", "on_unknown_or_conflict"], value: 1, code: "NULL_OUTCOME" },
    { name: "F1 aggregate enum mapping changed", path: ["derivations", "rules", "DERIVE_F1_READINESS_v2.0", "definition", "output_level_from_score", 5n], value: "UNUSABLE", code: "CLOSED_LITERAL" },
    { name: "F3 aggregate enum mapping changed", path: ["derivations", "rules", "DERIVE_F3_VALIDATION_REQUIREMENT_v2.0", "definition", "output_level_from_min_score", 5n], value: "R_AND_D", code: "CLOSED_LITERAL" },
    { name: "external evidence schema disabled", path: ["methodology", "type_catalog", "Fact", "required", "version"], value: {}, code: "REQUIRED_FIELD" },
    { name: "validation self-attestation disabled", path: ["validation_rules", "load_checks", "YAML_SCHEMA", "requirements", "unknown_fields"], value: "ALLOW", code: "CLOSED_LITERAL" },
    { name: "malformed required input refs", path: ["criteria", "V1", "rules", "V1_FREQUENCY_v2.0", "input_refs"], value: false, code: "FIELD_TYPE" },
    { name: "malformed definition", path: ["criteria", "V1", "rules", "V1_FREQUENCY_v2.0", "definition"], value: 1, code: "FIELD_TYPE" },
    { name: "conflicting expression forms", path: ["criteria", "F3", "rules", "F3_TECHNICAL_SOLUTION_MATURITY_v2.0", "definition", "rows", 0, "when", "literal"], value: true, code: "DSL_CONFLICTING_FORMS" },
    { name: "wrong arity", path: ["criteria", "F3", "rules", "F3_TECHNICAL_SOLUTION_MATURITY_v2.0", "definition", "rows", 0, "when", "args"], value: [], code: "DSL_ARITY" },
    { name: "self rule call cycle", path: ["criteria", "F3", "rules", "F3_TECHNICAL_SOLUTION_MATURITY_v2.0", "definition", "rows", 3, "then", "rule_ref"], value: "#/criteria/F3/rules/F3_TECHNICAL_SOLUTION_MATURITY_v2.0", code: "EVALUATION_CYCLE" },
    { name: "local predicate call cycle", path: ["criteria", "F2", "rules", "F2_INTEGRATION_COMPLEXITY_v2.0", "definition", "local_predicates", "interaction_included", "expression"], value: { predicate_ref: "#/criteria/F2/rules/F2_INTEGRATION_COMPLEXITY_v2.0/definition/local_predicates/interaction_included" }, code: "EVALUATION_CYCLE" },
    { name: "predicate reference wrong target", path: ["criteria", "F2", "rules", "F2_INTEGRATION_COMPLEXITY_v2.0", "definition", "interaction_branches", 0, "when", "predicate_ref"], value: "#/axes/VALUE", code: "REFERENCE_TYPE" },
  ];
  it.each(cases)("rejects $name with a separately pinned test identity", ({ path, value, code }) => {
    const candidate = mutate(doc => doc.setIn(path, value));
    const result = validateConfigV2(candidate);
    expect(result.ok).toBe(false);
    expect(result).not.toHaveProperty("config");
    if (!result.ok && code) expect(result.diagnostics.map(d=>d.code)).toContain(code);
  });
  it("does not mistake metadata dependency refs for recursive evaluation calls", () => {
    const result = validateConfigV2(mutate(doc=>doc.setIn(["criteria", "V1", "rules", "V1_FREQUENCY_v2.0", "dependency_refs"], ["#/criteria/V1/rules/V1_FREQUENCY_v2.0"])));
    expect(result.ok).toBe(false); // Changed supported literal is still rejected.
    if (!result.ok) expect(result.diagnostics.some(d=>d.code==="EVALUATION_CYCLE")).toBe(false);
  });
  it("collects and deterministically sorts independent diagnostics", () => {
    const candidate = mutate(doc=> {doc.setIn(["unknown"], true);doc.setIn([...v1,"input","select"],"invented");doc.setIn(["metadata","schema_version"],"bad");});
    const a=validateConfigV2(candidate),b=validateConfigV2(candidate);
    expect(a).toEqual(b);
    if (a.ok) throw new Error("must reject");
    expect(new Set(a.diagnostics.map(d=>d.phase))).toEqual(new Set(["structure","identities","dsl"]));
  });
  it("preserves typed wrappers, value projections and exact source provenance", () => {
    const v4 = accepted.config.rules.find(r=>r.id==="V4_REPEATABILITY_v2.0")!;
    expect(v4.bindings.find(b=>b.name==="facts.standard_scenario_share_percent")?.type).toBe("typed_fact_record");
    expect(v4.bindings.find(b=>b.name==="facts.standard_scenario_share_percent.value")?.type).toBe("exact_number");
    expect(record(at(frozen.value,"/methodology/type_catalog/Fact"))).toBe(true);
  });
});
