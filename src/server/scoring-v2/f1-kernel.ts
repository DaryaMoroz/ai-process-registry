import type { AuthorityRecord } from "./authority";
import { EvaluationBudget, KernelFailure, evaluateExactBinary, evaluateExactCollection, evaluateStrictScoreMinimum } from "./arithmetic";
import { anyRef, captureInputData, codePointOrder, containsPeriod, plain, refKey, sameRef, type Period, type TypedRef } from "./input-data";
import { at, immutable, record } from "./model";
import { decimal, decimalRational, encodeRational, isExactDecimal, type RationalWire } from "./numeric";
import { criticalSchema, dimensionNames, groupCoverageValue, groupsSchema, plansSchema,
  type F1Group, type F1Proof, type F1Review } from "./f1-inputs";
import type { Truth } from "./confirmation-eligibility";
import type { ValidatedRuntimeConfig } from "./validator";

export type F1Record = Readonly<{ ref: TypedRef; context_ref: TypedRef<"AssessmentContext">; value: unknown; proof: F1Proof | null }>;
export type F1Check = Readonly<{ eligible: boolean; reasons: readonly string[]; dependency_closure: readonly TypedRef[]; trace: unknown; branch?: "NORMAL_ELIGIBLE" | "EXCLUSION_ELIGIBLE" | "INELIGIBLE" }>;
export type F1CheckRecord = (item: F1Record, domain: AuthorityRecord<"Proposition">["domain"],
  exclusion: boolean | "READINESS" | "COMPARABILITY", budget: EvaluationBudget) => F1Check;
export type F1Context = Readonly<{ ref: TypedRef<"AssessmentContext">; hypothesis_ref: TypedRef<"Hypothesis">;
  scope_ref: TypedRef<"AssessmentScope">; period: Period; population: string }>;
export type F1CauseCheck = (pointer: TypedRef<"AtomicRootCause">, subject: TypedRef<"Proposition">, budget: EvaluationBudget) =>
  Readonly<{ owner: string | null; eligible: boolean; reasons: readonly string[]; dependency_closure: readonly TypedRef[]; trace: unknown; branch?: "NORMAL_ELIGIBLE" | "EXCLUSION_ELIGIBLE" | "INELIGIBLE" }>;

export function normalizeF1Value(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(item => { const normalized = normalizeF1Value(item); return { value: normalized, hash: captureInputData(normalized).sha256 }; })
      .sort((left, right) => codePointOrder(left.hash, right.hash)).map(item => item.value);
  }
  if (!plain(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizeF1Value(item)]));
}
export const f1ValueHash = (value: unknown): string => captureInputData(normalizeF1Value(value)).sha256;

export type F1CauseUse = (pointer: TypedRef<"AtomicRootCause">, subject: TypedRef<"Proposition">) => void;

function exactRefs(left: readonly TypedRef[], right: readonly TypedRef[]): boolean {
  const keys = left.map(refKey);
  return keys.length === new Set(keys).size && keys.length === right.length
    && right.every(pointer => keys.includes(refKey(pointer)));
}

