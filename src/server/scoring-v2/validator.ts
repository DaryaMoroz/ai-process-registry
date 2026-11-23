import sourceContract from "./package-contract.json";
import { diagnostic, sortedDiagnostics, type Diagnostic, type Phase } from "./diagnostics";
import { isLoadedCandidate, sha256, type ConfigValue, type LoadedConfigCandidate, type PackageIdentity } from "./loader";
import { compareDecimal, decimal, decimalRational, isExactDecimal, isInteger, type ExactDecimal } from "./numeric";
import { at, escapePointer, immutable, record, walk } from "./model";
import { FROZEN_PACKAGE } from "./profile";
import { GATE_LOWERING_ID, lowerRequirementGatesV2, type GateLowering, type GateOutcome } from "./gate-outcomes";
import { checkScoreOutputLiteralsV2 } from "./output-types";

type Schema = { type: "object"; fields: Record<string, Schema> } | { type: "array"; items: Schema[] }
  | { type: "number"; token: string } | { type: "string"; literal: string } | { type: "boolean"; literal: boolean } | { type: "null" };
type RuleIdentity = { id: string; path: string; specRefs: string[] };
type Major = { source: string; design: string; designLine: number; paths: string[] };
const contract = immutable(sourceContract as unknown as { profile: string; sourceDigest: string; schema: Schema; rules: RuleIdentity[]; major: Major[] });
export const B2_PROFILE = immutable({ version: "config-compiler-v1", schema: "1.0.0", gateLowering: GATE_LOWERING_ID,
  contractSha256: sha256(JSON.stringify(sourceContract)), support: "closed-first-frozen-package" });
const operators = new Set(["and", "or", "not", "eq", "ne", "le", "gt", "ge", "in", "all", "any", "count", "sum", "multiply", "divide", "min", "max", "strict_min", "subtract", "add", "all_eligible", "filter", "is_null", "is_numeric", "ordered_decision_table", "enum_lookup", "numeric_ranges", "record", "cardinality"]);
const fixedArity: Record<string, number> = { not: 1, eq: 2, ne: 2, le: 2, gt: 2, ge: 2, in: 2, count: 1, sum: 1, multiply: 2, divide: 2, subtract: 2, add: 2, all_eligible: 1, is_null: 1, is_numeric: 1, filter: 2 };
const setFields = new Set(["spec_refs", "input_refs", "precondition_refs", "dependency_refs", "rule_refs"]);

export type InputBinding = Readonly<{ sourcePath: string; name: string; kind: "typed_input" | "producer" | "qualified_proposition" | "scoped_record";
  type: string; view?: "value" | "record" | "property"; projection?: readonly string[]; descriptorRefs: readonly string[]; producerRefs: readonly string[]; specRefs: readonly string[];
  qualification: "C1_ELIGIBILITY_AND_CONTEXT_REQUIRED" | "DETERMINISTIC_PRODUCER"; missing: "DEPENDENT_UNKNOWN" }>;
export type IRNode = Readonly<
  { kind: "literal"; sourcePath: string; type: string; value: string | boolean | null | ExactDecimal }
  | { kind: "constant"; sourcePath: string; type: string; value: IRNode }
  | { kind: "sequence"; sourcePath: string; type: "collection"; items: readonly IRNode[] }
  | { kind: "record" | "operation"; sourcePath: string; type: string; opcode?: string; fields: readonly Readonly<{ name: string; value: IRNode }>[] }
  | { kind: "selector"; sourcePath: string; type: string; binding: InputBinding }
  | { kind: "call"; sourcePath: string; type: string; target: string; form: "rule" | "predicate"; fields: readonly Readonly<{ name: string; value: IRNode }>[] }
  | { kind: "gate_outcome"; sourcePath: string; type: "requirement_gate_outcome"; outcome: "CONTINUE_REQUIRED" | "INSUFFICIENT"; loweredSourcePaths: readonly string[] }
  | { kind: "gate_absence_call"; sourcePath: string; type: "requirement_gate_outcome"; target: string; onValidatedFive: "ABSENCE_SCORE_5"; onNull: "INSUFFICIENT"; onOther: "FAIL_CLOSED"; loweredSourcePaths: readonly string[] }
  | { kind: "gate_test"; sourcePath: string; type: "boolean"; producer: string; matches: GateOutcome["kind"]; loweredSourcePaths: readonly string[] }
>;
export type CompiledRule = Readonly<{ id: string; sourcePath: string; kind: string; sourceOutputType: string; effectiveOutputType: string;
  specRefs: readonly string[]; inputRefs: readonly string[]; preconditionRefs: readonly string[]; metadataDependencyRefs: readonly string[];
  ir: IRNode; bindings: readonly InputBinding[]; executableClausePaths: readonly string[] }>;
export type BindingManifestEntry = Readonly<{ ruleId: string; sourcePath: string; outputType: string; lowering: string;
  bindingPaths: readonly string[]; executableClausePaths: readonly string[]; specRefs: readonly string[]; futureCaseId: string }>;
declare const validatedBrand: unique symbol;
export type ValidatedRuntimeConfig = Readonly<{ [validatedBrand]: true; profile: typeof B2_PROFILE; packageIdentity: PackageIdentity;
  sourceManifest: LoadedConfigCandidate["sources"]; capture: LoadedConfigCandidate; packageIR: IRNode; rules: readonly CompiledRule[];
  gateLowerings: readonly GateLowering[]; globalBindings: readonly InputBinding[]; bindingManifest: readonly BindingManifestEntry[];
  majorCoverage: readonly Readonly<Major & { compiledPaths: readonly string[] }>[];
  dependencyGraph: Readonly<{ nodes: readonly string[]; edges: readonly Readonly<{ from: string; to: string; origin: string }>[]; order: readonly string[] }>;
  validationReport: Readonly<{ phases: readonly Phase[]; ruleCount: 90; majorCount: number; compiledClauseCount: number }> }>;
