
import { EvaluationBudget, KernelFailure, evaluateStrictScoreMinimum } from "./arithmetic";
import type { AuthorityRecord } from "./authority";
import { anyRef, captureInputData, codePointOrder, plain, refKey, sameRef, type TypedRef } from "./input-data";
import { at, immutable, record } from "./model";
import { isExactDecimal } from "./numeric";
import { coreDomains, f4Constraints, f4Reviews, type F4Review } from "./f4-inputs";
import { type F1CheckRecord, type F1CauseCheck, type F1Context, type F1Record } from "./f1-kernel";
import type { ValidatedRuntimeConfig } from "./validator";

const prefix = "#/criteria/F4/rules/";
const domainRule = "F4_DOMAIN_REVIEW_v2.0";
const completenessRule = "F4_DOMAIN_COMPLETENESS_v2.0";
const effectRule = "F4_CONSTRAINT_EFFECT_v2.0";
const pathRule = "F4_COMPLIANT_PATH_v2.0";
const noMaterialRule = "F4_COMPLETE_REVIEW_NO_MATERIAL_CONSTRAINT_v2.0";
const minimumRule = "F4_CONSTRAINTS_MIN_v2.0";
const prohibited = "TARGET_CHANGE_PROHIBITED";
const distinct = (refs: readonly TypedRef[]) => new Set(refs.map(refKey)).size === refs.length;
type Domain = Parameters<F1CheckRecord>[1];
type ResolveSource = (pointer: TypedRef<"AuthoritativeSource">, domain: Domain) => AuthorityRecord<"AuthoritativeSource"> | null;

