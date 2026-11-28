import { EvaluationBudget, KernelFailure, evaluateStrictScoreMinimum } from "./arithmetic";
import { anyRef, captureInputData, codePointOrder, plain, refKey, sameRef, type TypedRef } from "./input-data";
import { at, immutable, record } from "./model";
import { isExactDecimal } from "./numeric";
import { f2Architecture, f2Paths, f2Requirements } from "./f2-inputs";
import { f1ValueHash, type F1CheckRecord, type F1CauseCheck, type F1Context, type F1Record } from "./f1-kernel";
import type { ValidatedRuntimeConfig } from "./validator";

const domain = "integration_interface_system";
const components = ["INTERFACE", "FORMAT", "ADAPTER", "RELIABILITY"] as const;
const prefix = "#/criteria/F2/rules/";
const derive = "#/derivations/rules/DERIVE_F2_TOPOLOGY_v2.0";
const key = refKey;

function unique(refs: readonly TypedRef[]) {
  return new Set(refs.map(key)).size === refs.length;
}
function sameSet(left: readonly TypedRef[], right: readonly TypedRef[]) {
  const rightKeys = new Set(right.map(key));
  return unique(left) && unique(right) && left.length === right.length && left.every(ref => rightKeys.has(key(ref)));
}

export function evaluateF2Kernel(config: ValidatedRuntimeConfig, context: F1Context,
  inputs: { requirement: unknown; required: unknown; paths: unknown; architecture: unknown; traces: readonly unknown[]; reasons: readonly string[] },
  check: F1CheckRecord, checkCause: F1CauseCheck, budget: EvaluationBudget) {
  const reasons = new Set(inputs.reasons);
  const checkedRecords: { ref: TypedRef; result: ReturnType<F1CheckRecord> }[] = [];
  const closure = new Map<string, TypedRef>();
  function capture(value: unknown) {
    budget.visit();
    if (anyRef(value)) { closure.set(key(value), value); return; }
    if (Array.isArray(value)) value.forEach(capture);
    else if (plain(value)) Object.values(value).forEach(capture);
  }
  capture([context.ref, context.scope_ref, context.hypothesis_ref, inputs.traces]);
  const eligible = (item: F1Record, subjectDomain: Parameters<F1CheckRecord>[1] = domain) => {
    const result = check(item, subjectDomain, false, budget);
    capture([item.ref, result.dependency_closure]);
    checkedRecords.push({ ref: item.ref, result });
    result.reasons.forEach(reason => reasons.add(reason));
    return result.eligible;
  };
  function definition(ref: string) {
    const value = at(config.capture.value, ref + "/definition");
    if (!record(value)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing F2 definition.");
    return value;
  }
  function score(rule: string, level: string): number | null {
    const mapping = definition(prefix + rule).mapping;
    if (!record(mapping) || !Object.hasOwn(mapping, level)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Unbound F2 enum.");
    const result = mapping[level];
    if (result === null) return null;
    if (!isExactDecimal(result) || !/^[1-5]$/.test(result.token)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Invalid F2 score.");
    return Number(result.token);
  }
  const required = f2Requirements(inputs.required) ? inputs.required : null;
  const paths = f2Paths(inputs.paths) ? inputs.paths : null;
  const arch = f2Architecture(inputs.architecture) ? inputs.architecture : null;
  const requiredOK = !!required && eligible(required, "business_requirement_scope_criticality")
    && required.value.completeness === "COMPLETE" && required.value.items.length > 0 && unique(required.value.items.map(i => i.ref));
  const pathsOK = !!paths && eligible(paths) && paths.value.completeness === "COMPLETE" && unique(paths.value.items.map(i => i.ref));
  const architecture = arch?.value.items[0];
  const archOK = !!arch && eligible(arch) && arch.value.completeness === "COMPLETE"
    && arch.value.items.length === 1 && !!architecture && eligible(architecture)
    && sameRef(architecture.value.scope_ref, context.scope_ref) && sameRef(architecture.value.hypothesis_ref, context.hypothesis_ref);

  const interactions = required?.value.items ?? [];
  const qualified = interactions.map(item => ({ item, eligible: eligible(item, "business_requirement_scope_criticality") }));
  const included = qualified.filter(({ item, eligible }) => eligible && ["CRITICAL", "MATERIAL"].includes(item.value.criticality)).map(x => x.item);
  const unknownCriticality = qualified.some(({ item, eligible }) => !eligible || item.value.criticality === "UNKNOWN");
  const pathList = paths?.value.items ?? [];
  const byPath = new Map(pathList.map(path => [key(path.ref), path]));
  const byInteraction = new Set(interactions.map(item => key(item.ref)));
  const selectedPaths = pathList.filter(path => path.value.selection);
  const listed = architecture?.value.effective_path_refs ?? [];
  const pathsCoherent = pathList.every(path => byInteraction.has(key(path.value.interaction_ref)))
    && sameSet(listed, selectedPaths.map(path => path.ref));
  const inputsComplete = requiredOK && pathsOK && archOK && pathsCoherent && !!architecture
    && sameSet(architecture.value.interaction_refs, included.map(item => item.ref))
    && unique(architecture.value.reviews.map(review => review.value.interaction_ref))
    && architecture.value.reviews.every(review => byInteraction.has(key(review.value.interaction_ref)));
  if (!inputsComplete) reasons.add("INCOMPLETE_F2_INPUTS");
  if (unknownCriticality) reasons.add("UNKNOWN_INTERACTION_CRITICALITY");
  if (inputs.requirement === "REQUIRED" && included.length === 0) reasons.add("NO_INCLUDED_INTERACTIONS");
  const pathSelection: (TypedRef | null)[] = [];
  let inconsistent = false;
  const interactionTrace = included.map(interaction => {
    budget.visit();
    const localReasons: string[] = [];
    const selected = selectedPaths.filter(path => sameRef(path.value.interaction_ref, interaction.ref));
    const path = selected.length === 1 && eligible(selected[0]) ? selected[0] : null;
    if (!selected.length) localReasons.push("TECHNICAL_PATH_NOT_SELECTED");
    if (selected.length > 1) localReasons.push("MULTIPLE_TECHNICAL_PATHS_SELECTED");
    const p = path?.value;
    const membersOK = !p || unique(p.joint_required_member_refs) && p.joint_required_member_refs.every(pointer => {
      const member = byPath.get(key(pointer));
      return !!member && !member.value.selection && sameRef(member.value.interaction_ref, interaction.ref)
        && !member.value.joint_required_member_refs.length && eligible(member)
        && member.value.technical_mechanism_status === "AVAILABLE" && member.value.viability === "TRUE";
    });
    if (!membersOK) localReasons.push("INVALID_JOINT_REQUIRED_COMBINATION");
    pathSelection.push(path && membersOK && inputsComplete ? path.ref : null);
    const facts = p ? [p.interface_standardization_level, p.format_compatibility_level, p.adapter_complexity_level, p.exchange_reliability_level] : [];
    const componentScores = components.map((component, index) => {
      const fact = facts[index];
      return fact && eligible(fact) ? score("F2_" + component + "_v2.0", fact.value) : null;
    });
    const pathMin = evaluateStrictScoreMinimum(budget, "COMPLETE", componentScores);
    const contradicts = p?.viability === "TRUE" && (p.technical_mechanism_status === "CONFIRMED_UNAVAILABLE"
      || facts.some(fact => fact && ["NO_VIABLE_ADAPTER", "INCOMPATIBLE", "CONFIRMED_INADEQUATE"].includes(fact.value) && eligible(fact)))
      || !!p && p.service !== "UNKNOWN" && (p.role === "DEGRADED_PATH") !== (p.service === "DEGRADED");
    if (contradicts) { inconsistent = true; localReasons.push("INCONSISTENT_PATH_STATE"); }

    const review = architecture?.value.reviews.find(review => sameRef(review.value.interaction_ref, interaction.ref));
    const reviewInScope = !!review && eligible(review) && sameRef(review.value.scope_ref, context.scope_ref)
      && review.value.preserves_current_hypothesis_scope === "TRUE";
    const reviewOK = reviewInScope && review.value.completeness === "COMPLETE"
      && review.value.reviewed_classes.length > 0 && review.value.inclusion_exclusion_rationales.length > 0
      && review.value.evidence_dispositions.length > 0
      && unique(review.value.admissible_options.map(option => option.path_ref))
      && review.value.admissible_options.every(option => {
        const candidate = byPath.get(key(option.path_ref));
        return !!candidate && sameRef(candidate.value.interaction_ref, interaction.ref) && eligible(candidate)
          && candidate.value.service === option.service && candidate.value.viability === option.viability;
      });
    const certified = (claim: F1Record | undefined) => !!claim && eligible(claim) && claim.value === "TRUE";
    const options = review?.value.admissible_options ?? [];
    const excludes = (service: "FULL" | "DEGRADED") => !options.some(option => option.service === service
      && option.viability !== "FALSE" && option.preserves_scope !== "FALSE")
      && !pathList.some(candidate => sameRef(candidate.value.interaction_ref, interaction.ref) && candidate.value.service === service
        && candidate.value.viability !== "FALSE" && eligible(candidate));
    const noFull = reviewOK && certified(review?.value.no_viable_full_path) && excludes("FULL");
    const noDegraded = reviewOK && certified(review?.value.no_viable_degraded_path) && excludes("DEGRADED");
    const noSubstitute = reviewOK && certified(review?.value.no_viable_substitute)
      && !options.some(option => option.service === "FULL" && option.viability !== "FALSE" && option.preserves_scope !== "FALSE");
    const available = p?.viability === "TRUE" && p.technical_mechanism_status === "AVAILABLE";
    const branchEligible = inputsComplete && !unknownCriticality && !contradicts && selected.length <= 1 && membersOK
      && (selected.length === 0 || p && p.viability !== "UNKNOWN" && p.service !== "UNKNOWN"
        && p.technical_mechanism_status !== "UNKNOWN");
    const degraded = available && p?.service === "DEGRADED" && interaction.value.criticality === "MATERIAL";
    const criticalNoMechanism = interaction.value.criticality === "CRITICAL" && noFull && noSubstitute;
    const causeRef = inputs.requirement === "REQUIRED" && branchEligible && (degraded ? p.degradation_cause_ref
      : !(available && p?.service === "FULL") && criticalNoMechanism ? review?.value.own_cause_ref : null);
    const cause = causeRef && interaction.proof ? checkCause(causeRef, interaction.proof.proposition_ref, budget) : null;
    const blockerCauseRef = inputs.requirement === "REQUIRED" && criticalNoMechanism ? review?.value.own_cause_ref : null;
    const blockerCause = blockerCauseRef && interaction.proof
      ? cause && causeRef && sameRef(blockerCauseRef, causeRef) ? cause : checkCause(blockerCauseRef, interaction.proof.proposition_ref, budget)
      : null;
    if (cause) { capture(cause.dependency_closure); cause.reasons.forEach(reason => reasons.add(reason)); }
    let result: number | null = null;
    let rule = "F2_PATH_SELECTION_v2.0";
    if (branchEligible) {
      if (available && p?.service === "FULL") {
        rule = "F2_PATH_MIN_v2.0";
        result = pathMin.result;
      } else if (degraded) {
        rule = "F2_MATERIAL_DEGRADED_PATH_v2.0";
        const cap = at(config.capture.value, prefix + rule + "/definition/rows/1/then/args/1/literal");
        if (!isExactDecimal(cap)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing F2 degraded cap.");
        if (pathMin.result !== null && cause?.eligible && cause.owner && cause.owner !== "UNKNOWN") {
          result = cause.owner === "F2" ? Math.min(pathMin.result, Number(cap.token)) : pathMin.result;
        }
      } else if (criticalNoMechanism && cause?.eligible && cause.owner === "F2") {
        rule = "F2_CRITICAL_NO_MECHANISM_v2.0";
        const outcome = definition(prefix + rule).true_outcome;
        if (!isExactDecimal(outcome)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing critical F2 outcome.");
        result = Number(outcome.token);
      } else if (interaction.value.criticality === "MATERIAL" && noFull && noDegraded) {
        localReasons.push("INCONSISTENT_INTERACTION_CRITICALITY");
      }
    }
    if (result === null) localReasons.push("MANDATORY_INTERACTION_UNKNOWN");
    localReasons.forEach(reason => reasons.add(reason));
    return { interaction, selected_path: path, component_scores: componentScores, path_minimum: pathMin.trace,
      stage_refs: [interaction.ref, ...(path && rule !== "F2_CRITICAL_NO_MECHANISM_v2.0"
        ? [path.ref, ...path.value.joint_required_member_refs, ...facts.flatMap(fact => fact ? [fact.ref] : [])] : []),
        ...(review && rule === "F2_CRITICAL_NO_MECHANISM_v2.0" ? [review.ref, ...review.value.admissible_options.map(option => option.path_ref),
          ...[review.value.no_viable_full_path, review.value.no_viable_substitute].flatMap(item => item ? [item.ref] : [])] : [])],
      selected_path_bindings: p ? { service: p.service, viability: p.viability, technical_mechanism_status: p.technical_mechanism_status,
        degradation_owner: cause?.eligible ? cause.owner : null } : null,
      cause, review, no_viable_full_path: noFull, no_viable_degraded_path: noDegraded, no_viable_substitute: noSubstitute,
      full_path_review_complete: reviewOK,
      blocker_cause: blockerCause,
      blocker_local_conflict: contradicts,
      preserving_full_path_proven: (available && p?.service === "FULL") || (reviewInScope && options.some(option => {
        const candidate = byPath.get(key(option.path_ref));
        return option.service === "FULL" && option.viability === "TRUE" && option.preserves_scope === "TRUE"
          && !!candidate && eligible(candidate) && sameRef(candidate.value.interaction_ref, interaction.ref)
          && candidate.value.service === "FULL" && candidate.value.viability === "TRUE"
          && candidate.value.technical_mechanism_status === "AVAILABLE";
      })),
      rule_id: rule, result, reasons: localReasons };
  });

  const topo = architecture?.value.topology;
  let topology: string | null = null;
  const selectors: Record<string, boolean> = {};
  if (inputsComplete && !unknownCriticality && topo && eligible(topo) && included.length > 0) {
    const t = topo.value;
    const complex = [t.transactional_consistency, t.cross_failure_coordination, t.central_orchestration, t.cycle];
    const noComplex = complex.every(value => value === "FALSE");
    const independent = sameSet(t.independent_interaction_refs, included.map(item => item.ref));
    Object.assign(selectors, {
      unmanageable_in_scope_confirmed: t.unmanageable_in_scope_confirmed === "TRUE",
      score_relevant_driver_or_viability_unknown: [...complex, t.architecture_viable, t.bounded_coordination_driver, t.unmanageable_in_scope_confirmed].includes("UNKNOWN"),
      complex_driver_present: complex.includes("TRUE"), architecture_viable: t.architecture_viable === "TRUE",
      bounded_coordination_driver: t.bounded_coordination_driver === "TRUE", no_complex_driver_confirmed: noComplex,
      multiple_independent_interactions: independent && included.length > 1,
      one_independent_interaction: independent && included.length === 1,
      no_coordination_drivers_confirmed: noComplex && t.bounded_coordination_driver === "FALSE",
      no_coordination_confirmed: noComplex && t.bounded_coordination_driver === "FALSE",
    });
    const rows = definition(derive).rows;
    if (!Array.isArray(rows)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing bound F2 topology rows.");
    for (const row of rows) {
      budget.visit();
      if (!record(row) || !record(row.when) || !Array.isArray(row.when.args)) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Malformed topology row.");
      const terms = row.when.op === "and" ? row.when.args : [row.when];
      const names = terms.map(term => {
        if (!record(term) || term.op !== "eq" || !Array.isArray(term.args) || !record(term.args[0]) || typeof term.args[0].select !== "string"
          || !Object.hasOwn(selectors, term.args[0].select) || !record(term.args[1]) || term.args[1].literal !== true) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Unbound topology condition.");
        return term.args[0].select;
      });
      if (names.every(name => selectors[name])) {
        if (record(row.then) && typeof row.then.literal === "string") topology = row.then.literal;
        break;
      }
    }
  }
  const topologyScore = topology === null ? null : score("F2_TOPOLOGY_v2.0", topology);
  const scores = interactionTrace.map(item => item.result);
  const conflict = reasons.has("UNRESOLVED_SCORING_CONFLICT");
  const requiredGate = inputs.requirement === "REQUIRED";
  const overall = evaluateStrictScoreMinimum(budget, inputsComplete && requiredGate && !unknownCriticality && !inconsistent && !conflict
    && scores.length > 0 ? "COMPLETE" : "UNKNOWN", [...scores, topologyScore]);
  const producers = {
    "F2_PATH_SELECTION_v2.0": pathSelection,
    "F2_INTERFACE_v2.0": interactionTrace.map(item => item.component_scores[0]),
    "F2_FORMAT_v2.0": interactionTrace.map(item => item.component_scores[1]),
    "F2_ADAPTER_v2.0": interactionTrace.map(item => item.component_scores[2]),
    "F2_RELIABILITY_v2.0": interactionTrace.map(item => item.component_scores[3]),
    "F2_PATH_MIN_v2.0": interactionTrace.map(item => item.path_minimum.result),
    "F2_CRITICAL_NO_MECHANISM_v2.0": interactionTrace.map(item => item.rule_id === "F2_CRITICAL_NO_MECHANISM_v2.0" ? item.result : null),
    "F2_MATERIAL_DEGRADED_PATH_v2.0": interactionTrace.map(item => item.rule_id === "F2_MATERIAL_DEGRADED_PATH_v2.0" ? item.result : null),
    "DERIVE_F2_TOPOLOGY_v2.0": topology,
    "F2_TOPOLOGY_v2.0": topologyScore,
    "F2_INTERACTIONS_MIN_v2.0": overall.result,
  };
  const consumerManifest = config.rules.filter(rule => rule.id.startsWith("F2_") || rule.id === "DERIVE_F2_TOPOLOGY_v2.0")
    .flatMap(rule => rule.bindings.map(binding => ({ rule_id: rule.id, selector: binding.name, source_pointer: binding.sourcePath,
      producer_refs: binding.name === "integration_topology_complexity" ? [derive] : binding.producerRefs,
      spec_refs: binding.specRefs, type: binding.type })));
  const result = { config_sha256: config.packageIdentity.configSha256, context_ref: context.ref,
    producers: Object.entries(producers).map(([rule_id, value]) => {
      const rule = config.rules.find(rule => rule.id === rule_id);
      if (!rule) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing F2 producer.");
      return { rule_id, rule_version: "2.0", source_pointer: rule.sourcePath, value };
    }),
    consumer_manifest: consumerManifest,
    consumer_bindings: { gate_required: requiredGate ? "TRUE" : inputs.requirement === "CONFIRMED_NOT_REQUIRED" ? "FALSE" : "UNKNOWN",
      incomplete_required_integrations: !inputsComplete || included.length === 0, unknown_criticality: unknownCriticality,
      inconsistent_path_state: inconsistent, affecting_conflict: conflict, included_interaction_scores: scores,
      integration_topology_complexity: topology, topology_score: topologyScore, interactions: interactionTrace, topology_conditions: selectors },
    dependency_closure: [...closure.values()].sort((a, b) => codePointOrder(key(a), key(b))),
    reasons: [...reasons].sort(codePointOrder), trace: { inputs: inputs.traces, assertions: checkedRecords,
      used_stage_refs: [...interactionTrace.flatMap(item => item.stage_refs), ...[required, paths, architecture, topo].flatMap(item => item ? [item.ref] : [])],
      included_interactions: included.map(item => item.ref), excluded_interactions: qualified.filter(x => x.eligible && x.item.value.criticality === "OPTIONAL").map(x => x.item.ref),
      unselected_paths: pathList.filter(path => !path.value.selection).map(path => path.ref), overall: overall.trace },
  };
  budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(result), "utf8"));
  return immutable(result);
}

export function verifyF2Derived(result: ReturnType<typeof evaluateF2Kernel>, identity: object, candidate: unknown): boolean {
  try {
    const value: unknown = captureInputData(candidate).captured;
    if (!plain(value) || !Array.isArray(value.dependency_closure) || !value.dependency_closure.every(anyRef)) return false;
    const output = result.producers.find(item => item.rule_id === value.rule_id);
    if (!output || output.value === null || output.value === "UNKNOWN"
      || Array.isArray(output.value) && !output.value.some(item => item !== null)
      || !sameSet(value.dependency_closure, result.dependency_closure)) return false;
    const expected = { ...identity, rule_id: output.rule_id, rule_version: output.rule_version,
      config_sha256: result.config_sha256, context_ref: result.context_ref, value: output.value,
      dependency_closure: result.dependency_closure };
    return f1ValueHash(value) === f1ValueHash(expected);
  } catch (error) {
    if (error instanceof TypeError) return false;
    throw error;
  }
}