export type ValidationResult = Readonly<{ ok: true; config: ValidatedRuntimeConfig }> | Readonly<{ ok: false; diagnostics: readonly Diagnostic[] }>;
const issued = new WeakSet<object>();
export const isValidatedRuntimeConfig = (value: unknown): value is ValidatedRuntimeConfig => !!value && typeof value === "object" && issued.has(value);

function canonical(value: ConfigValue): string {
  if (isExactDecimal(value)) return `n:${value.token}`;
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (record(value)) return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
}
function schemaValue(schema: Schema): ConfigValue {
  if (schema.type === "number") return decimal(schema.token);
  if (schema.type === "null") return null;
  if (schema.type === "array") return schema.items.map(schemaValue);
  if (schema.type === "object") return Object.fromEntries(Object.entries(schema.fields).map(([k, s]) => [k, schemaValue(s)]));
  return schema.literal;
}
function leafPhase(path: string): Phase {
  if (/^\/metadata\//.test(path)) return "identities";
  if (path.includes("/rule_index/") || /\/(rule_id|kind|output)($|\/)/.test(path)) return "catalog";
  if (/\/(op|operator|select|predicate_ref|rule_ref|bindings|args)($|\/)/.test(path)) return "dsl";
  return "semantics";
}

/** Pure, fail-closed compiler for the explicitly supported first frozen config schema.
 * The closed contract contains required fields, types and normative literals, not a
 * config digest acceptance shortcut. Unknown semantic changes require a new reviewed
 * contract/profile. Mutations under separately pinned test identities reach all phases.
 */
export function validateConfigV2(candidate: LoadedConfigCandidate): ValidationResult {
  if (!isLoadedCandidate(candidate)) return immutable({ ok: false, diagnostics: [diagnostic("capture", "CANDIDATE_IDENTITY", "", "Authentic B1 capture required.")] });
  const errors: Diagnostic[] = [];
  const locations = new Map(candidate.ast.filter(n => n.role === "value").map(n => [n.path, n.location]));
  const invalid = new Set<string>();
  const identities = contract.rules;
  const owner = (path: string) => identities.find(r => path === r.path || path.startsWith(r.path + "/"));
  function add(phase: Phase, code: string, path: string, message: string) {
    const location = locations.get(path), id = owner(path)?.id;
    errors.push(diagnostic(phase, code, path, message, { ...(id ? { rule_id: id } : {}), ...(location ? { line: location.line, column: location.column } : {}) }));
  }
  function check(schema: Schema, value: ConfigValue | undefined, path: string): void {
    if (value === undefined) { add("structure", "REQUIRED_FIELD", path, "Required supported-schema field is absent."); invalid.add(path); return; }
    if (schema.type === "object") {
      if (!record(value)) { add("structure", "FIELD_TYPE", path, "Expected a closed mapping."); invalid.add(path); return; }
      for (const key of Object.keys(value)) if (!Object.hasOwn(schema.fields, key)) add("structure", "UNKNOWN_FIELD", `${path}/${escapePointer(key)}`, "Unknown field in closed schema.");
      for (const [key, child] of Object.entries(schema.fields)) check(child, value[key], `${path}/${escapePointer(key)}`);
    } else if (schema.type === "array") {
      if (!Array.isArray(value)) { add("structure", "FIELD_TYPE", path, "Expected an array."); invalid.add(path); return; }
      if (value.length !== schema.items.length) add("structure", "ARRAY_CARDINALITY", path, "Array cardinality differs from the supported contract.");
      if (setFields.has(path.split("/").at(-1)!)) {
        const expected = new Map(schema.items.map(s => [canonical(schemaValue(s)), s]));
        const seen = new Set<string>();
        for (let i = 0; i < value.length; i++) {
          const key = canonical(value[i]), item = expected.get(key);
          if (seen.has(key)) add("structure", "DUPLICATE_SET_ITEM", `${path}/${i}`, "Set-valued reference list contains a duplicate.");
          seen.add(key);
          if (!item) add(leafPhase(path), "SET_MEMBER", `${path}/${i}`, "Unknown set member.");
          else check(item, value[i], `${path}/${i}`);
        }
        for (const key of expected.keys()) if (!seen.has(key)) add("structure", "MISSING_SET_ITEM", path, "Required set member is missing.");
      } else schema.items.forEach((item, i) => { if (i < value.length) check(item, value[i], `${path}/${i}`); });
    } else if (schema.type === "number") {
      if (!isExactDecimal(value)) { add("structure", "NUMERIC_TYPE", path, "Exact numeric field cannot contain string/bool/wire record."); invalid.add(path); }
      else if (compareDecimal(value, decimal(schema.token)) !== 0) add("semantics", "NUMERIC_BOUND_OR_LITERAL", path, "Numeric value changes the supported frozen domain/bound/outcome.");
    } else if (schema.type === "null") {
      if (value !== null) add("semantics", "NULL_OUTCOME", path, "Explicit null outcome cannot be replaced.");
    } else if (typeof value !== schema.type) { add("structure", "FIELD_TYPE", path, `Expected ${schema.type}; coercion is forbidden.`); invalid.add(path); }
    else if (value !== schema.literal) add(leafPhase(path), "CLOSED_LITERAL", path, "Unrecognized or changed normative literal in supported package schema.");
  }
  check(contract.schema, candidate.value, "");
  for (const s of FROZEN_PACKAGE.sources) {
    const captured = candidate.sources.find(x => x.name === s.name);
    if (!captured || captured.version !== s.version || captured.canonicalSha256 !== s.sha256) add("identities", "SOURCE_IDENTITY", "/metadata/source_baselines", `Missing or incompatible captured source ${s.name}.`);
  }
  const rawRules: { identity: RuleIdentity; value: ReturnType<typeof at> }[] = [];
  const allDefinitions = new Map<string, string[]>();
  walk(candidate.value, (value, path) => {
    if (record(value) && typeof value.rule_id === "string" && Object.hasOwn(value, "definition")) {
      const paths = allDefinitions.get(value.rule_id) ?? []; paths.push(path); allDefinitions.set(value.rule_id, paths);
    }
  });
  if (allDefinitions.size !== 90) add("catalog", "RULE_COUNT", "/methodology/rule_index", "Exactly 90 unique canonical definitions required.");
  for (const [id, paths] of allDefinitions) if (paths.length !== 1 || !identities.some(r => r.id === id && r.path === paths[0])) add("catalog", "RULE_DEFINITION_IDENTITY", paths[0], "Duplicate, unknown or misplaced executable definition.");
  for (const identity of identities) {
    const value = at(candidate.value, identity.path);
    const index = at(candidate.value, `/methodology/rule_index/${escapePointer(identity.id)}`);
    if (!record(value) || value.rule_id !== identity.id || !record(index) || index.canonical_path !== "#" + identity.path) add("catalog", "RULE_INDEX", identity.path, "Rule index, ID and single canonical definition must match.");
    rawRules.push({ identity, value });
  }
  const lowered = lowerRequirementGatesV2(candidate);
  errors.push(...lowered.diagnostics, ...checkScoreOutputLiteralsV2(candidate));
  const blocked = (path: string) => [...invalid].some(p => path === p || path.startsWith(p + "/"));
  walk(candidate.value, (value, path) => {
    if (blocked(path)) return;
    if (typeof value === "string" && value.startsWith("#/")) {
      const target = at(candidate.value, value);
      if (target === undefined) add("references", "UNRESOLVED_REFERENCE", path, "Internal JSON pointer must resolve exactly once.");
      else {
        const parts = path.split("/");
        const key = /^[0-9]+$/.test(parts.at(-1)!) ? parts.at(-2)! : parts.at(-1)!;
        if ((["rule_refs", "producer_rule_refs", "precondition_refs"].includes(key) || key === "rule_ref" || key.endsWith("_rule_ref")) && (!record(target) || typeof target.rule_id !== "string" || !record(target.definition))) add("references", "REFERENCE_TYPE", path, "Rule reference must target a canonical executable rule.");
        if (key === "predicate_ref" && (!record(target) || typeof target.type !== "string" || !Object.hasOwn(target, "expression"))) add("references", "REFERENCE_TYPE", path, "Predicate reference must target a typed expression.");
        if ((key === "type_ref" || key === "input_type_ref") && !record(target)) add("references", "REFERENCE_TYPE", path, "Type reference must target a descriptor mapping.");
      }
    }
    if (typeof value === "string" && /^https?:\/\//i.test(value) && /_refs?(?:\/[0-9]+)?$/.test(path)) add("references", "REMOTE_REFERENCE", path, "External URL references are never loaded.");
    if (!record(value)) return;
    const opcode = value.op ?? value.operator;
    if (typeof opcode === "string") {
      if (!operators.has(opcode)) add("dsl", "DSL_OPERATOR", path, "Unsupported DSL operator.");
      if (typeof value.op === "string" && Array.isArray(value.args) && Object.hasOwn(fixedArity, opcode) && value.args.length !== fixedArity[opcode]) add("dsl", "DSL_ARITY", path, "Invalid expression arity.");
      const forms = ["op", "select", "literal", "rule_ref", "predicate_ref"].filter(k => Object.hasOwn(value, k));
      if (forms.length > 1) add("dsl", "DSL_CONFLICTING_FORMS", path, "Conflicting executable expression forms.");
    }
    if (Array.isArray(value.ranges) && record(value.domain)) checkRanges(value, path);
  });
  function checkRanges(value: import("./loader").ConfigObject, path: string) {
    const ranges = value.ranges as readonly ConfigValue[], domain = value.domain;
    if (!record(domain)) return;
    const integral = domain.type === "integer";
    let previousUpper: ExactDecimal | null | undefined, previousInclusive = false;
    for (let i = 0; i < ranges.length; i++) {
      const range = ranges[i]; if (!record(range)) continue;
      if (!isExactDecimal(range.score) || !isInteger(range.score) || compareDecimal(range.score, decimal("1")) < 0 || compareDecimal(range.score, decimal("5")) > 0) add("semantics", "RANGE_SCORE", `${path}/ranges/${i}/score`, "Range score must be integer 1..5.");
      const lower = range.lower, upper = range.upper;
      if (!isExactDecimal(lower) || upper !== null && !isExactDecimal(upper)) continue;
      if (upper && compareDecimal(lower, upper) > 0) add("semantics", "RANGE_ORDER", `${path}/ranges/${i}`, "Inverted numeric range.");
      if (i && previousUpper === null) add("semantics", "RANGE_OVERLAP", `${path}/ranges/${i}`, "Range follows an unbounded upper range.");
      else if (i && previousUpper) {
        const order = compareDecimal(lower, previousUpper);
        if (order < 0 || order === 0 && previousInclusive && range.lower_inclusive === true) add("semantics", "RANGE_OVERLAP", `${path}/ranges/${i}`, "Overlapping ranges.");
        if (!integral && (order > 0 || order === 0 && !previousInclusive && range.lower_inclusive !== true)) add("semantics", "RANGE_GAP", `${path}/ranges/${i}`, "Uncovered continuous-domain boundary.");
      }
      previousUpper = upper; previousInclusive = range.upper_inclusive === true;
    }
    type Segment = { lo: ExactDecimal; hi: ExactDecimal | null; left: boolean; right: boolean };
    const segments: Segment[] = [];
    for (const range of ranges) if (record(range) && isExactDecimal(range.lower) && (range.upper === null || isExactDecimal(range.upper))) segments.push({ lo: range.lower, hi: range.upper, left: range.lower_inclusive === true, right: range.upper_inclusive === true });
    if (Array.isArray(value.special_branches)) for (const special of value.special_branches) if (record(special) && isExactDecimal(special.equals)) segments.push({ lo: special.equals, hi: special.equals, left: true, right: true });
    segments.sort((a, b) => compareDecimal(a.lo, b.lo) || Number(b.left) - Number(a.left));
    if (!segments.length || !isExactDecimal(domain.minimum)) return;
    if (compareDecimal(segments[0].lo, domain.minimum) !== 0 || !segments[0].left) add("semantics", "DOMAIN_START", path, "Declared domain minimum is not covered exactly, including special branches.");
    for (let i = 1; i < segments.length; i++) {
      const previous = segments[i - 1], current = segments[i];
      if (!previous.hi) { add("semantics", "DOMAIN_OVERLAP", path, "Unbounded segment precedes another segment."); continue; }
      if (integral && isInteger(previous.hi) && isInteger(current.lo)) {
        const last = decimalRational(previous.hi).numerator - (previous.right ? 0n : 1n);
        const first = decimalRational(current.lo).numerator + (current.left ? 0n : 1n);
        if (first !== last + 1n) add("semantics", first <= last ? "DOMAIN_OVERLAP" : "DOMAIN_GAP", path, "Integer domain coverage, including exceptional values, is not contiguous and disjoint.");
      } else {
        const order = compareDecimal(current.lo, previous.hi);
        if (order !== 0 || previous.right === current.left) add("semantics", order < 0 || order === 0 && previous.right ? "DOMAIN_OVERLAP" : "DOMAIN_GAP", path, "Continuous domain coverage is not contiguous and disjoint.");
      }
    }
    const last = segments.at(-1)!;
    if (domain.maximum === null ? last.hi !== null : isExactDecimal(domain.maximum) && (!last.hi || compareDecimal(last.hi, domain.maximum) !== 0 || !last.right)) add("semantics", "DOMAIN_END", path, "Declared domain maximum is not covered exactly.");

  }
  // Build the evaluation graph from executable calls, local predicates, preconditions
  // and producer bindings. dependency_refs are archived metadata, not recursive calls.
  const nodes = new Set(identities.map(r => r.path));
  const edges: { from: string; to: string; origin: string }[] = [];
  for (const { identity, value } of rawRules) {
    if (!record(value) || !record(value.definition)) continue;
    const locals = value.definition.local_predicates;
    if (record(locals)) for (const key of Object.keys(locals)) nodes.add(`${identity.path}/definition/local_predicates/${escapePointer(key)}`);
  }
  const inputDescriptors: { path: string; value: import("./loader").ConfigObject }[] = [];
  walk(candidate.value, (value, path) => {
    if (/^\/criteria\/[VF][1-5]\/inputs\/[^/]+$/.test(path) && record(value)) {
      inputDescriptors.push({ path, value }); nodes.add(path); nodes.add(`external:#${path}`);
      if (Object.hasOwn(value, "required_when")) nodes.add(path + "/required_when");
    }
  });
  const formula = at(candidate.value, "/aggregation/common_formula/fields");
  nodes.add("/aggregation/common_formula");
  if (record(formula)) for (const key of Object.keys(formula)) nodes.add(`/aggregation/common_formula/fields/${escapePointer(key)}`);
  const globalBindings: InputBinding[] = [];
  walk(candidate.value, (value, path) => {
    if (!record(value) || typeof value.select !== "string" || owner(path)) return;
    const name = value.select, criterion = /^\/criteria\/([VF][1-5])\/inputs\//.exec(path)?.[1];
    const descriptor = criterion ? `/criteria/${criterion}/inputs/${name.replace(/^facts\./, "").split(".")[0]}` : undefined;
    const aggregate = path.startsWith("/aggregation/common_formula/");
    const fieldPath = aggregate && record(formula) && Object.hasOwn(formula, name) ? `/aggregation/common_formula/fields/${name}` : undefined;
    const schemaRef = descriptor && at(candidate.value, descriptor) !== undefined ? "#" + descriptor : aggregate ? "#/aggregation/common_formula" : path.startsWith("/methodology/type_catalog/") ? "#/methodology/type_catalog/Fact" : path.startsWith("/confirmation_policy/") ? "#/confirmation_policy/policy_requirements" : "#/methodology/type_catalog/RuleEvaluationContext";
    const type = name === "context.stage_under_evaluation" || name === "status" || name.endsWith("requirement_status") || name.endsWith(".domain_review_outcome") ? "enum"
      : aggregate ? name === "criteria_scores" ? "score_collection" : name === "item" ? "score_or_null" : "integer"
      : name.startsWith("facts.") ? "typed_fact_record" : name.endsWith(".items") || name === "policy.role_groups" ? "typed_collection" : name === "item" ? "typed_collection_item" : "qualified_boolean";
    const producerRefs = fieldPath ? ["#" + fieldPath] : [];
    globalBindings.push(immutable({ sourcePath: path + "/select", name, kind: fieldPath ? "producer" : "typed_input", type, descriptorRefs: [schemaRef], producerRefs,
      specRefs: [path.startsWith("/aggregation/") ? "SCORING_ENGINE_SPEC_V2_DRAFT.md:0.4:\u00a715" : path.startsWith("/evidence_stages/") ? "SCORING_ENGINE_SPEC_V2_DRAFT.md:0.4:\u00a719.1" : "SCORING_CONFIG_V2_DESIGN.md:0.1:\u00a721.2"],
      qualification: fieldPath ? "DETERMINISTIC_PRODUCER" : "C1_ELIGIBILITY_AND_CONTEXT_REQUIRED", missing: "DEPENDENT_UNKNOWN" }));
    if (!sourceNodePlaceholder(path)) nodes.add(path); // Standalone conditional/policy expression owner.
  });
  function sourceNodePlaceholder(path: string) { return [...nodes].some(p => path === p || path.startsWith(p + "/")); }
  const sourceNode = (path: string) => [...nodes].filter(p => path === p || path.startsWith(p + "/")).sort((a, b) => b.length - a.length)[0];
  const addEdge = (from: string | undefined, target: string, origin: string) => { const to = target.startsWith("#") ? target.slice(1) : target; if (from && nodes.has(to)) edges.push({ from, to, origin }); };
  for (const { path, value } of inputDescriptors) {
    addEdge(path, `external:#${path}`, path);
    if (Object.hasOwn(value, "required_when")) addEdge(path, path + "/required_when", path + "/required_when");
    if (typeof value.derivation_ref === "string") addEdge(path, value.derivation_ref, path + "/derivation_ref");
  }
  if (record(formula)) for (const key of Object.keys(formula)) addEdge("/aggregation/common_formula", `/aggregation/common_formula/fields/${escapePointer(key)}`, "/aggregation/common_formula/fields");
  for (const { identity, value } of rawRules) if (record(value) && Array.isArray(value.input_refs)) for (const ref of value.input_refs) if (typeof ref === "string") {
    const exact = inputDescriptors.find(d => "#" + d.path === ref);
    const group = inputDescriptors.filter(d => d.path.startsWith(ref.slice(1) + "/"));
    if (exact) addEdge(identity.path, exact.path, identity.path + "/input_refs");
    else if (group.length) group.forEach(d => addEdge(identity.path, d.path, identity.path + "/input_refs"));
    else { const external = `external:${ref}`; nodes.add(external); addEdge(identity.path, external, identity.path + "/input_refs"); }
  }
  for (const binding of globalBindings) {
    const from = sourceNode(binding.sourcePath);
    if (binding.producerRefs.length) binding.producerRefs.forEach(ref => addEdge(from, ref, binding.sourcePath));
    else { const external = `external:${binding.descriptorRefs[0]}:${binding.name}`; nodes.add(external); addEdge(from, external, binding.sourcePath); }
  }
  walk(candidate.value, (value, path) => {
    if (typeof value !== "string" || !value.startsWith("#/")) return;
    if (/\/(?:rule_ref|predicate_ref|[a-z_]+_rule_ref|[a-z_]*formula_ref)$/.test(path) || /\/(?:precondition_refs|producer_rule_refs)\/[0-9]+$/.test(path)) addEdge(sourceNode(path), value, path);
  });
  const bindingsByRule = new Map<string, InputBinding[]>();
  for (const { identity, value } of rawRules) {
    if (!record(value) || !record(value.definition) || !Array.isArray(value.input_refs)) continue;
    const bindings: InputBinding[] = [];
    walk(value.definition, (item, localPath) => {
      if (record(item) && typeof item.select === "string") {
        const path = identity.path + "/definition" + localPath;
        const binding = bind(item.select, path, identity, value, item);
        bindings.push(binding);
        for (const ref of binding.producerRefs) addEdge(sourceNode(path), ref, path + "/select");
      }
      if (Array.isArray(item) && /\/(required_predicates|required)$/.test(localPath) && item.every(x => typeof x === "string")) {
        item.forEach((name, i) => bindings.push(immutable({ sourcePath: identity.path + "/definition" + localPath + "/" + i, name: name as string, kind: "qualified_proposition", type: "truth", descriptorRefs: [...value.input_refs as readonly string[]], producerRefs: [], specRefs: identity.specRefs, qualification: "C1_ELIGIBILITY_AND_CONTEXT_REQUIRED", missing: "DEPENDENT_UNKNOWN" })));
      }
    });
    bindingsByRule.set(identity.id, bindings);
  }
  function bind(name: string, path: string, identity: RuleIdentity, rule: import("./loader").ConfigObject, expression: import("./loader").ConfigObject): InputBinding {
    const refs = Array.isArray(rule.input_refs) ? rule.input_refs.filter((r): r is string => typeof r === "string") : [];
    const criteria = /^\/criteria\/([VF][1-5])\//.exec(identity.path)?.[1];
    const directName = name.replace(/^facts\./, "").split(".")[0];
    let view: InputBinding["view"] = "value";
    const projection = name.split(".").slice(1);
    const descriptorRefs: string[] = [], producerRefs: string[] = [];
    let type = "qualified_rule_input", kind: InputBinding["kind"] = "qualified_proposition";
    const candidates = refs.flatMap(ref => {
      const target = at(candidate.value, ref);
      return record(target) && typeof target.fact_id === "string" ? [ref]
        : record(target) ? Object.keys(target).filter(k => record(target[k]) && typeof target[k].fact_id === "string").map(k => `${ref}/${escapePointer(k)}`) : [];
    });
    if (criteria) candidates.push(`#/criteria/${criteria}/inputs/${escapePointer(directName)}`);
    for (const ref of candidates) {
      const d = at(candidate.value, ref);
      if (record(d) && d.fact_id === directName) {
        descriptorRefs.push(ref); kind = "typed_input";
        const domain = d.domain;
        type = record(domain) && Array.isArray(domain.enum) ? "enum" : record(domain) && domain.type === "boolean" ? "boolean" : record(domain) && domain.type === "collection" ? "typed_collection" : typeof d.type_ref === "string" && d.type_ref.endsWith("/number") ? "exact_number" : "qualified_record";
        if (name.startsWith("facts.") && !name.endsWith(".value")) { type = "typed_fact_record"; view = "record"; }
        if (typeof d.derivation_ref === "string") producerRefs.push(d.derivation_ref);
      }
    }
    const scoreSources: Record<string, string> = {
      coverage_score: "F1_COVERAGE", access_score: "F1_GROUP_ACCESS_MIN", readiness_score: "DERIVE_F1_READINESS",
      interface_score: "F2_INTERFACE", format_score: "F2_FORMAT", adapter_score: "F2_ADAPTER", reliability_score: "F2_RELIABILITY",
      topology_score: "F2_TOPOLOGY", path_component_score: "F2_PATH_MIN", maturity_score: "F3_PATTERN_MATURITY",
      target_validation_score: "F3_TARGET_VALIDATION", validation_requirement_score: "F3_VALIDATION_REQUIREMENT",
      indicator_type_score: "F5_INDICATOR_TYPE", scope_fit_score: "F5_SCOPE_FIT", indicator_score: "F5_INDICATOR_MIN",
      baseline_score: "F5_BASELINE", method_score: "F5_SOURCE_LIMIT", base_method_score: "F5_METHOD", comparability_score: "F5_COMPARABILITY", attribution_score: "F5_ATTRIBUTION",
      V1: "V1_FREQUENCY", V2: "V2_LABOR", critical_predicate: "F1_CRITICAL_DATA_OVERRIDE",
    };
    const producerId = name === "gate_result" && criteria ? `${criteria}_REQUIREMENT_GATE_v2.0` : scoreSources[name] ? `${scoreSources[name]}_v2.0` : undefined;
    if (producerId) { const producer = identities.find(r => r.id === producerId); if (producer) { producerRefs.push("#" + producer.path); kind = "producer"; type = name === "gate_result" ? "requirement_gate_outcome" : name === "critical_predicate" ? "truth" : "score_or_null"; } }
    const definition = rule.definition;
    if (record(definition) && record(definition.local_input_types)) {
      const rootName = name.split(".")[0], local = definition.local_input_types[rootName];
      if (record(local)) {
        descriptorRefs.push("#" + identity.path + "/definition/local_input_types/" + escapePointer(rootName));
        kind = "scoped_record"; type = typeof local.type === "string" ? local.type : typeof local.type_ref === "string" ? local.type_ref : "qualified_record";
        if (typeof local.producer_rule_ref === "string") producerRefs.push(local.producer_rule_ref);
        if (Array.isArray(local.producer_rule_refs)) {
          const positional = /^[^.]+\.([0-3])$/.exec(name);
          const producers = local.producer_rule_refs.filter((x): x is string => typeof x === "string");
          producerRefs.push(...(positional ? [producers[Number(positional[1])]] : producers));
          if (positional) type = "score_or_null";
        }
        if (name.includes(".")) {
          view = "property";
          const leaf = name.split(".").at(-1)!;
          if (leaf === "value") type = "boolean";
          else if (leaf === "status" || leaf === "fact_status" || leaf === "completeness" || leaf === "criticality" || leaf === "service" || leaf === "primary_scoring_owner" || leaf === "degradation_owner" || leaf === "technical_mechanism_status") type = "enum";
          else if (leaf === "viability") type = "truth";
          else if (name.startsWith("review.no_viable_")) { type = "qualified_boolean_record"; view = "record"; }
          if (record(local.fields)) {
            const fieldName = name.split(".")[1], field = local.fields[fieldName];
            if (record(field)) {
              descriptorRefs.push("#" + identity.path + "/definition/local_input_types/" + escapePointer(rootName) + "/fields/" + escapePointer(fieldName));
              if (typeof field.input_descriptor_ref === "string") {
                descriptorRefs.push(field.input_descriptor_ref);
                const descriptor = at(candidate.value, field.input_descriptor_ref);
                if (record(descriptor)) {
                  if (name.endsWith(".value")) type = record(descriptor.domain) && Array.isArray(descriptor.domain.enum) ? "enum" : "exact_number";
                  else if (leaf === "rule_id") type = "rule_id";
                  else if (leaf === "input_fact_versions") type = "versioned_reference_collection";
                  else { type = "typed_fact_record"; view = "record"; }
                  if (typeof descriptor.derivation_ref === "string") producerRefs.push(descriptor.derivation_ref);
                }
              } else if (field.value_type === "boolean") { type = name.endsWith(".value") ? "boolean" : "qualified_boolean_record"; }
            }
          }
        } else if (type === "record" || type.startsWith("#/")) view = "record";
      }
    }
    if (!descriptorRefs.length) descriptorRefs.push(...refs);
    // Remaining named summaries are qualified propositions tied to this closed rule's
    // input schema and S refs, never free booleans or an English-name implementation.
    if (kind === "qualified_proposition") {
      const parent = at(candidate.value, path.slice(0, path.lastIndexOf("/args/")));
      if (record(parent) && Array.isArray(parent.args)) {
        const other = parent.args.find(x => record(x) && Object.hasOwn(x, "literal"));
        if (record(other)) type = typeof other.literal === "boolean" ? "qualified_boolean" : isExactDecimal(other.literal) ? "exact_number" : Array.isArray(other.literal) ? "qualified_enum" : typeof other.literal === "string" ? "qualified_enum_or_truth" : "qualified_rule_input";
      }
      if (name === "item") { kind = "scoped_record"; type = identity.id === "DERIVE_PROBLEM_PROXY_v2.0" ? "confirmed_percent_fact" : "score_or_null"; view = identity.id === "DERIVE_PROBLEM_PROXY_v2.0" ? "record" : "value"; }
      const definition = rule.definition;
      if (record(definition) && record(definition.input) && definition.input.select === name) {
        if (definition.operator === "enum_lookup") type = "enum";
        if (definition.operator === "numeric_ranges") type = "exact_number";
      }
      const collections: Record<string, string> = { included_interaction_scores: "score_collection", included_component_scores: "score_collection", all_applicable_constraint_scores: "score_collection", selected_resulting_group_access_scores: "score_collection", group_percentages: "percent_collection", mandatory_component_unknowns: "boolean_collection", predicate_values: "truth_collection", human_basis_predicates: "truth_collection", source_basis_predicates: "truth_collection" };
      if (collections[name]) type = collections[name];
      if (name === "total_required_units" || name === "covered_required_units") type = "exact_number";
      if (["selected_path_effect", "common_effect", "relation", "criterion_id", "cause.primary_scoring_owner"].includes(name)) type = "enum";
      if (type === "qualified_rule_input") {
        // all remaining selectors have a closed typed declaration in their source
        // input refs or are operands of typed logical/qualification operators.
        const parentPath = path.includes("/args/") ? path.slice(0, path.lastIndexOf("/args/")) : "";
        const parent = parentPath ? at(candidate.value, parentPath) : undefined;
        if (record(parent) && ["and", "or", "not", "all", "any"].includes(String(parent.op))) type = "qualified_boolean";
      }
    }
    void expression;
    return immutable({ sourcePath: path + "/select", name, kind, type, view, projection, descriptorRefs: [...new Set(descriptorRefs)].sort(), producerRefs: [...new Set(producerRefs)].sort(), specRefs: identity.specRefs,
      qualification: kind === "producer" ? "DETERMINISTIC_PRODUCER" : "C1_ELIGIBILITY_AND_CONTEXT_REQUIRED", missing: "DEPENDENT_UNKNOWN" });
  }
  const edgeMap = new Map(edges.map(edge => [edge.from + "\0" + edge.to + "\0" + edge.origin, edge]));
  const compareText = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
  const uniqueEdges = [...edgeMap.values()].sort((a, b) => compareText(a.from, b.from) || compareText(a.to, b.to) || compareText(a.origin, b.origin));
  const order: string[] = [], pending = new Map([...nodes].map(n => [n, new Set(uniqueEdges.filter(e => e.from === n).map(e => e.to))]));
  while (pending.size) {
    const ready = [...pending].filter(([, deps]) => !deps.size).map(([n]) => n).sort();
    if (!ready.length) { for (const n of [...pending.keys()].sort()) add("dependencies", "EVALUATION_CYCLE", n, "Executable evaluation dependency cycle."); break; }
    for (const n of ready) { order.push(n); pending.delete(n); for (const deps of pending.values()) deps.delete(n); }
  }
  const majorCoverage = contract.major.map(major => {
    const compiledPaths = major.paths.filter(path => at(candidate.value, path) !== undefined);
    if (compiledPaths.length !== major.paths.length) add("coverage", "MAJOR_RULE_COVERAGE", major.paths[0], "Major normative path is missing.");
    return { ...major, compiledPaths };
  });
  if (errors.length) {
    const deduped = new Map(errors.map(e => [[e.phase, e.path, e.code, e.rule_id ?? ""].join("\0"), e]));
    return immutable({ ok: false, diagnostics: sortedDiagnostics([...deduped.values()]) });
  }
  const gateTests = new Map(lowered.gates.flatMap(g => g.consumerTests.map(t => [t.sourcePath, { gate: g, test: t }] as const)));
  function compile(value: ConfigValue, path: string, rule?: RuleIdentity): IRNode {
    rule ??= owner(path);
    const gate = rule ? lowered.gates.find(g => g.ruleId === rule.id) : undefined;
    if (gate) {
      const base = gate.sourcePath + "/definition";
      const loweredSourcePaths: string[] = []; walk(value, (_, p) => loweredSourcePaths.push(path + p));
      if (path === base + "/rows/0/then") return immutable({ kind: "gate_absence_call", sourcePath: path, type: "requirement_gate_outcome", target: gate.branches[0].requireRuleRef,
        onValidatedFive: "ABSENCE_SCORE_5", onNull: "INSUFFICIENT", onOther: "FAIL_CLOSED", loweredSourcePaths });
      if (path === base + "/rows/1/then" || path === base + "/otherwise") return immutable({ kind: "gate_outcome", sourcePath: path, type: "requirement_gate_outcome",
        outcome: path.endsWith("/otherwise") ? "INSUFFICIENT" : "CONTINUE_REQUIRED", loweredSourcePaths });
    }
    const namedBinding = rule ? bindingsByRule.get(rule.id)?.find(b => b.sourcePath === path && typeof value === "string" && b.name === value) : undefined;
    if (namedBinding) return immutable({ kind: "selector", sourcePath: path, type: namedBinding.type, binding: namedBinding });
    const test = gateTests.get(path);
    if (test) {
      const loweredSourcePaths: string[] = []; walk(value, (_, p) => loweredSourcePaths.push(path + p));
      return immutable({ kind: "gate_test", sourcePath: path, type: "boolean", producer: test.gate.sourcePath, matches: test.test.matches, loweredSourcePaths });
    }
    if (isExactDecimal(value)) return immutable({ kind: "literal", sourcePath: path, type: isInteger(value) ? "integer" : "number", value });
    if (Array.isArray(value)) return immutable({ kind: "sequence", sourcePath: path, type: "collection", items: value.map((item, i) => compile(item, `${path}/${i}`, rule)) });
    if (!record(value)) return immutable({ kind: "literal", sourcePath: path, type: value === null ? "null" : typeof value, value: value as string | boolean | null });
    if (typeof value.select === "string") {
      const binding = rule ? bindingsByRule.get(rule.id)!.find(b => b.sourcePath === path + "/select")! : globalBindings.find(b => b.sourcePath === path + "/select")!;
      return immutable({ kind: "selector", sourcePath: path, type: binding.type, binding });
    }
    if (Object.hasOwn(value, "literal") && Object.keys(value).length === 1) {
      const child = compile(value.literal, path + "/literal", rule);
      return immutable({ kind: "constant", sourcePath: path, type: child.type, value: child });
    }
    const fields = Object.keys(value).sort().map(name => ({ name, value: compile(value[name], `${path}/${escapePointer(name)}`, rule) }));
    const ref = value.rule_ref ?? value.predicate_ref;
    if (typeof ref === "string") {
      const target = at(candidate.value, ref);
      const type = record(target) && record(target.output) ? String(target.output.type) : record(target) ? String(target.type) : "invalid";
      return immutable({ kind: "call", sourcePath: path, type, target: ref, form: typeof value.rule_ref === "string" ? "rule" : "predicate", fields });
    }
    const opcode = value.op ?? value.operator;
    let resultType = typeof value.type === "string" ? value.type : "closed_record";
    if (typeof opcode === "string") {
      if (["eq", "ne", "le", "gt", "ge", "in", "and", "or", "not", "all", "any"].includes(opcode)) resultType = "truth";
      else if (["is_null", "is_numeric", "all_eligible"].includes(opcode)) resultType = "boolean";
      else if (opcode === "count" || opcode === "cardinality") resultType = "integer";
      else if (opcode === "filter") resultType = "typed_collection";
      else if (["enum_lookup", "numeric_ranges"].includes(opcode)) resultType = "score_or_null";
      else if (["add", "subtract", "multiply", "divide", "min", "max", "sum", "strict_min"].includes(opcode)) resultType = "exact_number_or_null";
      else if (opcode === "ordered_decision_table") resultType = rule ? String((at(candidate.value, rule.path + "/output") as import("./loader").ConfigObject).type) : "typed_branch_outcome";
      if (rule && path === rule.path + "/definition") resultType = lowered.gates.some(g => g.ruleId === rule.id) ? "requirement_gate_outcome" : String((at(candidate.value, rule.path + "/output") as import("./loader").ConfigObject).type);
    }
    return immutable({ kind: typeof opcode === "string" ? "operation" : "record", sourcePath: path,
      type: resultType,
      ...(typeof opcode === "string" ? { opcode } : {}), fields });
  }
  const rules: CompiledRule[] = rawRules.map(({ identity, value }) => {
    const rule = value as import("./loader").ConfigObject;
    const paths: string[] = [];
    walk(rule.definition, (_, path) => paths.push(identity.path + "/definition" + path));
    const gate = lowered.gates.find(g => g.ruleId === identity.id);
    return immutable({ id: identity.id, sourcePath: identity.path, kind: rule.kind as string,
      sourceOutputType: (rule.output as import("./loader").ConfigObject).type as string,
      effectiveOutputType: gate?.effectiveType ?? (rule.output as import("./loader").ConfigObject).type as string,
      specRefs: identity.specRefs, inputRefs: rule.input_refs as readonly string[], preconditionRefs: rule.precondition_refs as readonly string[],
      metadataDependencyRefs: rule.dependency_refs as readonly string[], ir: compile(rule.definition, identity.path + "/definition", identity),
      bindings: bindingsByRule.get(identity.id)!, executableClausePaths: paths.sort() });
  });
  const packageIR = compile(candidate.value, "");
  const covered = new Set<string>();
  function coverage(node: IRNode) {
    covered.add(node.sourcePath);
    if (node.kind === "selector") covered.add(node.binding.sourcePath);
    if (node.kind === "gate_test" || node.kind === "gate_outcome" || node.kind === "gate_absence_call") node.loweredSourcePaths.forEach(path => covered.add(path));
    if (node.kind === "sequence") node.items.forEach(coverage);
    if (node.kind === "constant") coverage(node.value);
    if (node.kind === "record" || node.kind === "operation" || node.kind === "call") node.fields.forEach(field => coverage(field.value));
  }
  coverage(packageIR);
  for (const major of majorCoverage) for (const path of major.paths) if (!covered.has(path)) add("coverage", "UNLOWERED_MAJOR_CLAUSE", path, "Major path was not emitted into typed package IR.");
  for (const rule of rules) for (const path of rule.executableClausePaths) if (!covered.has(path)) add("coverage", "UNLOWERED_RULE_CLAUSE", path, "Executable source clause has no IR/provenance coverage.");
  if (errors.length) return immutable({ ok: false, diagnostics: sortedDiagnostics(errors) });
  const bindingManifest = rules.map(rule => ({ ruleId: rule.id, sourcePath: rule.sourcePath, outputType: rule.effectiveOutputType,
    lowering: lowered.gates.some(g => g.ruleId === rule.id) ? GATE_LOWERING_ID : `${B2_PROFILE.version}:${rule.kind}`,
    bindingPaths: rule.bindings.map(b => b.sourcePath), executableClausePaths: rule.executableClausePaths, specRefs: rule.specRefs, futureCaseId: `B2:${rule.id}` }));
  const config = immutable({ profile: B2_PROFILE, packageIdentity: candidate.packageIdentity, sourceManifest: candidate.sources, capture: candidate,
    rules, packageIR, gateLowerings: lowered.gates, globalBindings, bindingManifest, majorCoverage,
    dependencyGraph: { nodes: [...nodes].sort(), edges: uniqueEdges, order },
    validationReport: { phases: ["structure", "identities", "catalog", "references", "dsl", "semantics", "dependencies", "coverage"], ruleCount: 90, majorCount: majorCoverage.length, compiledClauseCount: rules.reduce((sum, r) => sum + r.executableClausePaths.length, 0) } }) as unknown as ValidatedRuntimeConfig;
  issued.add(config);
  return immutable({ ok: true, config });
}