export function evaluateF4Kernel(config: ValidatedRuntimeConfig, context: F1Context,
  inputs: { reviews: unknown; constraints: unknown; constraints_present: boolean; traces: readonly unknown[];
    reasons: readonly string[]; fact_dependencies: readonly TypedRef[] },
  check: F1CheckRecord, checkCause: F1CauseCheck, resolveSource: ResolveSource, budget: EvaluationBudget) {
  const reasons = new Set(inputs.reasons);
  const closure = new Map<string, TypedRef>();
  const assertions: unknown[] = [];
  function capture(value: unknown) {
    budget.visit();
    if (anyRef(value)) { closure.set(refKey(value), value); return; }
    if (Array.isArray(value)) value.forEach(capture);
    else if (plain(value)) Object.values(value).forEach(capture);
  }
  capture([context.ref, context.hypothesis_ref, context.scope_ref, inputs.traces, inputs.fact_dependencies, inputs.reviews, inputs.constraints]);
  function evidence(item: F1Record, domain: Domain, exclusion = false) {
    const result = check(item, domain, exclusion, budget);
    capture(result.dependency_closure);
    result.reasons.forEach(reason => reasons.add(reason));
    assertions.push({ ref: item.ref, ...result });
    return result;
  }
  function source(pointer: TypedRef<"AuthoritativeSource">, domain: Domain) {
    const result = resolveSource(pointer, domain);
    if (result) capture(result.source_ref);
    else reasons.add("F4_COMPETENT_CURRENT_SOURCE_UNPROVEN");
    return result;
  }
  function definition(id: string) {
    const raw = at(config.capture.value, prefix + id + "/definition");
    if (!record(raw)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing F4 rule definition.");
    return raw;
  }
  const { mapping, resolution_aliases: aliases } = definition(effectRule);
  if (!record(mapping) || !record(aliases)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing F4 effect bindings.");
  const matchEffect = (mode: string, effect: string) => {
    return mode !== "UNKNOWN" && Object.hasOwn(aliases, mode) && aliases[mode] === effect;
  };
  const score = (effect: string | null) => {
    if (effect === null || mapping[effect] === null) return null;
    const raw = mapping[effect];
    if (!isExactDecimal(raw) || !/^[1-5]$/.test(raw.token)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Unbound F4 score.");
    return Number(raw.token);
  };
  const noMaterialScore = definition(noMaterialRule).true_outcome;
  if (!isExactDecimal(noMaterialScore) || noMaterialScore.token !== "5") throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Invalid F4 complete-review result.");

  const pathDefinition = definition(pathRule);
  const pathRows = pathDefinition.rows;
  if (!Array.isArray(pathRows) || pathDefinition.otherwise !== null) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Invalid F4 path decision table.");
  function selectPath(conditions: Readonly<Record<string, boolean | string | null>>) {
    for (const row of pathRows as readonly unknown[]) {
      budget.visit();
      if (!record(row) || !record(row.when) || row.when.op !== "eq" || !Array.isArray(row.when.args)
        || !record(row.when.args[0]) || typeof row.when.args[0].select !== "string"
        || typeof conditions[row.when.args[0].select] !== "boolean" || !record(row.when.args[1]) || row.when.args[1].literal !== true) {
        throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Unbound F4 path predicate.");
      }
      const branch = row.when.args[0].select;
      if (conditions[branch] !== true) continue;
      if (row.then === null) return { effect: null, branch };
      if (record(row.then)) {
        if (row.then.literal === prohibited) return { effect: prohibited, branch };
        if (typeof row.then.select === "string" && typeof conditions[row.then.select] === "string") {
          return { effect: conditions[row.then.select] as string, branch };
        }
      }
      throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Unbound F4 path effect.");
    }
    return { effect: null, branch: null };
  }

  const reviews = f4Reviews(inputs.reviews) ? inputs.reviews : null;
  const constraints = f4Constraints(inputs.constraints) ? inputs.constraints : null;
  const reviewList = reviews?.value.items ?? [];
  const constraintList = constraints?.value.items ?? [];
  const required = reviewList.some(item => item.value.domain_review_outcome === "CONSTRAINTS_IDENTIFIED");
  if (required && !inputs.constraints_present) reasons.add("F4_CONSTRAINT_COLLECTION_MISSING");
  const reviewsComplete = !!reviews && evidence(reviews, reviews.value.authority_domain).eligible
    && reviews.value.completeness === "COMPLETE" && distinct(reviewList.map(item => item.ref));
  const constraintCollectionQualified = !!constraints && evidence(constraints, constraints.value.authority_domain).eligible;
  const uniqueConstraints = distinct(constraintList.map(item => item.ref))
    && new Set(constraintList.map(item => item.value.constraint_id)).size === constraintList.length;
  const constraintsComplete = constraints
    ? constraintCollectionQualified && constraints.value.completeness === "COMPLETE" && uniqueConstraints
    : !required && !inputs.constraints_present;
  if (!reviewsComplete) reasons.add("F4_REVIEW_SET_INCOMPLETE");
  if (!constraintsComplete) reasons.add("F4_CONSTRAINT_SET_INCOMPLETE");
  const scopesMatch = (hypothesis: TypedRef<"Hypothesis">, scope: TypedRef<"AssessmentScope">) =>
    sameRef(hypothesis, context.hypothesis_ref) && sameRef(scope, context.scope_ref);
  const byDomain = new Map<string, F4Review[]>();
  for (const review of reviewList) {
    const domain = review.value.domain_id;
    const records = byDomain.get(domain) ?? [];
    records.push(review);
    byDomain.set(domain, records);
  }
  const coreComplete = Object.keys(coreDomains).every(key => byDomain.get(key)?.length === 1);
  if (!coreComplete) reasons.add("F4_CORE_DOMAIN_CARDINALITY");
  const byConstraint = new Map(constraintList.map(item => [refKey(item.ref), item]));
  const constraintsByDomain = new Map<string, typeof constraintList[number][]>();
  for (const item of constraintList) {
    const key = item.value.domain_id;
    const group = constraintsByDomain.get(key) ?? [];
    group.push(item);
    constraintsByDomain.set(key, group);
  }
  const reviewedConstraintRefs = new Set<string>();
  const domainResults = reviewList.map(item => {
    const v = item.value;
    const excluded = v.domain_applicability === "CONFIRMED_NOT_APPLICABLE";
    const qualification = evidence(item, v.authority_domain, excluded);
    const linkedConstraints = constraintsByDomain.get(v.domain_id) ?? [];
    const reviewedSources = v.sources_currentness.map(pointer => source(pointer, v.authority_domain));
    const additional = v.additional_domain;
    const core = Object.hasOwn(coreDomains, v.domain_id);
    const domainDefined = core
      ? !additional && coreDomains[v.domain_id as keyof typeof coreDomains] === v.authority_domain
      : !!additional && additional.confirmed_relevance === "TRUE" && additional.source_classes.length > 0
        && new Set(additional.source_classes).size === additional.source_classes.length
        && reviewedSources.every(source => !!source && additional.source_classes.includes(source.source_type));
    const obligations = new Set(v.relevant_obligations);
    const dispositions = v.review_items.map(review => {
      const r = review.value;
      const backed = r.candidate_evidence === "EVIDENCE_ATTACHED" || !!r.candidate_evidence_refs?.length;
      if (r.status === "CANDIDATE") return { ref: review.ref, status: r.status, qualified: !backed, backed };
      const checked = evidence(review, v.authority_domain);
      const dispositionSources = r.source_refs?.map(pointer => source(pointer, v.authority_domain)) ?? [];
      const links = distinct(r.constraint_refs) && r.constraint_refs.every(ref => {
        const linked = byConstraint.get(refKey(ref));
        return linked?.value.domain_id === v.domain_id && linked.value.concrete_obligation === r.obligation_id;
      });
      const admitted = r.status === "ADMITTED";
      const qualified = backed && r.candidate_evidence === "EVIDENCE_ATTACHED" && !!r.candidate_evidence_refs?.length
        && checked.eligible && !!r.disposition && links && dispositionSources.length > 0 && dispositionSources.every(Boolean)
        && (!admitted || r.constraint_refs.length > 0)
        && (!r.constraint_refs.length || obligations.has(r.obligation_id))
        && (r.status !== "REJECTED_AS_IRRELEVANT" || !r.constraint_refs.length);
      if (qualified && r.status !== "REJECTED_AS_IRRELEVANT") r.constraint_refs.forEach(ref => reviewedConstraintRefs.add(refKey(ref)));
      return { ref: review.ref, status: r.status, qualified, backed };
    });
    const disposedObligations = new Set<string>();
    const rejectedObligations = new Set<string>();
    const admittedObligations = new Set<string>();
    for (const [index, review] of v.review_items.entries()) {
      if (!dispositions[index].qualified || review.value.status === "CANDIDATE") continue;
      const obligation = review.value.obligation_id;
      disposedObligations.add(obligation);
      if (review.value.status === "REJECTED_AS_IRRELEVANT") rejectedObligations.add(obligation);
      if (review.value.constraint_refs.length) admittedObligations.add(obligation);
    }
    const dispositionConflict = [...rejectedObligations].some(obligation => admittedObligations.has(obligation));
    if (dispositionConflict) reasons.add("F4_REVIEW_DISPOSITION_CONFLICT");
    const dispositionsComplete = !dispositionConflict && distinct(v.review_items.map(item => item.ref))
      && dispositions.every(item => item.qualified);
    const obligationsReviewed = obligations.size === v.relevant_obligations.length
      && [...obligations].every(id => disposedObligations.has(id));
    const scopeQualified = scopesMatch(v.hypothesis_ref, v.reviewed_scope) && qualification.eligible
      && domainDefined && byDomain.get(v.domain_id)?.length === 1;
    const complete = scopeQualified && (excluded
      ? qualification.branch === "EXCLUSION_ELIGIBLE" && v.domain_review_outcome !== "CONSTRAINTS_IDENTIFIED"
        && !linkedConstraints.length && dispositionsComplete
      : v.domain_applicability === "APPLIES" && v.domain_review_completeness === "COMPLETE"
        && v.domain_review_outcome !== "UNKNOWN" && reviewedSources.length > 0 && reviewedSources.every(Boolean)
        && distinct(v.sources_currentness) && dispositionsComplete && obligationsReviewed
        && (v.domain_review_outcome !== "CONSTRAINTS_IDENTIFIED" || linkedConstraints.length > 0));
    if (!complete) reasons.add("F4_DOMAIN_REVIEW_UNPROVEN");
    return { ref: item.ref, domain_id: v.domain_id, declared_completeness: v.domain_review_completeness, scope_qualified: scopeQualified, applicability: v.domain_applicability,
      completeness: complete ? "COMPLETE" as const : null, outcome: v.domain_review_outcome, excluded, domain_defined: domainDefined,
      dispositions_complete: dispositionsComplete, disposition_conflict: dispositionConflict, dispositions };
  });

  const domainResultsById = new Map(domainResults.map(item => [item.domain_id, item]));
  const constraintResults = constraintList.map(item => {
    const v = item.value;
    const domain = byDomain.get(v.domain_id)?.[0];
    const domainResult = domainResultsById.get(v.domain_id);
    const qualified = evidence(item, v.authority_domain);
    const competentSource = source(v.competent_source, v.authority_domain);
    const applies = v.constraint_id === item.ref.id && v.mandatory === "TRUE" && v.applicability === "APPLIES"
      && scopesMatch(v.hypothesis_connection, v.subject_bounds) && qualified.eligible && !!competentSource
      && uniqueConstraints && constraintCollectionQualified && domainResult?.scope_qualified
      && domainResult.applicability === "APPLIES" && domain?.value.authority_domain === v.authority_domain;
    const cause = applies && item.proof ? checkCause(v.own_cause_ref, item.proof.proposition_ref, budget) : null;
    if (cause) {
      capture(cause.dependency_closure);
      cause.reasons.forEach(reason => reasons.add(reason));
    }
    const bound = applies && !!cause?.eligible && cause.owner === "F4";
    const foreign = qualified.eligible && !!cause?.eligible && cause.owner !== "F4" && cause.owner !== "UNKNOWN";
    const paths = foreign ? [] : v.compliant_path_review.paths;
    const pathResults = paths.map(path => {
      const p = path.value;
      const checked = evidence(path, v.authority_domain);
      const correctContext = p.authority_domain === v.authority_domain && scopesMatch(p.hypothesis_ref, p.scope_ref);
      const special = p.approval_kind !== null && p.approval_kind !== "ROUTINE_EXISTING_PROCEDURE" && p.approval_kind !== "UNKNOWN";
      const effectEvidence = (p.effect === "ACCOMMODATED_BY_CURRENT_DESIGN" && p.current_design_compliant === "TRUE")
        || (p.effect === "MINOR_ADAPTATION_REQUIRED" && !!p.minor_design_adaptation)
        || (p.effect === "MATERIAL_ADAPTATION_OR_SCOPE_LIMITATION" && !!p.material_internal_adaptation_or_scope_limitation && p.existing_authority === "TRUE")
        || (p.effect === "EXTERNAL_OR_NORMATIVE_CHANGE_REQUIRED" && special && !!p.legitimate_special_external_normative_or_mandate_path);
      const eligible = checked.eligible && correctContext && (special ? p.effect === "EXTERNAL_OR_NORMATIVE_CHANGE_REQUIRED" : p.approval_kind !== "UNKNOWN")
        && effectEvidence && matchEffect(p.resolution_mode, p.effect);
      return { ref: path.ref, path_context: p.path_context, preservation: p.hypothesis_preservation_status,
        effect: p.effect, eligible, conflict: checked.reasons.includes("UNRESOLVED_SCORING_CONFLICT"),
        affecting_preservation_unknown: p.hypothesis_preservation_status === "UNKNOWN" || !checked.eligible || !correctContext };
    });
    const preserving = pathResults.filter(path => path.preservation === "PRESERVES_ESSENTIAL_MEANING");
    const selectedRef = v.compliant_path_review.selected_path_ref;
    const selected = selectedRef ? preserving.find(path => sameRef(path.ref, selectedRef)) : undefined;
    const negative = foreign ? null : v.compliant_path_review.no_preserving_path;
    const negativeEvidence = negative ? evidence(negative, v.authority_domain) : null;
    const noPath = !!negative && !!negativeEvidence?.eligible && negative.value.authority_domain === v.authority_domain
      && scopesMatch(negative.value.hypothesis_ref, negative.value.scope_ref)
      && negative.value.review_completeness === "COMPLETE" && negative.value.no_preserving_compliant_path === "TRUE";
    const conflict = !distinct(paths.map(path => path.ref)) || pathResults.some(path => path.conflict)
      || !!negativeEvidence?.reasons.includes("UNRESOLVED_SCORING_CONFLICT") || noPath && preserving.length > 0;
    if (conflict) reasons.add("F4_CONSTRAINT_EVIDENCE_CONFLICT");
    const unknown = pathResults.some(path => path.affecting_preservation_unknown);
    const common = !selectedRef && preserving.length > 0 && preserving.every(path => path.eligible
      && path.effect === preserving[0].effect && path.path_context.design_id === preserving[0].path_context.design_id
      && path.path_context.design_version === preserving[0].path_context.design_version);
    const conditions = {
      affecting_preservation_unknown: unknown,
      selected_preserving_path_qualified: !!selected?.eligible,
      selected_path_effect: selected?.eligible ? selected.effect : null,
      all_admissible_paths_same_effect_context_preservation: common,
      common_effect: common ? preserving[0].effect : null,
      complete_internal_external_review_no_preserving_path: !selectedRef && noPath && !preserving.length,
    };
    const decision = bound && !conflict ? selectPath(conditions) : { effect: null, branch: null };
    let effect = decision.effect;
    if (unknown) reasons.add("F4_PATH_PRESERVATION_UNPROVEN");
    if (effect !== null && (effect !== v.effect || !matchEffect(v.resolution_mode, v.effect))) {
      reasons.add("F4_CONSTRAINT_EFFECT_OR_ALIAS_CONFLICT");
      effect = null;
    }
    const domainBound = !!domain && domain.value.authority_domain === v.authority_domain && domainResult?.scope_qualified
      && domainResult.applicability === "APPLIES" && reviewedConstraintRefs.has(refKey(item.ref)) && !!competentSource;
    if (!foreign && (effect === null || !domainBound)) reasons.add("F4_CONSTRAINT_EFFECT_UNPROVEN");
    const outcomeConflict = !!domainResult?.scope_qualified && effect !== null
      && (domainResult.excluded || domainBound && domainResult.outcome === "NO_MATERIAL_CONSTRAINT"
        && effect !== "ACCOMMODATED_BY_CURRENT_DESIGN");
    if (outcomeConflict) reasons.add("F4_DOMAIN_OUTCOME_CONFLICT");
    const prohibition = effect === prohibited;
    return { ref: item.ref, effect, score: score(effect), excluded_foreign_owner: foreign, domain_id: v.domain_id, domain_bound: !!domainBound, path_branch: decision.branch,
      path_conditions: conditions, paths: pathResults, cause, no_preserving_path_proven: prohibition,
      stage_refs: effect === null || foreign ? [] : [item.ref,
        ...(prohibition && negative ? [negative.ref] : selected?.eligible ? [selected.ref] : common ? preserving.map(path => path.ref) : [])],
      blocker_subject_qualified: !!applies && domainBound,
      blocker_review_ref: negative?.ref ?? null,
      blocker_review_complete: noPath && !conflict && !unknown,
      blocker_no_viable_alternative: noPath && preserving.length === 0 && !conflict && !unknown,
      blocker_viable_alternative: !!applies && !conflict && preserving.some(path => path.eligible),
      essential_hypothesis_affected: negativeEvidence?.eligible ? negative?.value.essential_hypothesis_affected ?? "UNKNOWN" : "UNKNOWN",
      local_evidence_conflict: conflict || outcomeConflict || !!domainResult?.disposition_conflict };
  });

  const affectingConflict = ["UNRESOLVED_SCORING_CONFLICT", "F4_DOMAIN_OUTCOME_CONFLICT", "F4_CONSTRAINT_EVIDENCE_CONFLICT",
    "F4_CONSTRAINT_EFFECT_OR_ALIAS_CONFLICT", "F4_REVIEW_DISPOSITION_CONFLICT"].some(reason => reasons.has(reason));
  const domainConditions = {
    all_core_entries_present: coreComplete,
    additional_relevant_domains_included: reviewsComplete && domainResults.every(item => item.domain_defined),
    applicability_known_or_explicitly_excluded: domainResults.every(item => item.scope_qualified
      && (item.applicability === "APPLIES" || item.excluded && item.completeness === "COMPLETE")),
    all_applicable_domains_complete: domainResults.every(item => item.excluded || item.completeness === "COMPLETE"),
    relevant_outcomes_known: domainResults.every(item => item.excluded || item.outcome !== "UNKNOWN"),
    backed_candidates_disposed: domainResults.every(item => item.dispositions_complete),
    no_affecting_conflict: !affectingConflict,
  };
  const domainComplete = Object.values(domainConditions).every(Boolean);
  const ownConstraints = constraintResults.filter(item => !item.excluded_foreign_owner);
  const constrainedDomains = new Set(ownConstraints.filter(item => item.domain_bound).map(item => item.domain_id));
  const outcomesReconciled = domainResults.every(item => item.outcome !== "CONSTRAINTS_IDENTIFIED" || constrainedDomains.has(item.domain_id));
  if (!outcomesReconciled) reasons.add("F4_IDENTIFIED_CONSTRAINT_NOT_RECONCILED");
  const complete = domainComplete && constraintsComplete && !affectingConflict && outcomesReconciled
    && ownConstraints.every(item => item.domain_bound);
  const scores = ownConstraints.map(item => item.domain_bound ? item.score : null);
  const allKnown = complete && scores.every(score => score !== null);
  const material = scores.some(score => score !== null && score < 5);
  const minimum = evaluateStrictScoreMinimum(budget, complete ? "COMPLETE" : "UNKNOWN", scores);
  const noMaterial = allKnown && !material;
  const producers = {
    [domainRule]: domainResults.map(item => item.completeness),
    [completenessRule]: domainComplete && !affectingConflict ? "COMPLETE" : null,
    [pathRule]: ownConstraints.map(item => item.effect),
    [effectRule]: ownConstraints.map(item => item.score),
    [noMaterialRule]: noMaterial ? Number(noMaterialScore.token) : null,
    [minimumRule]: minimum.result,
  };
  const linkedProducers: Record<string, string> = { effect: pathRule, all_applicable_constraint_scores: effectRule };
  const consumerManifest = config.rules.filter(rule => rule.sourcePath.startsWith(prefix.slice(1))).flatMap(rule =>
    rule.bindings.map(binding => ({
      rule_id: rule.id, selector: binding.name, source_pointer: binding.sourcePath, type: binding.type,
      producer_refs: linkedProducers[binding.name] ? [prefix + linkedProducers[binding.name]] : binding.producerRefs,
      spec_refs: binding.specRefs,
    })));
  const result = {
    context_ref: context.ref, config_sha256: config.packageIdentity.configSha256,
    producers: Object.entries(producers).map(([rule_id, value]) => {
      const rule = config.rules.find(rule => rule.id === rule_id && rule.sourcePath === prefix.slice(1) + rule_id);
      if (!rule) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing registered F4 producer.");
      return { rule_id, rule_version: "2.0", source_pointer: rule.sourcePath, value };
    }),
    consumer_manifest: consumerManifest,
    input_consumer_manifest: config.globalBindings.filter(binding => binding.sourcePath.startsWith("/criteria/F4/inputs/")),
    required_input_projection: { constraint_domain_reviews: { items: domainResults.map(item => ({
      ref: item.ref, domain_review_outcome: item.outcome,
    })) }, mandatory_constraints_required: required },
    consumer_bindings: {
      any_required_review_effect_preservation_unknown_or_conflict: !allKnown,
      complete_review_without_material_constraint: noMaterial,
      complete_review_with_material_constraints: allKnown && material,
      constraint_collection_required: required,
      domain_completeness: domainConditions,
      complete_review_conditions: {
        overall_review_complete: complete,
        all_relevant_domain_outcomes_known: domainConditions.relevant_outcomes_known,
        no_material_applicable_constraint: allKnown ? !material : null,
        no_affecting_conflict: !affectingConflict,
      },
      per_constraint: ownConstraints.map(item => ({ ref: item.ref, effect: item.effect, ...item.path_conditions })),
      all_applicable_constraint_scores: scores,
      prohibitions_proven: constraintResults.filter(item => item.no_preserving_path_proven
        && item.essential_hypothesis_affected === "TRUE" && !item.local_evidence_conflict).map(item => item.ref),
      affecting_conflict: affectingConflict,
    },
    dependency_closure: [...closure.values()].sort((a, b) => codePointOrder(refKey(a), refKey(b))),
    trace: { inputs: inputs.traces, assertions, domains: domainResults, constraints: constraintResults,
      used_stage_refs: [...domainResults.filter(row => row.scope_qualified).map(row => row.ref),
        ...constraintResults.flatMap(row => row.stage_refs)],
      domain_complete: domainComplete, constraints_complete: constraintsComplete, minimum: minimum.trace },
    reasons: [...reasons].sort(codePointOrder),
  };
  budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(result), "utf8"));
  return immutable(result);
}

export function verifyF4Derived(result: ReturnType<typeof evaluateF4Kernel>, identity: Readonly<{
  input_snapshot_ref: TypedRef<"InputSnapshot">; input_snapshot_sha256: string; assessment_time: string; evaluation_stage: string;
}>, candidate: unknown): boolean {
  try {
    const value = captureInputData(candidate).captured;
    if (!plain(value) || !Array.isArray(value.dependency_closure) || !value.dependency_closure.every(anyRef)
      || !distinct(value.dependency_closure) || result.consumer_bindings.affecting_conflict) return false;
    const output = result.producers.find(item => item.rule_id === value.rule_id);
    if (!output || output.value === null || Array.isArray(output.value) && !output.value.some(item => item !== null)) return false;
    return captureInputData({ ...value, dependency_closure: [...value.dependency_closure].sort((a, b) => codePointOrder(refKey(a), refKey(b))) }).sha256
      === captureInputData({ ...identity, rule_id: output.rule_id, rule_version: output.rule_version,
        config_sha256: result.config_sha256, context_ref: result.context_ref, value: output.value,
        dependency_closure: result.dependency_closure }).sha256;
  } catch (error) {
    if (error instanceof TypeError) return false;
    throw error;
  }
}