export function evaluateF1Kernel(config: ValidatedRuntimeConfig, context: F1Context,
  inputs: Readonly<{ requirement: unknown; groups: unknown; plans: unknown; critical: unknown; traces: readonly unknown[]; reasons: readonly string[] }>,
  check: F1CheckRecord, checkCause: F1CauseCheck, budget: EvaluationBudget) {
  budget.visit();
  const reasons = new Set(inputs.reasons);
  const assertions: unknown[] = [];
  const usedClosure = new Map<string, TypedRef>();
  const closure = new Map<string, TypedRef>();
  closure.set(refKey(context.ref), context.ref);
  closure.set(refKey(context.hypothesis_ref), context.hypothesis_ref);
  closure.set(refKey(context.scope_ref), context.scope_ref);
  function captureRefs(value: unknown) {
    budget.visit();
    if (anyRef(value)) { closure.set(refKey(value), value); return; }
    if (Array.isArray(value)) value.forEach(captureRefs);
    else if (plain(value)) Object.values(value).forEach(captureRefs);
  }
  captureRefs(inputs.traces);
  for (const trace of inputs.traces) {
    if (!plain(trace) || !Array.isArray(trace.selectedFactRefs) || !Array.isArray(trace.outcomes)) continue;
    const selected = new Set(trace.selectedFactRefs.filter(anyRef).map(refKey));
    for (const outcome of trace.outcomes) {
      if (!plain(outcome) || !anyRef(outcome.ref) || !selected.has(refKey(outcome.ref))) continue;
      usedClosure.set(refKey(outcome.ref), outcome.ref);
      if (!plain(outcome.dependencies) || !Array.isArray(outcome.dependencies.refs)) continue;
      for (const ref of outcome.dependencies.refs.filter(anyRef)) usedClosure.set(refKey(ref), ref);
    }
  }
  const gateRequired: Truth = inputs.requirement === "REQUIRED" ? "TRUE"
    : inputs.requirement === "CONFIRMED_NOT_REQUIRED" ? "FALSE" : "UNKNOWN";
  function addReason(reason: string) { reasons.add(reason); }
  function evidence(item: F1Record, domain: Parameters<F1CheckRecord>[1], exclusion: boolean | "READINESS" | "COMPARABILITY" = false) {
    budget.visit();
    const result = check(item, domain, exclusion, budget);
    closure.set(refKey(item.ref), item.ref);
    for (const ref of result.dependency_closure) {
      closure.set(refKey(ref), ref);
      if (result.eligible) usedClosure.set(refKey(ref), ref);
    }
    result.reasons.forEach(addReason);
    assertions.push({ ref: item.ref, domain, exclusion, ...result });
    return result;
  }
  const checked = (item: F1Record, domain: Parameters<F1CheckRecord>[1], exclusion: boolean | "READINESS" | "COMPARABILITY" = false) => evidence(item, domain, exclusion).eligible;
  const groups = groupsSchema(inputs.groups) ? inputs.groups : null;
  const plans = plansSchema(inputs.plans) ? inputs.plans : null;
  const critical = criticalSchema(inputs.critical) ? inputs.critical : null;
  const groupsOK = !!groups && checked(groups, "business_requirement_scope_criticality")
    && groups.value.completeness === "COMPLETE" && groups.value.items.length > 0;
  const plansOK = !!plans && checked(plans, "business_requirement_scope_criticality")
    && plans.value.completeness === "COMPLETE" && plans.value.items.length > 0;
  if (!groupsOK || !plansOK) addReason("INCOMPLETE_F1_REQUIRED_UNIVERSE");

  const byGroup = new Map((groups?.value.items ?? []).map(item => [refKey(item.ref), item]));
  if (byGroup.size !== (groups?.value.items.length ?? 0)) addReason("DUPLICATE_GROUP");
  const byReview = new Map<string, F1Review>();
  let reviewsConsistent = true;
  for (const review of [...(plans?.value.reviews ?? []), ...(critical?.value.reviews ?? [])]) {
    const key = refKey(review.ref), prior = byReview.get(key);
    if (prior && f1ValueHash(prior) !== f1ValueHash(review)) { reviewsConsistent = false; addReason("UNRESOLVED_SCORING_CONFLICT"); }
    byReview.set(key, review);
  }
  function reviewEligible(review: F1Review | undefined, groupRef: TypedRef) {
    return !!review && checked(review, "data_existence_coverage_availability_quality")
      && sameRef(review.value.subject_ref, groupRef) && sameRef(review.value.scope, context.scope_ref)
      && review.value.reviewed_classes.length > 0 && !!review.proof
      && sameRef(review.value.completeness_confirmation_ref, review.proof.confirmation_ref);
  }

  let selectionOK = groupsOK && plansOK && reviewsConsistent && byGroup.size === groups?.value.items.length;
  const selected = new Map<string, F1Group>();
  const planTrace: unknown[] = [];
  const selectedPlans = (plans?.value.items ?? []).filter(item => item.value.selected);
  if (selectedPlans.length === 0) { selectionOK = false; addReason("SELECTED_PLAN_MISSING"); }
  for (const plan of plans?.value.items ?? []) {
    budget.visit();
    if (!plan.value.selected) { planTrace.push({ ref: plan.ref, included: false, reason: "UNSELECTED_ALTERNATIVE" }); continue; }
    let valid = checked(plan, "business_requirement_scope_criticality");
    const resultRefs = plan.value.resulting_required_group_refs;
    const boundRefs = plan.value.bindings.map(binding => binding.group_ref);
    const boundGroups = [...new Map(boundRefs.map(pointer => [refKey(pointer), pointer])).values()];
    if (!resultRefs.length || !exactRefs(resultRefs, boundGroups)
      || new Set(plan.value.bindings.map(binding => refKey(binding.source_ref))).size !== plan.value.bindings.length) valid = false;
    for (const pointer of boundGroups) {
      const members = plan.value.bindings.filter(binding => sameRef(binding.group_ref, pointer));
      if (members.length > 1 && members.some(binding => binding.role !== "JOINT_REQUIRED")) valid = false;
    }
    for (const pointer of resultRefs) {
      const group = byGroup.get(refKey(pointer));
      const review = byReview.get(refKey(plan.value.alternative_review_ref));
      if (!group || selected.has(refKey(pointer)) || !sameRef(group.value.selected_sourcing_plan_ref, plan.ref)
        || !(reviewEligible(review, pointer) || reviewEligible(review, plan.ref))) valid = false;
      if (group) selected.set(refKey(pointer), group);
    }
    for (const group of groups?.value.items ?? []) {
      if (sameRef(group.value.selected_sourcing_plan_ref, plan.ref) && !resultRefs.some(pointer => sameRef(pointer, group.ref))) valid = false;
    }
    if (!valid) { selectionOK = false; addReason("INVALID_SOURCING_PLAN"); }
    planTrace.push({ ref: plan.ref, included: true, valid, bindings: plan.value.bindings, resulting_required_group_refs: resultRefs });
  }
  const selectedGroups = [...selected.values()].sort((a, b) => codePointOrder(refKey(a.ref), refKey(b.ref)));
  const selectedRefs = selectedGroups.map(group => group.ref);
  const groupTrace: unknown[] = [];
  const percentages: ReturnType<typeof decimalRational>[] = [];
  const accessScores: (number | null)[] = [];
  const readinessScores: (number | null)[] = [];
  let coverageOK = selectionOK && selectedGroups.length > 0;
  let groupScopeOK = true;
  const definition = (path: string) => {
    const value = at(config.capture.value, path);
    if (!record(value)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing pinned F1 definition.");
    return value;
  };
  const accessMapping = definition("#/criteria/F1/rules/F1_RESOURCE_ACCESS_v2.0/definition").mapping;
  const readinessDefinition = definition("#/derivations/rules/DERIVE_F1_READINESS_v2.0/definition");
  const readinessMapping = readinessDefinition.dimension_mapping;
  function mapped(mapping: unknown, key: string): number | null {
    if (!record(mapping) || !Object.hasOwn(mapping, key)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Unbound F1 enum.");
    const value = mapping[key];
    if (value === null) return null;
    if (!isExactDecimal(value)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Invalid F1 mapping value.");
    const n = Number(value.token);
    if (!Number.isInteger(n) || n < 1 || n > 5) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Invalid F1 score mapping.");
    return n;
  }

  for (const group of selectedGroups) {
    const data = group.value;
    const validGroup = checked(group, "business_requirement_scope_criticality");
    const sameScope = sameRef(data.scope, context.scope_ref) && containsPeriod(data.period, context.period)
      && containsPeriod(data.period_boundaries, context.period) && data.population === context.population;
    groupScopeOK &&= validGroup && sameScope;
    let complete = selectionOK && validGroup && sameScope && data.completeness === "COMPLETE"
      && data.units.length > 0 && new Set(data.units.map(unit => unit.id)).size === data.units.length;
    const coverageProof = checked({ ...group, value: groupCoverageValue(group), proof: data.coverage_proof }, "data_existence_coverage_availability_quality");
    complete &&= coverageProof && data.units.length === data.total_required_units && data.total_required_units > 0
      && data.covered_required_units <= data.total_required_units
      && data.units.every(unit => unit.status !== "UNKNOWN")
      && data.units.filter(unit => unit.status === "PRESENT").length === data.covered_required_units
      && (data.coverage_basis === "OTHER_DEFINED" ? data.other_defined !== null && data.other_defined.population === data.population : data.other_defined === null);
    let percentage: RationalWire | null = null;
    if (complete) {
      const ratio = evaluateExactBinary(budget, "divide", decimalRational(decimal(String(data.covered_required_units))),
        decimalRational(decimal(String(data.total_required_units)))).result;
      if (typeof ratio === "number") throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Invalid coverage ratio.");
      const scaled = evaluateExactBinary(budget, "multiply", ratio, decimalRational(decimal("100"))).result;
      if (typeof scaled === "number") throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Invalid coverage percentage.");
      percentages.push(scaled);
      percentage = encodeRational(scaled);
    } else { coverageOK = false; addReason("INCOMPLETE_OR_INVALID_GROUP_COVERAGE"); }

    const accessOK = selectionOK && validGroup && sameScope
      && checked(data.access, "data_existence_coverage_availability_quality");
    const accessScore = accessOK ? mapped(accessMapping, data.access.value.level) : null;
    accessScores.push(accessScore);
    const dimensions = data.readiness_dimensions;
    let dimensionsOK = selectionOK && validGroup && sameScope && dimensions.length === dimensionNames.length
      && new Set(dimensions.map(item => item.value.dimension)).size === dimensionNames.length;
    const scores: (number | null)[] = [];
    const dimensionsTrace = [];
    for (const dimension of dimensions) {
      const contextOK = sameRef(dimension.value.fitness_scope, context.scope_ref)
        && (dimension.value.dimension === "FRESHNESS" ? dimension.value.data_freshness_fit !== null && dimension.value.data_freshness_fit !== "UNKNOWN" : dimension.value.data_freshness_fit === null);
      const qualified = evidence(dimension, "data_existence_coverage_availability_quality", "READINESS");
      const normal = qualified.eligible && qualified.branch === "NORMAL_ELIGIBLE";
      const excluded = qualified.eligible && qualified.branch === "EXCLUSION_ELIGIBLE";
      if (!contextOK || (!normal && !excluded)) dimensionsOK = false;
      const score = normal && contextOK ? mapped(readinessMapping, dimension.value.state) : null;
      if (!excluded) scores.push(score);
      dimensionsTrace.push({ ref: dimension.ref, dimension: dimension.value.dimension, excluded, score,
        data_freshness_fit: dimension.value.data_freshness_fit });
    }
    const readiness = evaluateStrictScoreMinimum(budget, dimensionsOK ? "COMPLETE" : "UNKNOWN", scores);
    readinessScores.push(readiness.result);
    groupTrace.push({ ref: group.ref, rule_refs: {
      coverage: "#/criteria/F1/rules/F1_REQUIREMENT_GROUP_COVERAGE_v2.0",
      access: "#/criteria/F1/rules/F1_RESOURCE_ACCESS_v2.0",
      readiness: "#/derivations/rules/DERIVE_F1_READINESS_v2.0",
    }, coverage: percentage, coverage_complete: complete,
      access_score: accessScore, readiness: readiness.trace, dimensions: dimensionsTrace });
  }

  const coverageMinimum = coverageOK ? evaluateExactCollection(budget, "min", percentages) : null;
  const percent = coverageMinimum?.result ?? null;
  let coverageScore: number | null = null;
  if (percent !== null) {
    const ranges = definition("#/criteria/F1/rules/F1_COVERAGE_v2.0/definition").ranges;
    if (!Array.isArray(ranges)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing F1 coverage ranges.");
    for (const range of ranges) {
      budget.visit();
      if (!record(range) || !isExactDecimal(range.lower) || !isExactDecimal(range.upper) || !isExactDecimal(range.score)) {
        throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Malformed F1 coverage range.");
      }
      const lower = evaluateExactBinary(budget, "compare", percent, decimalRational(range.lower)).result;
      const upper = evaluateExactBinary(budget, "compare", percent, decimalRational(range.upper)).result;
      if (typeof lower !== "number" || typeof upper !== "number") throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Invalid coverage comparison.");
      if ((lower > 0 || lower === 0 && range.lower_inclusive === true)
        && (upper < 0 || upper === 0 && range.upper_inclusive === true)) {
        coverageScore = Number(range.score.token);
        break;
      }
    }
    if (coverageScore === null) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Coverage is outside its validated domain.");
  }
  const accessResult = evaluateStrictScoreMinimum(budget, selectionOK && groupScopeOK ? "COMPLETE" : "UNKNOWN", accessScores);
  const readinessResult = evaluateStrictScoreMinimum(budget, selectionOK && groupScopeOK ? "COMPLETE" : "UNKNOWN", readinessScores);
  const score = readinessResult.result;
  const levelMap = readinessDefinition.output_level_from_score;
  const level = score === null ? null : record(levelMap) && typeof levelMap[String(score)] === "string" ? levelMap[String(score)] : null;
  const readinessValue = score === null ? null : { score, level };
  const criticalTraces = [];
  let relevance: Truth = "UNKNOWN", complete: Truth = "UNKNOWN", unknownChanges: Truth = "UNKNOWN";
  let criticalPredicate: Truth = "UNKNOWN";
  const criticalOK = !!critical && checked(critical, "business_requirement_scope_criticality")
    && sameRef(critical.value.hypothesis_ref, context.hypothesis_ref) && sameRef(critical.value.scope_ref, context.scope_ref)
    && exactRefs(critical.value.required_group_refs, selectedRefs) && selectionOK && groupScopeOK;
  if (critical && criticalOK) {
    const data = critical.value, q = data.relevance;
    const relevantOK = checked(q, "business_requirement_scope_criticality")
      && sameRef(q.value.hypothesis_ref, context.hypothesis_ref) && sameRef(q.value.scope_ref, context.scope_ref)
      && exactRefs(q.value.required_group_refs, selectedRefs);
    relevance = relevantOK ? q.value.can_affect_result : "UNKNOWN";
    const needs = data.needs;
    const criticalGroups = selectedGroups.filter(group => group.value.criticality !== "NON_CRITICAL");
    const matchingNeeds = needs.map(need => need.value.group_ref);
    let analysisComplete = data.completeness === "COMPLETE" && relevantOK && relevance !== "UNKNOWN"
      && new Set(matchingNeeds.map(refKey)).size === matchingNeeds.length
      && needs.every(need => selectedRefs.some(pointer => sameRef(pointer, need.value.group_ref)));
    let unresolved = false;
    const predicates: Truth[] = [];
    if (relevance === "FALSE" && criticalGroups.length > 0) { analysisComplete = false; unresolved = true; addReason("INCONSISTENT_CRITICAL_RELEVANCE"); }
    for (const group of criticalGroups) {
      const need = needs.find(need => sameRef(need.value.group_ref, group.ref));
      if (!need) { analysisComplete = false; unresolved = true; predicates.push("UNKNOWN"); addReason("MISSING_CRITICAL_REVIEW"); continue; }
      const validNeed = checked(need, "data_existence_coverage_availability_quality")
        && need.value.criticality === group.value.criticality && need.value.criticality !== null;
      const r = need.value.substitute_remediation_review_ref ? byReview.get(refKey(need.value.substitute_remediation_review_ref)) : undefined;
      const validReview = need.value.objective_resource_unavailable !== "FALSE" && reviewEligible(r, group.ref);
      const fullReview = validReview && r?.value.completeness === "COMPLETE" && r.value.preserves_hypothesis_and_scope === "TRUE";
      const viableOptions = r?.value.admissible_options ?? [];
      const viable = need.value.viable_substitute;
      const viabilityConsistent = viable === "TRUE" ? viableOptions.some(option => option.viable === "TRUE")
        : viable === "FALSE" ? !!fullReview && viableOptions.every(option => option.viable === "FALSE") : false;
      const availability = validNeed ? need.value.objective_resource_unavailable : "UNKNOWN";
      const cause = gateRequired === "TRUE" && availability === "TRUE" && need.value.cause_ref && group.proof
        ? checkCause(need.value.cause_ref, group.proof.proposition_ref, budget) : null;
      if (cause) {
        cause.reasons.forEach(addReason);
        cause.dependency_closure.forEach(pointer => closure.set(refKey(pointer), pointer));
      }
      const owned: Truth = cause?.eligible ? cause.owner === "F1" ? "TRUE" : cause.owner === "UNKNOWN" ? "UNKNOWN" : "FALSE" : "UNKNOWN";
      const terms = [gateRequired, validNeed ? group.value.criticality === "CRITICAL" ? "TRUE" : "UNKNOWN" : "UNKNOWN",
        validNeed ? need.value.objective_resource_unavailable : "UNKNOWN", owned,
        fullReview ? "TRUE" : "UNKNOWN", validNeed && viabilityConsistent ? viable === "TRUE" ? "FALSE" : "TRUE" : "UNKNOWN"] as const;
      const predicate: Truth = terms.includes("FALSE") ? "FALSE" : terms.every(term => term === "TRUE") ? "TRUE" : "UNKNOWN";
      const resolvedNeed = validNeed && (need.value.objective_resource_unavailable === "FALSE"
        || fullReview && need.value.objective_resource_unavailable !== "UNKNOWN" && viabilityConsistent && owned !== "UNKNOWN");
      if (!resolvedNeed) { unresolved = true; analysisComplete = false; addReason("INCOMPLETE_CRITICAL_REVIEW"); }
      predicates.push(predicate);
      criticalTraces.push({ ref: need.ref, group_ref: group.ref, terms, predicate, resolved: resolvedNeed, review_ref: r?.ref ?? null,
        preserving_substitute_proven: validReview && r?.value.preserves_hypothesis_and_scope === "TRUE"
          && viableOptions.some(option => option.viable === "TRUE"),
        cause_ref: need.value.cause_ref, cause_applicability: availability, cause });
    }
    criticalPredicate = predicates.includes("TRUE") ? "TRUE" : predicates.every(value => value === "FALSE")
      && selectedGroups.every(group => group.value.criticality !== null) ? "FALSE" : "UNKNOWN";
    complete = analysisComplete && selectedGroups.every(group => group.value.criticality !== null) ? "TRUE" : "UNKNOWN";
    unknownChanges = relevance === "UNKNOWN" ? "UNKNOWN" : unresolved || complete !== "TRUE" ? "TRUE" : "FALSE";
  } else addReason("MISSING_OR_INELIGIBLE_CRITICAL_ANALYSIS");
  if (gateRequired === "UNKNOWN") addReason("REQUIREMENT_GATE_UNKNOWN");
  if (relevance === "UNKNOWN") addReason("CRITICAL_RELEVANCE_UNKNOWN");
  if (complete !== "TRUE") addReason("CRITICAL_ANALYSIS_INCOMPLETE");
  const componentUnknowns = [coverageScore === null, accessResult.result === null, readinessResult.result === null];
  if (componentUnknowns.some(Boolean)) addReason("MANDATORY_COMPONENT_UNKNOWN");

  // UNKNOWN required_when remains a mandatory input before the original root override row.
  const reviewPending = relevance === "UNKNOWN" || relevance === "TRUE" && complete !== "TRUE";
  const mandatoryUnknowns = [...componentUnknowns, reviewPending];
  const componentMinimum = evaluateStrictScoreMinimum(budget, "COMPLETE", [coverageScore, accessResult.result, readinessResult.result]);
  // Named qualified-boolean selectors expose null for UNKNOWN and retain original truth in trace.
  const booleanProjection = (truth: Truth) => truth === "UNKNOWN" ? null : truth === "TRUE";
  const producer = (ruleId: string, value: unknown) => {
    const rule = config.rules.find(rule => rule.id === ruleId);
    if (!rule) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing validated F1 producer.");
    return { ruleId, rule_version: "2.0", sourcePath: rule.sourcePath, value };
  };
  const producers = [
    producer("F1_SOURCING_PLAN_v2.0", selectionOK ? selectedRefs : null),
    producer("F1_REQUIREMENT_GROUP_COVERAGE_v2.0", percent === null ? null : encodeRational(percent)),
    producer("F1_COVERAGE_v2.0", coverageScore),
    producer("F1_GROUP_ACCESS_MIN_v2.0", accessResult.result),
    producer("F1_READINESS_v2.0", readinessResult.result),
    producer("F1_COMPONENT_MIN_v2.0", componentMinimum.result),
    producer("DERIVE_F1_READINESS_v2.0", readinessValue),
    producer("F1_CRITICAL_DATA_OVERRIDE_v2.0", gateRequired === "FALSE" ? "FALSE" : criticalPredicate),
  ];
  const contracts: readonly [string, string, string | null, string | null][] = [
    ["F1_COVERAGE_v2.0", "required_data_coverage_percent", "F1_REQUIREMENT_GROUP_COVERAGE_v2.0", null],
    ["F1_READINESS_v2.0", "data_readiness_level", "DERIVE_F1_READINESS_v2.0", "level"],
    ["F1_COMPONENT_MIN_v2.0", "coverage_score", "F1_COVERAGE_v2.0", null],
    ["F1_COMPONENT_MIN_v2.0", "access_score", "F1_GROUP_ACCESS_MIN_v2.0", null],
    ["F1_COMPONENT_MIN_v2.0", "readiness_score", "DERIVE_F1_READINESS_v2.0", "score"],
    ["F1_GROUP_ACCESS_MIN_v2.0", "selected_resulting_group_access_scores", "F1_RESOURCE_ACCESS_v2.0", "per_selected_group"],
    ["F1_REQUIREMENT_GROUP_COVERAGE_v2.0", "group_percentages", null, "#/criteria/F1/rules/F1_REQUIREMENT_GROUP_COVERAGE_v2.0/definition/group_expression"],
    ["F1_DATA_AVAILABILITY_READINESS_v2.0", "critical_predicate", "F1_CRITICAL_DATA_OVERRIDE_v2.0", null],
    ["F1_DATA_AVAILABILITY_READINESS_v2.0", "mandatory_component_unknowns", null, "mandatory_input_composition"],
    ["F1_DATA_AVAILABILITY_READINESS_v2.0", "all_three_components_known", null, "mandatory_input_composition"],
    ["F1_DATA_AVAILABILITY_READINESS_v2.0", "affecting_conflict", "COMMON_CONFLICT_NULL_v2.0", "qualified_conflict_presence"],
    ["F1_DATA_AVAILABILITY_READINESS_v2.0", "critical_analysis_unknown_can_change_result", null, "f1-critical-relevance-v1"],
    ["F1_DATA_AVAILABILITY_READINESS_v2.0", "critical_analysis_complete", null, "f1-critical-relevance-v1"],
  ];
  const consumerManifest = contracts.map(([ruleId, selector, producerId, projection]) => {
    const rule = config.rules.find(rule => rule.id === ruleId);
    const binding = rule?.bindings.find(binding => binding.name === selector);
    const producer = producerId === null ? null : config.rules.find(rule => rule.id === producerId);
    if (!rule || !binding || producerId !== null && !producer) {
      throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing F1 producer/consumer binding.");
    }
    return { rule_id: ruleId, selector, source_pointer: binding.sourcePath,
      type: binding.type, producer_ref: producer?.sourcePath ?? null, projection, spec_refs: binding.specRefs };
  });
  const relevanceBinding = config.globalBindings.find(binding => binding.name === "context.critical_analysis_can_affect_result");
  if (!relevanceBinding) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing F1 relevance condition binding.");
  const result = { context_ref: context.ref, config_sha256: config.packageIdentity.configSha256,
    profile: "f1-c1-contract-v1", producers, consumer_manifest: consumerManifest,
    relevance_condition_binding: { source_pointer: relevanceBinding.sourcePath, type: relevanceBinding.type,
      qualification_profile: "f1-critical-relevance-v1" },
    consumer_bindings: {
      required_data_coverage_percent: percent === null ? null : encodeRational(percent), coverage_score: coverageScore,
      selected_resulting_group_access_scores: accessScores, group_percentages: groupTrace.map(item => (item as { coverage: RationalWire | null }).coverage),
      all_three_components_known: componentUnknowns.every(value => !value),
      data_readiness_level: level, access_score: accessResult.result, readiness_score: readinessResult.result,
      affecting_conflict: reasons.has("UNRESOLVED_SCORING_CONFLICT"), gate_required: gateRequired, critical_predicate: gateRequired === "FALSE" ? "FALSE" : criticalPredicate, mandatory_component_unknowns: mandatoryUnknowns,
      "context.critical_analysis_can_affect_result": booleanProjection(relevance),
      critical_analysis_unknown_can_change_result: booleanProjection(unknownChanges), critical_analysis_complete: booleanProjection(complete),
      required_review_pending: reviewPending,
    },
    reasons: [...reasons].sort(codePointOrder),
    used_dependency_closure: [...usedClosure.values()].sort((a, b) => codePointOrder(refKey(a), refKey(b))),
    dependency_closure: [...closure.values()].sort((a, b) => codePointOrder(refKey(a), refKey(b))),
    trace: { input_traces: normalizeF1Value(inputs.traces), assertions, plans: planTrace, groups: groupTrace, critical: criticalTraces,
      blocker_subjects: selectedGroups.map(group => ({ ref: group.ref, criticality: group.value.criticality,
        applicable: gateRequired === "TRUE" && selectionOK && groupScopeOK })),
      coverage_minimum: coverageMinimum?.trace ?? null, access_minimum: accessResult.trace, readiness_minimum: readinessResult.trace,
      component_minimum: componentMinimum.trace,
      mandatory_input_names: ["coverage_score", "access_score", "readiness_score", "critical_analysis_relevance_or_required_review"],
      critical_analysis_projection_truth: { relevance, unknown_changes: unknownChanges, complete } } };
  budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(result), "utf8"));
  return immutable(result);
}

export function verifyF1Derived(result: ReturnType<typeof evaluateF1Kernel>, candidate: unknown,
  input: Readonly<{ input_snapshot_ref: TypedRef<"InputSnapshot">; input_snapshot_sha256: string }>) {
  try { candidate = captureInputData(candidate).captured; } catch (error) {
    if (error instanceof TypeError) return false;
    throw error;
  }
  if (!plain(candidate) || Object.keys(candidate).length !== 8 || !Object.hasOwn(candidate, "value")
    || !Object.hasOwn(candidate, "context_ref") || !Object.hasOwn(candidate, "input_snapshot_ref") || !Array.isArray(candidate.dependency_closure)) return false;
  const output = result.producers.find(producer => producer.ruleId === candidate.rule_id);
  return !!output && output.value !== null && candidate.rule_version === output.rule_version
    && candidate.config_sha256 === result.config_sha256 && candidate.input_snapshot_sha256 === input.input_snapshot_sha256
    && captureInputData(candidate.input_snapshot_ref).sha256 === captureInputData(input.input_snapshot_ref).sha256
    && captureInputData(candidate.context_ref).sha256 === captureInputData(result.context_ref).sha256
    && f1ValueHash(candidate.value) === f1ValueHash(output.value)
    && candidate.dependency_closure.every(pointer => plain(pointer) && typeof pointer.record_type === "string"
      && typeof pointer.id === "string" && typeof pointer.version === "string" && Object.keys(pointer).length === 3)
    && exactRefs(candidate.dependency_closure as TypedRef[], result.dependency_closure);
}
