import { EvaluationBudget, KernelFailure, evaluateStrictScoreMinimum } from "./arithmetic";
import { anyRef, captureInputData, codePointOrder, plain, refKey, sameRef, type TypedRef } from "./input-data";
import { at, immutable, record } from "./model";
import { isExactDecimal } from "./numeric";
import { dimensions, f3Capabilities, f3Components, f3Criteria, f3Uncertainties } from "./f3-inputs";
import { f1ValueHash, type F1CheckRecord, type F1CauseCheck, type F1Context, type F1Record } from "./f1-kernel";
import type { ValidatedRuntimeConfig } from "./validator";

const prefix = "#/criteria/F3/rules/";
const targetRule = "DERIVE_F3_TARGET_VALIDATION_v2.0";
const requirementRule = "DERIVE_F3_VALIDATION_REQUIREMENT_v2.0";
const domain = "technical_maturity_validation";
const business = "business_requirement_scope_criticality";
const distinct = (refs: readonly TypedRef[]) => new Set(refs.map(refKey)).size === refs.length;

export function evaluateF3Kernel(config: ValidatedRuntimeConfig, context: F1Context,
  inputs: { requirement: unknown; approach: unknown; defined: unknown; capabilities: unknown; components: unknown;
    criteria: unknown; uncertainties: unknown; traces: readonly unknown[]; reasons: readonly string[] },
  check: F1CheckRecord, checkCause: F1CauseCheck, resolveProposition: (ref: TypedRef<"Proposition">) => boolean, budget: EvaluationBudget) {
  const reasons = new Set(inputs.reasons);
  const closure = new Map<string, TypedRef>();
  const assertions: unknown[] = [];
  function capture(value: unknown) {
    budget.visit();
    if (anyRef(value)) { closure.set(refKey(value), value); return; }
    if (Array.isArray(value)) value.forEach(capture);
    else if (plain(value)) Object.values(value).forEach(capture);
  }
  capture([context.ref, context.hypothesis_ref, context.scope_ref, inputs.traces]);
  function qualified(item: F1Record, subject: Parameters<F1CheckRecord>[1] = domain, purpose: false | "COMPARABILITY" = false) {
    budget.visit();
    const result = check(item, subject, purpose, budget);
    capture([item.ref, result.dependency_closure]);
    result.reasons.forEach(reason => reasons.add(reason));
    assertions.push({ ref: item.ref, ...result });
    return result;
  }
  const eligible = (item: F1Record, subject: Parameters<F1CheckRecord>[1] = domain) => qualified(item, subject).eligible;
  function definition(pointer: string) {
    const raw = at(config.capture.value, pointer + "/definition");
    if (!record(raw)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing F3 definition.");
    return raw;
  }
  function score(id: string, level: string | null) {
    if (level === null) return null;
    const mapping = definition(prefix + id).mapping;
    if (!record(mapping) || !Object.hasOwn(mapping, level)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Unbound F3 level.");
    const raw = mapping[level];
    if (raw === null) return null;
    if (!isExactDecimal(raw) || !/^[1-5]$/.test(raw.token)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Invalid F3 score.");
    return Number(raw.token);
  }
  function targetValidation(conditions: Record<string, boolean>) {
    const rows = definition("#/derivations/rules/" + targetRule).rows;
    if (!Array.isArray(rows)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing F3 validation rows.");
    for (const row of rows) {
      budget.visit();
      if (!record(row) || !record(row.when) || !Array.isArray(row.when.args)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Invalid F3 validation row.");
      const terms = row.when.op === "and" ? row.when.args : [row.when];
      const checks = terms.map(term => {
        if (!record(term) || term.op !== "eq" || !Array.isArray(term.args) || !record(term.args[0])
          || typeof term.args[0].select !== "string" || !Object.hasOwn(conditions, term.args[0].select)
          || !record(term.args[1]) || term.args[1].literal !== true) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Unbound F3 validation predicate.");
        return conditions[term.args[0].select];
      });
      if (checks.every(Boolean)) {
        if (row.then === null) return null;
        if (!record(row.then) || typeof row.then.literal !== "string") throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Invalid F3 validation result.");
        return row.then.literal;
      }
    }
    return null;
  }

  const capabilities = f3Capabilities(inputs.capabilities) ? inputs.capabilities : null;
  const components = f3Components(inputs.components) ? inputs.components : null;
  const criteria = f3Criteria(inputs.criteria) ? inputs.criteria : null;
  const uncertainties = f3Uncertainties(inputs.uncertainties) ? inputs.uncertainties : null;
  const capsComplete = !!capabilities && eligible(capabilities, business) && capabilities.value.completeness === "COMPLETE"
    && distinct(capabilities.value.items.map(item => item.ref));
  const compsComplete = !!components && eligible(components) && components.value.completeness === "COMPLETE"
    && distinct(components.value.items.map(item => item.ref));
  const criteriaComplete = !!criteria && eligible(criteria) && criteria.value.completeness === "COMPLETE"
    && distinct(criteria.value.items.map(item => item.ref));
  const uncertaintyComplete = !!uncertainties && eligible(uncertainties) && uncertainties.value.completeness === "COMPLETE"
    && distinct(uncertainties.value.items.map(item => item.ref))
    && distinct(uncertainties.value.confirmed_no_remaining_material_uncertainty.map(item => item.value.component_ref));
  const allCaps = capabilities?.value.items ?? [];
  const allComps = components?.value.items ?? [];
  const allCriteria = criteria?.value.items ?? [];
  const byCap = new Map(allCaps.map(item => [refKey(item.ref), item]));
  const byComp = new Map(allComps.map(item => [refKey(item.ref), item]));
  const byCriterion = new Map(allCriteria.map(item => [refKey(item.ref), item]));
  let selectionUnknown = false;
  const required = allCaps.filter(item => {
    if (!eligible(item, business) || !sameRef(item.value.scope_ref, context.scope_ref)
      || !sameRef(item.value.hypothesis_ref, context.hypothesis_ref) || item.value.criticality === "UNKNOWN") {
      selectionUnknown = true;
      return false;
    }
    return item.value.criticality !== "OPTIONAL";
  });
  const requiredKeys = new Set(required.map(item => refKey(item.ref)));
  const covered = new Set<string>();
  const selected = allComps.flatMap(item => {
    if (!eligible(item)) { selectionUnknown = true; return []; }
    if (item.value.criticality === "UNKNOWN") { selectionUnknown = true; return []; }
    if (!distinct(item.value.capability_bindings.map(binding => binding.capability_ref))) selectionUnknown = true;
    const bindings = item.value.capability_bindings.filter(binding => {
      if (!byCap.has(refKey(binding.capability_ref))) { selectionUnknown = true; return false; }
      if (!requiredKeys.has(refKey(binding.capability_ref)) || binding.role === "ALTERNATIVE_NOT_SELECTED") return false;
      if (binding.role !== "SUPPORTING") return true;
      if (!binding.supporting_mandatory || !eligible(binding.supporting_mandatory) || binding.supporting_mandatory.value === "UNKNOWN") {
        selectionUnknown = true;
        return false;
      }
      return binding.supporting_mandatory.value === "TRUE";
    });
    if (item.value.criticality === "OPTIONAL") {
      if (bindings.length) selectionUnknown = true;
      return [];
    }
    if (!bindings.length) return [];
    for (const binding of bindings) if (binding.role !== "SUPPORTING") covered.add(refKey(binding.capability_ref));
    return [{ item, bindings }];
  });
  const coveredAll = required.length > 0 && required.every(item => covered.has(refKey(item.ref)));
  const selectionComplete = capsComplete && compsComplete && !selectionUnknown && selected.length > 0 && coveredAll;
  if (!selectionComplete) reasons.add("INCOMPLETE_F3_CAPABILITY_BINDINGS");

  const criteriaReferencesOK = allCriteria.every(item => byCap.has(refKey(item.value.capability_ref)) && byComp.has(refKey(item.value.component_ref)));
  const uncertaintyReferencesOK = (uncertainties?.value.items ?? []).every(item =>
    byCap.has(refKey(item.value.capability_ref)) && byComp.has(refKey(item.value.component_ref)))
    && (uncertainties?.value.confirmed_no_remaining_material_uncertainty ?? []).every(item => byComp.has(refKey(item.value.component_ref)));
  let allCriteriaDefined = true;
  let inconsistent = false;
  const resultComponents = selected.map(({ item, bindings }) => {
    const mandatory = new Set(bindings.map(binding => refKey(binding.capability_ref)));
    const tests = allCriteria.filter(test => sameRef(test.value.component_ref, item.ref) && mandatory.has(refKey(test.value.capability_ref)));
    const conditionsDefined = criteriaComplete && criteriaReferencesOK && bindings.every(binding =>
      tests.some(test => sameRef(test.value.capability_ref, binding.capability_ref)
        && resolveProposition(test.value.tested_proposition)));
    allCriteriaDefined &&= conditionsDefined;
    const comparableDimensions = item.value.comparability.map(dimension => {
      const result = qualified(dimension, domain, "COMPARABILITY");
      const state = dimension.value.state;
      const excluded = state === "CONFIRMED_NOT_APPLICABLE" && result.eligible && result.branch === "EXCLUSION_ELIGIBLE";
      const accepted = result.eligible && result.branch === "NORMAL_ELIGIBLE" && (state === "MATCH"
        || state === "MATERIAL_DIFFERENCE_ADDRESSED" && !!dimension.value.addressed_evidence_refs?.length);
      return { ref: dimension.ref, dimension: dimension.value.dimension, state, excluded, accepted };
    });
    const comparable = comparableDimensions.length === dimensions.length
      && new Set(comparableDimensions.map(item => item.dimension)).size === dimensions.length
      && comparableDimensions.every(item => item.excluded || item.accepted);
    let conclusive = false;
    const statesByProposition = new Map<string, Set<string>>();
    const testTrace = tests.map(test => {
      const t = test.value;
      const valid = eligible(test) && resolveProposition(t.tested_proposition);
      capture(t.tested_proposition);
      const confirmedState = !valid || t.state === "COMPARABLE_PASSED" && !comparable
        || t.state === "NOT_YET_VALIDATED_BUT_TESTABLE" && t.bounded_method === null ? "UNKNOWN" : t.state;
      const key = JSON.stringify([t.tested_proposition.id, t.target_condition, t.acceptance_condition]);
      if (confirmedState === "CONFIRMED_FAILED" || confirmedState === "TARGET_PASSED") {
        const states = statesByProposition.get(key) ?? new Set<string>();
        states.add(confirmedState);
        statesByProposition.set(key, states);
      }
      let failureProven = false;
      let cause = null;
      if (confirmedState === "CONFIRMED_FAILED") {
        const failureEvidence = !!t.valid_test_analysis && eligible(t.valid_test_analysis) && t.valid_test_analysis.value === "TRUE";
        const remediation = t.remediation && eligible(t.remediation)
          && t.remediation.value.status === "NO_BOUNDED_REMEDIATION_IDENTIFIED_CONFIRMED"
          && t.remediation.value.can_satisfy_selected_approach === "FALSE";
        cause = inputs.requirement === "REQUIRED" && t.cause_ref && failureEvidence && remediation
          ? checkCause(t.cause_ref, t.tested_proposition, budget) : null;
        if (cause) { capture(cause.dependency_closure); cause.reasons.forEach(reason => reasons.add(reason)); }
        failureProven = failureEvidence && !!remediation && !!cause?.eligible && cause.owner === "F3";
        conclusive ||= failureProven;
        if (!failureProven) reasons.add("UNQUALIFIED_TECHNICAL_FAILURE_OR_REMEDIATION");
      }
      return { ref: test.ref, capability_ref: t.capability_ref, state: t.state, confirmedState, failureProven, cause };
    });
    const states = testTrace.map(test => test.confirmedState);
    const passed = states.some(state => state === "TARGET_PASSED" || state === "COMPARABLE_PASSED");
    const testable = states.includes("NOT_YET_VALIDATED_BUT_TESTABLE");
    const unknown = !conditionsDefined || !states.length || states.some(state => state === "UNKNOWN" || state === "CONFIRMED_FAILED");
    const validationConditions = {
      strengthened_conclusive_F3_failure: conclusive,
      mandatory_unknown_or_unqualified_failure: unknown,
      all_target_passed: states.length > 0 && states.every(state => state === "TARGET_PASSED"),
      all_target_or_comparable_passed: states.length > 0 && states.every(state => state === "TARGET_PASSED" || state === "COMPARABLE_PASSED"),
      some_comparable: states.includes("COMPARABLE_PASSED"), comparability_proven: comparable,
      mixed_passed_and_testable: passed && testable, no_failure_unknown: !unknown,
      all_testable: states.length > 0 && states.every(state => state === "NOT_YET_VALIDATED_BUT_TESTABLE"),
      bounded_methods_defined: tests.every(test => !!test.value.bounded_method), no_passed: !passed,
    };

    const uncertaintiesForComponent = (uncertainties?.value.items ?? []).filter(uncertainty => sameRef(uncertainty.value.component_ref, item.ref));
    const noMaterial = uncertainties?.value.confirmed_no_remaining_material_uncertainty.find(proof => sameRef(proof.value.component_ref, item.ref));
    const absenceProven = !!noMaterial && eligible(noMaterial) && sameRef(noMaterial.value.scope_ref, context.scope_ref);
    const uncertaintyTrace = uncertaintiesForComponent.map(uncertainty => {
      const u = uncertainty.value;
      const valid = eligible(uncertainty) && sameRef(u.scope_ref, context.scope_ref) && mandatory.has(refKey(u.capability_ref))
        && u.success_criteria.length > 0 && distinct(u.success_criteria) && u.success_criteria.every(ref => {
          const criterion = byCriterion.get(refKey(ref));
          return !!criterion && sameRef(criterion.value.component_ref, item.ref) && sameRef(criterion.value.capability_ref, u.capability_ref)
            && eligible(criterion) && resolveProposition(criterion.value.tested_proposition);
        });
      return { ref: uncertainty.ref, level: u.level, score: valid ? score("F3_VALIDATION_REQUIREMENT_v2.0", u.level) : null, eligible: valid };
    });
    const contradicted = [...statesByProposition.values()].some(values => values.size > 1)
      || absenceProven && uncertaintyTrace.some(item => item.eligible);
    inconsistent ||= contradicted;
    if (contradicted) reasons.add("INCONSISTENT_TECHNICAL_EVIDENCE_STATE");
    const validation = contradicted ? null : targetValidation(validationConditions);
    let requirement: string | null = null;
    const minimum = evaluateStrictScoreMinimum(budget, uncertaintyComplete && uncertaintyReferencesOK ? "COMPLETE" : "UNKNOWN",
      uncertaintyTrace.map(item => item.score));
    if (!contradicted && uncertaintyComplete && uncertaintyReferencesOK) {
      if (!uncertaintyTrace.length && absenceProven) requirement = "NONE";
      if (minimum.result !== null) {
        const reverse = definition("#/derivations/rules/" + requirementRule).output_level_from_min_score;
        if (!record(reverse) || typeof reverse[String(minimum.result)] !== "string") throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing F3 uncertainty level.");
        requirement = reverse[String(minimum.result)] as string;
      }
    }
    if (requirement === null) reasons.add("UNPROVEN_VALIDATION_REQUIREMENT");
    const maturity = item.value.maturity && eligible(item.value.maturity)
      && (item.value.maturity.value !== "PROVEN_IN_COMPARABLE_CONTEXT" || comparable) ? item.value.maturity.value : null;
    const maturityScore = score("F3_PATTERN_MATURITY_v2.0", maturity);
    const validationScore = score("F3_TARGET_VALIDATION_v2.0", validation);
    const requirementScore = score("F3_VALIDATION_REQUIREMENT_v2.0", requirement);
    const componentMinimum = evaluateStrictScoreMinimum(budget, conditionsDefined && !contradicted ? "COMPLETE" : "UNKNOWN",
      [maturityScore, validationScore, requirementScore]);
    if (componentMinimum.result === null) reasons.add("MANDATORY_COMPONENT_UNKNOWN");
    return { ref: item.ref, capability_bindings: bindings, comparability: comparable, comparable_dimensions: comparableDimensions,
      stage_refs: [item.ref, ...bindings.map(binding => binding.capability_ref), ...tests.flatMap(test => [test.ref,
        ...[test.value.valid_test_analysis, test.value.remediation].flatMap(nested => nested ? [nested.ref] : [])]),
        ...[item.value.maturity, noMaterial].flatMap(record => record ? [record.ref] : []),
        ...uncertaintyTrace.filter(row => row.eligible).map(row => row.ref),
        ...(maturity === "PROVEN_IN_COMPARABLE_CONTEXT" || states.includes("COMPARABLE_PASSED")
          ? comparableDimensions.filter(row => row.accepted || row.excluded).map(row => row.ref) : [])],
      maturity, maturity_score: maturityScore, target_condition_validation_level: validation, target_validation_score: validationScore,
      validation_requirement_level: requirement, validation_requirement_score: requirementScore,
      validation_conditions: validationConditions, tests: testTrace, uncertainty: uncertaintyTrace, uncertainty_minimum: minimum.trace,
      no_material_uncertainty_proven: absenceProven, contradicted, score: componentMinimum.result, minimum: componentMinimum.trace };
  });
  const gate = inputs.requirement === "REQUIRED";
  const conflict = reasons.has("UNRESOLVED_SCORING_CONFLICT") || inconsistent;
  const completenessConditions = {
    capability_set_complete: capsComplete && required.length > 0,
    component_set_complete: compsComplete && selected.length > 0,
    all_critical_material_capabilities_covered: coveredAll,
    selected_bindings_defined: !selectionUnknown && selected.length > 0,
    main_technical_interaction_logic_defined: inputs.approach === true && selected.length > 0,
    success_criterion_per_required_capability_defined: criteriaComplete && allCriteriaDefined && inputs.defined === true && selected.length > 0,
  };
  const branchComplete = Object.values(completenessConditions).every(Boolean);
  if (!branchComplete) reasons.add("F3_REQUIRED_BRANCH_INCOMPLETE");
  const overall = evaluateStrictScoreMinimum(budget, gate && branchComplete && !conflict ? "COMPLETE" : "UNKNOWN",
    resultComponents.map(item => item.score));
  const producers = {
    "F3_CAPABILITY_COMPLETENESS_v2.0": branchComplete ? "COMPLETE" : null,
    "F3_COMPARABILITY_v2.0": resultComponents.map(item => item.comparability),
    "F3_CONSISTENCY_v2.0": resultComponents.map(item => item.contradicted ? null : "CONSISTENT"),
    "F3_PATTERN_MATURITY_v2.0": resultComponents.map(item => item.maturity_score),
    [targetRule]: resultComponents.map(item => item.target_condition_validation_level),
    [requirementRule]: resultComponents.map(item => item.validation_requirement_level),
    "F3_TARGET_VALIDATION_v2.0": resultComponents.map(item => item.target_validation_score),
    "F3_VALIDATION_REQUIREMENT_v2.0": resultComponents.map(item => item.validation_requirement_score),
    "F3_COMPONENT_MIN_v2.0": resultComponents.map(item => item.score),
    "F3_SOLUTION_MIN_v2.0": overall.result,
  };
  const manifest = config.rules.filter(rule => rule.id.startsWith("F3_") || rule.id.startsWith("DERIVE_F3_"))
    .flatMap(rule => rule.bindings.map(binding => {
      const producer = binding.name === "target_condition_validation_level" ? targetRule
        : binding.name === "validation_requirement_level" ? requirementRule : null;
      return { rule_id: rule.id, selector: binding.name, source_pointer: binding.sourcePath, type: binding.type,
        producer_refs: producer ? ["#/derivations/rules/" + producer] : binding.producerRefs, spec_refs: binding.specRefs };
    }));
  const result = {
    context_ref: context.ref, config_sha256: config.packageIdentity.configSha256,
    producers: Object.entries(producers).map(([rule_id, value]) => {
      const rule = config.rules.find(rule => rule.id === rule_id);
      if (!rule) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing registered F3 producer.");
      return { rule_id, rule_version: "2.0", source_pointer: rule.sourcePath, value };
    }),
    consumer_manifest: manifest,
    consumer_bindings: { gate_required: gate ? "TRUE" : inputs.requirement === "CONFIRMED_NOT_REQUIRED" ? "FALSE" : "UNKNOWN",
      solution_approach_defined: inputs.approach === true ? true : inputs.approach === false ? false : null,
      technical_success_criteria_defined: inputs.defined === true ? true : inputs.defined === false ? false : null,
      capability_completeness_unproven: !branchComplete, required_branch_complete: branchComplete, completeness_conditions: completenessConditions,
      affecting_conflict: conflict, included_component_scores: resultComponents.map(item => item.score), components: resultComponents },
    dependency_closure: [...closure.values()].sort((left, right) => codePointOrder(refKey(left), refKey(right))),
    trace: { inputs: inputs.traces, assertions, selected_components: selected.map(({ item }) => item.ref),
      used_stage_refs: [...resultComponents.flatMap(item => item.stage_refs),
        ...[capabilities, components, criteria, uncertainties].flatMap(item => item ? [item.ref] : [])],
      blocker_subjects: allCaps.map(item => {
        const qualified = eligible(item, business) && sameRef(item.value.scope_ref, context.scope_ref)
          && sameRef(item.value.hypothesis_ref, context.hypothesis_ref);
        const tests = resultComponents.flatMap(component => component.tests.filter(test => sameRef(test.capability_ref, item.ref))
          .map(test => ({ ...test, contradicted: component.contradicted })));
        return { ref: item.ref, criticality: qualified ? item.value.criticality : "UNKNOWN", qualified, tests };
      }),
      excluded_components: allComps.filter(item => !selected.some(selected => sameRef(selected.item.ref, item.ref))).map(item => item.ref),
      overall: overall.trace },
    reasons: [...reasons].sort(codePointOrder),
  };
  budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(result), "utf8"));
  return immutable(result);
}

export function verifyF3Derived(result: ReturnType<typeof evaluateF3Kernel>, identity: Readonly<{ input_snapshot_ref: TypedRef<"InputSnapshot">; input_snapshot_sha256: string;
  assessment_time: string; evaluation_stage: string }>, candidate: unknown): boolean {
  try {
    const value: unknown = captureInputData(candidate).captured;
    if (!plain(value) || !Array.isArray(value.dependency_closure) || !value.dependency_closure.every(anyRef)
      || !distinct(value.dependency_closure) || result.consumer_bindings.affecting_conflict) return false;
    const output = result.producers.find(item => item.rule_id === value.rule_id);
    if (!output || output.value === null || Array.isArray(output.value) && !output.value.some(item => item !== null)) return false;
    return captureInputData(value.value).sha256 === captureInputData(output.value).sha256
      && f1ValueHash(value) === f1ValueHash({ ...identity, rule_id: output.rule_id, rule_version: output.rule_version,
        config_sha256: result.config_sha256, context_ref: result.context_ref, value: output.value,
        dependency_closure: result.dependency_closure });
  } catch (error) {
    if (error instanceof TypeError) return false;
    throw error;
  }
}
