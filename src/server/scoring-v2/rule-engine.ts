import { createHash } from "node:crypto";
import { EvaluationBudget, KernelFailure, evaluateExactBinary } from "./arithmetic";
import { bindAssessmentV2, validFactValue } from "./binder";
import type { Truth } from "./confirmation-eligibility";
import type { GateOutcome } from "./gate-outcomes";
import { anyRef, codePointOrder, plain, refKey, sameRef, type TypedRef } from "./input-data";
import { captureBinary64, decimalRational, decodeDecimal, encodeDecimal, encodeRational } from "./numeric";
import { at, immutable } from "./model";
import { choose, invariant, items, mappedScore, need, output, score } from "./rule-execution";
import type { ValidatedRuntimeConfig } from "./validator";

const valueIds = ["V1", "V2", "V3", "V4", "V5"] as const;
const feasibilityIds = ["F1", "F2", "F3", "F4", "F5"] as const;
type ValueId = typeof valueIds[number];
type FeasibilityId = typeof feasibilityIds[number];
type Bound = Extract<ReturnType<typeof bindAssessmentV2>, { ok: true }>["bound"];
type EvidenceStage = Parameters<Bound["evaluateValueInputs"]>[1];
type Source = "registry" | "interview" | "document" | "system_data";

function collectRefs(data: unknown, budget: EvaluationBudget) {
  const result = new Map<string, TypedRef>();
  function visit(value: unknown) {
    budget.visit();
    if (anyRef(value)) { result.set(refKey(value), value); return; }
    if (Array.isArray(value)) value.forEach(visit);
    else if (plain(value)) Object.values(value).forEach(visit);
  }
  visit(data);
  return result;
}

function criterionProvenance(inputTraces: readonly unknown[], dependencies: readonly TypedRef[], trace: unknown, budget: EvaluationBudget) {
  const closure = [...new Map(dependencies.map(ref => [refKey(ref), ref])).values()]
    .sort((a, b) => codePointOrder(refKey(a), refKey(b)));
  const missing = new Set<string>();
  const rejected: { ref: TypedRef; reasons: readonly string[] }[] = [];
  const conflictRefs = new Map<string, TypedRef>();
  for (const entry of inputTraces) {
    budget.visit();
    if (!plain(entry) || typeof entry.descriptorRef !== "string") continue;
    if (Array.isArray(entry.reasons) && entry.reasons.includes("MISSING_REQUIRED_INPUT")) missing.add(entry.descriptorRef);
    if (Array.isArray(entry.outcomes)) for (const outcome of entry.outcomes) {
      budget.visit();
      if (plain(outcome) && anyRef(outcome.ref) && outcome.accepted === false && Array.isArray(outcome.reasons)) {
        rejected.push({ ref: outcome.ref, reasons: outcome.reasons.filter(reason => typeof reason === "string") });
      }
    }
    if (plain(entry.conflict) && Array.isArray(entry.conflict.dispositions)) for (const disposition of entry.conflict.dispositions) {
      if (plain(disposition) && anyRef(disposition.ref)) conflictRefs.set(refKey(disposition.ref), disposition.ref);
    }
  }
  return { missing_inputs: [...missing].sort(codePointOrder), rejected_input_refs: rejected,
    conflict_refs: [...conflictRefs.values()].sort((a, b) => codePointOrder(refKey(a), refKey(b))),
    dependency_closure: closure, dependency_closure_hash: resultHash(closure),
    trace_ref: { record_type: "ScoringTrace" as const, id: resultHash(trace), version: "1" } };
}

function sourceUsage(bound: Bound, refs: ReadonlyMap<string, TypedRef>) {
  const sources = new Set<Source>();
  const factConfirmations = new Set<string>();
  for (const fact of bound.snapshot.facts) {
    if (!plain(fact) || !anyRef(fact.ref) || !refs.has(refKey(fact.ref))) continue;
    if (anyRef(fact.confirmation_ref)) factConfirmations.add(refKey(fact.confirmation_ref));
    if (fact.source_type === "registry" || fact.source_type === "interview" || fact.source_type === "document" || fact.source_type === "system_data") {
      sources.add(fact.source_type);
    }
  }
  for (const pointer of refs.values()) {
    if (pointer.record_type === "AuthoritativeSource") {
      const source = bound.authority.lookup({ ...pointer, record_type: "AuthoritativeSource" });
      if (source) sources.add(source.source_type);
    } else if (pointer.record_type === "ConfirmationRecord" && !factConfirmations.has(refKey(pointer))) {
      const confirmation = bound.authority.lookup({ ...pointer, record_type: "ConfirmationRecord" });
      if (confirmation?.basis === "HUMAN_CONFIRMATION") sources.add("interview");
    }
  }
  return [...sources].sort(codePointOrder);
}

function ruleAt(config: ValidatedRuntimeConfig, path: string) {
  return config.rules.find(rule => rule.sourcePath === path.replace(/^#/, "")) ?? invariant("Missing registered rule " + path);
}

function root(config: ValidatedRuntimeConfig, criterion: ValueId | FeasibilityId) {
  const path = at(config.capture.value, "/criteria/" + criterion + "/root_rule_ref");
  return typeof path === "string" ? ruleAt(config, path) : invariant("Missing criterion root " + criterion);
}

function evaluateValue(config: ValidatedRuntimeConfig, bound: Bound, id: ValueId, stage: EvidenceStage, budget: EvaluationBudget) {
  const registered = root(config, id);
  const inputs = bound.evaluateValueInputs(id, stage, budget);
  const registeredRule = registered.ir;
  const mapped = inputs.value === null ? { value: null, pointer: null } : mappedScore(registeredRule, inputs.value, budget);
  const selected = inputs.selected?.descriptorRef;
  const useProducer = selected?.endsWith("/annual_labor_hours") || selected?.endsWith("/problem_proxy");
  const selectedTraces = useProducer ? inputs.producer?.inputs ?? [] : inputs.inputs.filter(item =>
    item.descriptorRef === selected || id === "V1" && inputs.reasons.includes("ZERO_OR_INACTIVE_PROCESS")
    || id === "V4" && typeof inputs.value === "string" && item.descriptorRef.includes("percent_cannot_be_determined"));
  const stageVerification = stage === "VERIFIED_SCORE" && inputs.verified_gate === true
    ? inputs.inputs.filter(item => item.descriptorRef.endsWith("/active_person_hours_confirmed")) : [];
  const refs = collectRefs([...selectedTraces, ...stageVerification].flatMap(item => item.selectedFactRefs), budget);
  const trace = { spec_refs: registered.specRefs, outcome_pointer: mapped.pointer, inputs };
  const provenance = criterionProvenance([...inputs.inputs, ...(inputs.producer?.inputs ?? [])], inputs.dependencies.refs, trace, budget);
  return { criterion_id: id, root_rule_id: registered.id, score: mapped.value, context_ref: inputs.contextRef,
    ...provenance, missing_inputs: [...new Set([...provenance.missing_inputs, ...inputs.missing_facts])].sort(codePointOrder),
    used_fact_refs: [...refs.values()], source_usage: sourceUsage(bound, refs), component_results: [],
    affecting_conflict: inputs.affectingConflict, reasons: inputs.reasons,
    result_origin: "RECALCULATED" as const, trace };
}

function requirementGate(config: ValidatedRuntimeConfig, bound: Bound, criterion: "F1" | "F2" | "F3", stage: EvidenceStage, budget: EvaluationBudget) {
  const path = "#/criteria/" + criterion + "/rules/" + criterion + "_REQUIREMENT_GATE_v2.0";
  const rule = ruleAt(config, path);
  const selector = rule.bindings[0];
  const descriptor = selector?.descriptorRefs.find(ref => ref.startsWith("#/criteria/" + criterion + "/inputs/"));
  if (!descriptor) return invariant("Missing requirement status descriptor " + path);
  const status = bound.evaluateFactInput(descriptor, stage, budget);
  const { selected, conditions } = choose(rule.ir, { [selector.name]: status.value }, budget);
  let kind: GateOutcome["kind"];
  let absence: ReturnType<Bound["evaluateAbsenceInputs"]> | null = null;
  if (selected.kind === "gate_absence_call") {
    absence = bound.evaluateAbsenceInputs(criterion, stage, budget);
    const absenceRule = ruleAt(config, selected.target);
    const mandatory = items(need(absenceRule.ir, "required_predicates")).map(item =>
      item.kind === "selector" ? item.binding.name : output(item));
    const confirmed = !absence.affecting_conflict && mandatory.length > 0
      && mandatory.every(name => typeof name === "string" && absence!.predicates[name] === "TRUE");
    const result = score(output(need(absenceRule.ir, confirmed ? "true_outcome" : "otherwise")));
    if (result !== 5 && result !== null) return invariant("Invalid lowered absence outcome " + path);
    kind = result === 5 ? selected.onValidatedFive : selected.onNull;
  } else if (selected.kind === "gate_outcome") {
    kind = selected.outcome;
  } else {
    return invariant("Expected a lowered requirement branch " + path);
  }
  return { kind, status, absence, conditions, rule_id: rule.id, pointer: selected.sourcePath };
}

function evaluateFeasibilityRoot(config: ValidatedRuntimeConfig, bound: Bound, id: FeasibilityId, stage: EvidenceStage,
  budget: EvaluationBudget, evidence: ReturnType<Bound["evaluateF1Inputs"] | Bound["evaluateF2Inputs"]
    | Bound["evaluateF3Inputs"] | Bound["evaluateF4Inputs"] | Bound["evaluateF5Inputs"]>) {
  const registered = root(config, id);
  const gate = id === "F1" || id === "F2" || id === "F3" ? requirementGate(config, bound, id, stage, budget) : null;
  const branch = choose(registered.ir, evidence.consumer_bindings, budget, gate?.kind);
  const node = branch.selected;
  let value: number | null;
  const target = node.kind === "call" ? node.target : node.sourcePath.endsWith("/otherwise_rule_ref") ? output(node) : null;
  if (typeof target === "string") {
    const producerRule = ruleAt(config, target);
    const producer = evidence.producers.find(item => ("ruleId" in item ? item.ruleId : item.rule_id) === producerRule.id);
    if (!producer) return invariant("Unbound rule result " + target);
    value = score(producer.value);
  } else {
    value = score(output(node));
  }
  const reasons = evidence.reasons.concat(gate?.status.reasons ?? [], gate?.absence?.inputs.flatMap(item => item.evidence.reasons) ?? []);
  const structuredTrace = "input_traces" in evidence.trace ? evidence.trace.input_traces : evidence.trace.inputs;
  const selectedRecords = gate?.kind === "ABSENCE_SCORE_5"
    ? [gate.status, ...(gate.absence?.inputs.map(item => item.evidence) ?? [])]
    : Array.isArray(structuredTrace) ? structuredTrace : [];
  const used = collectRefs(selectedRecords.flatMap(item => plain(item) && Array.isArray(item.selectedFactRefs) ? item.selectedFactRefs : []), budget);
  if (gate?.kind !== "ABSENCE_SCORE_5" && "used_dependency_closure" in evidence && value !== null) {
    for (const ptr of evidence.used_dependency_closure) if (ptr.record_type !== "ConfirmationRecord"
      || !bound.snapshot.facts.some(item => plain(item) && anyRef(item.confirmation_ref) && sameRef(item.confirmation_ref, ptr))) {
      used.set(refKey(ptr), ptr);
    }
  }
  if (gate?.kind !== "ABSENCE_SCORE_5" && "used_stage_refs" in evidence.trace) {
    const stageRefs = new Set(evidence.trace.used_stage_refs.map(refKey));
    for (const assertion of evidence.trace.assertions) {
      if (!plain(assertion) || !anyRef(assertion.ref) || !stageRefs.has(refKey(assertion.ref))) continue;
      const check = plain(assertion.result) ? assertion.result : assertion;
      if (check.eligible !== true || !Array.isArray(check.dependency_closure)) continue;
      for (const ptr of check.dependency_closure.filter(anyRef)) used.set(refKey(ptr), ptr);
    }
  }
  const trace = { spec_refs: registered.specRefs, outcome_pointer: node.sourcePath,
    conditions: branch.conditions, gate, component_producers: evidence.producers, evidence: evidence.trace,
    dependency_closure: evidence.dependency_closure };
  const gateTraces = gate ? [gate.status, ...(gate.absence?.inputs.map(item => item.evidence) ?? [])] : [];
  const gateRefs = [...collectRefs(gateTraces.flatMap(item => [...item.selectedFactRefs,
    ...item.outcomes.flatMap(outcome => "dependencies" in outcome && outcome.dependencies ? outcome.dependencies.refs : [])]), budget).values()];
  const provenance = criterionProvenance([...(Array.isArray(structuredTrace) ? structuredTrace : []), ...gateTraces],
    [...evidence.dependency_closure, ...gateRefs], trace, budget);
  return { criterion_id: id, root_rule_id: registered.id, score: value, context_ref: evidence.context_ref, ...provenance,
    used_fact_refs: [...used.values()].filter(ptr => ptr.record_type === "Fact"), source_usage: sourceUsage(bound, used),
    component_results: evidence.producers,
    affecting_conflict: evidence.consumer_bindings.affecting_conflict, result_origin: "RECALCULATED" as const,
    reasons: [...new Set(reasons)].sort(), trace };
}

function blockerOutcome(config: ValidatedRuntimeConfig, values: readonly Truth[], budget: EvaluationBudget) {
  const logic = ruleAt(config, "/blockers/rules/BLOCK_PREDICATE_LOGIC_v2.0");
  const branch = choose(logic.ir, { predicate_values: values }, budget);
  const status = output(branch.selected);
  if (status !== "CONFIRMED" && status !== "CONFIRMED_ABSENT" && status !== "UNKNOWN") return invariant("Invalid blocker outcome.");
  return { status, trace: { rule_id: logic.id, source_pointer: branch.selected.sourcePath, conditions: branch.conditions } };
}

type BlockerType = "EFFECT_NOT_MEASURABLE" | "CRITICAL_DATA_UNAVAILABLE" | "CRITICAL_INTEGRATION_UNAVAILABLE"
  | "NO_TECHNICALLY_VIABLE_APPROACH" | "MANDATORY_CONSTRAINT_PROHIBITS_CHANGE";
type HypothesisContext = { hypothesis_ref: TypedRef<"Hypothesis">; scope_ref: TypedRef<"AssessmentScope"> };
const proven = (value: unknown): Truth => value === true ? "TRUE" : "UNKNOWN";

type BlockerEvidence = { subject: unknown; cause: unknown; review: unknown; condition: unknown; conflicts?: unknown;
  reviewRef?: TypedRef | null };

function predicateEvidence(data: unknown, truth: Truth, budget: EvaluationBudget) {
  const evidence = new Map<string, TypedRef>();
  const reasons = new Set<string>();
  function visit(item: unknown) {
    budget.visit();
    if (anyRef(item)) {
      if (item.record_type === "Evidence") evidence.set(refKey(item), item);
      return;
    }
    if (Array.isArray(item)) item.forEach(visit);
    else if (plain(item)) for (const [key, value] of Object.entries(item)) {
      if (key === "reasons" && Array.isArray(value)) {
        for (const reason of value) if (typeof reason === "string") reasons.add(reason);
      } else visit(value);
    }
  }
  visit(data);
  if (truth === "UNKNOWN" && reasons.size === 0) reasons.add("INSUFFICIENT_EVIDENCE");
  return { evidence_refs: [...evidence.values()].sort((a, b) => codePointOrder(refKey(a), refKey(b))),
    reasons: [...reasons].sort(codePointOrder) };
}

function blocker(config: ValidatedRuntimeConfig, name: BlockerType, owner: FeasibilityId, subject: TypedRef,
  context: HypothesisContext, terms: Record<string, Truth>, qualifiedInputs: unknown, budget: EvaluationBudget,
  evidence: BlockerEvidence) {
  const rule = ruleAt(config, "/blockers/rules/BLOCK_" + name + "_v2.0");
  const type = "/blockers/types/" + name;
  const shared = at(config.capture.value, type + "/shared_predicate_refs");
  const additional = at(config.capture.value, type + "/additional_predicates");
  const subjectType = at(config.capture.value, type + "/subject_type");
  if (!Array.isArray(shared) || !Array.isArray(additional) || typeof subjectType !== "string"
    || at(config.capture.value, type + "/owner") !== owner) return invariant("Missing blocker bindings.");
  const predicates = [...shared, ...additional].map(name => {
    if (typeof name !== "string") return invariant("Invalid blocker binding.");
    const id = name.split("/").at(-1)!;
    if (!Object.hasOwn(terms, id)) return invariant("Unbound blocker predicate " + id);
    const truth = terms[id];
    let basis: unknown;
    switch (id) {
      case "subject_context_defined_applicable":
      case "data_required":
      case "data_critical":
      case "interaction_critical":
      case "capability_critical":
      case "constraint_applicable":
      case "constraint_mandatory":
      case "formal_decision_material_effect":
        basis = evidence.subject;
        break;
      case "own_atomic_cause_matches_owner":
        basis = evidence.cause;
        break;
      case "bounded_alternative_remediation_review_complete":
      case "no_viable_owner_local_preserving_alternative":
      case "no_viable_full_path":
        basis = evidence.review;
        break;
      case "no_affecting_conflicts":
        basis = [evidence.subject, evidence.cause, evidence.review, evidence.condition, evidence.conflicts];
        break;
      case "eligible_qualified_current_proposition_evidence":
        basis = [evidence.subject, evidence.cause, evidence.condition];
        break;
      default:
        basis = evidence.condition;
    }
    return { id, truth, ...predicateEvidence(basis, truth, budget) };
  });
  const outcome = blockerOutcome(config, predicates.map(item => item.truth), budget);
  const trace = { ...outcome.trace, spec_refs: rule.specRefs, qualified_inputs: qualifiedInputs };
  return { type: name, subject_type: subjectType, subject_ref: subject, owner,
    hypothesis_ref: context.hypothesis_ref, scope_ref: context.scope_ref, rule_id: rule.id, predicates,
    alternative_review_ref: evidence.reviewRef ?? null,
    trace_ref: { record_type: "ScoringTrace" as const, id: resultHash(trace), version: "1" },
    status: outcome.status, trace };
}

function otherBlockers(config: ValidatedRuntimeConfig, inputs: {
  F1: ReturnType<Bound["evaluateF1Inputs"]>; F2: ReturnType<Bound["evaluateF2Inputs"]>;
  F3: ReturnType<Bound["evaluateF3Inputs"]>; F4: ReturnType<Bound["evaluateF4Inputs"]>;
}, context: HypothesisContext, budget: EvaluationBudget) {
  const { F1, F2, F3, F4 } = inputs;
  function checksFor(assertions: readonly unknown[], refs: readonly (TypedRef | null | undefined)[]) {
    const keys = new Set(refs.filter(anyRef).map(refKey));
    return assertions.filter(item => plain(item) && anyRef(item.ref) && keys.has(refKey(item.ref)));
  }
  const f1 = F1.trace.blocker_subjects.map(subject => {
    const reviews = F1.trace.critical.filter(item => sameRef(item.group_ref, subject.ref));
    const item = reviews.length === 1 ? reviews[0] : undefined;
    const terms = item?.terms;
    const owner = terms?.[3] ?? "UNKNOWN";
    const associated = subject.applicable && !!item && reviews.length === 1;
    const scope = proven(subject.applicable);
    const critical = subject.applicable && subject.criticality === "NON_CRITICAL" ? "FALSE"
      : proven(subject.applicable && subject.criticality === "CRITICAL");
    return blocker(config, "CRITICAL_DATA_UNAVAILABLE", "F1", subject.ref, context, {
      subject_context_defined_applicable: scope, own_atomic_cause_matches_owner: owner,
      eligible_qualified_current_proposition_evidence: proven(associated && terms?.[2] === "TRUE" && owner === "TRUE"),
      no_affecting_conflicts: proven(associated && !F1.consumer_bindings.affecting_conflict),
      bounded_alternative_remediation_review_complete: terms?.[4] ?? "UNKNOWN",
      no_viable_owner_local_preserving_alternative: associated && item?.preserving_substitute_proven ? "FALSE" : terms?.[5] ?? "UNKNOWN",
      data_required: scope, data_critical: critical, own_resource_availability_failure: terms?.[2] ?? "UNKNOWN",
    }, item ?? null, budget, {
      subject: checksFor(F1.trace.assertions, [subject.ref]), cause: item?.cause,
      condition: checksFor(F1.trace.assertions, [item?.ref]),
      review: checksFor(F1.trace.assertions, [item?.review_ref]), reviewRef: item?.review_ref,
      conflicts: F1.consumer_bindings.affecting_conflict ? { reasons: ["UNRESOLVED_SCORING_CONFLICT"] } : null,
    });
  });
  const f2 = F2.consumer_bindings.interactions.map(item => {
    const cause = item.blocker_cause;
    const own = cause?.eligible && cause.owner === "F2";
    const viable = item.preserving_full_path_proven && !item.blocker_local_conflict;
    return blocker(config, "CRITICAL_INTEGRATION_UNAVAILABLE", "F2", item.interaction.ref, context, {
      subject_context_defined_applicable: proven(F2.consumer_bindings.gate_required === "TRUE"),
      own_atomic_cause_matches_owner: proven(own),
      eligible_qualified_current_proposition_evidence: proven(own && item.no_viable_full_path),
      no_affecting_conflicts: proven(!item.blocker_local_conflict && !F2.consumer_bindings.affecting_conflict),
      bounded_alternative_remediation_review_complete: proven(item.full_path_review_complete),
      no_viable_owner_local_preserving_alternative: viable ? "FALSE" : proven(item.no_viable_substitute),
      interaction_critical: item.interaction.value.criticality === "MATERIAL" ? "FALSE" : proven(item.interaction.value.criticality === "CRITICAL"),
      no_viable_full_path: viable ? "FALSE" : proven(item.no_viable_full_path),
      own_technical_mechanism_failure: proven(own && item.no_viable_full_path),
    }, item, budget, {
      subject: item.interaction.proof, cause, condition: [cause, item.review?.value.no_viable_full_path],
      review: [item.review, viable ? item.selected_path?.proof : null], reviewRef: item.review?.ref,
      conflicts: { reasons: item.reasons },
    });
  });
  const f3 = F3.trace.blocker_subjects.map(subject => {
    const reviews = F3.alternatives.filter(item => item.scoped && sameRef(item.review.value.subject_ref, subject.ref));
    const review = reviews.length === 1 ? reviews[0] : undefined;
    const failure = subject.tests.some(test => test.failureProven && !test.contradicted);
    return blocker(config, "NO_TECHNICALLY_VIABLE_APPROACH", "F3", subject.ref, context, {
      subject_context_defined_applicable: proven(subject.qualified), own_atomic_cause_matches_owner: proven(failure),
      eligible_qualified_current_proposition_evidence: proven(failure),
      no_affecting_conflicts: proven(!F3.consumer_bindings.affecting_conflict && !subject.tests.some(test => test.contradicted)),
      bounded_alternative_remediation_review_complete: proven(review?.complete),
      no_viable_owner_local_preserving_alternative: subject.qualified && review?.viable ? "FALSE" : proven(review?.no_viable),
      capability_critical: subject.criticality === "OPTIONAL" || subject.criticality === "MATERIAL" ? "FALSE" : proven(subject.criticality === "CRITICAL"),
      selected_approach_conclusively_nonviable: proven(failure),
    }, { subject, reviews }, budget, {
      subject: checksFor(F3.trace.assertions, [subject.ref]),
      cause: subject.tests.map(test => test.cause),
      condition: [subject.tests, checksFor(F3.trace.assertions, subject.tests.map(test => test.ref))],
      review, reviewRef: review?.review.ref,
      conflicts: F3.consumer_bindings.affecting_conflict ? { reasons: ["UNRESOLVED_SCORING_CONFLICT"] } : null,
    });
  });
  const f4 = F4.trace.constraints.map(item => {
    const qualified = item.blocker_subject_qualified;
    const own = item.cause?.eligible && item.cause.owner === "F4";
    return blocker(config, "MANDATORY_CONSTRAINT_PROHIBITS_CHANGE", "F4", item.ref, context, {
      subject_context_defined_applicable: proven(qualified), own_atomic_cause_matches_owner: proven(own),
      eligible_qualified_current_proposition_evidence: proven(qualified && own && item.blocker_review_complete),
      no_affecting_conflicts: proven(!item.local_evidence_conflict),
      bounded_alternative_remediation_review_complete: proven(item.blocker_review_complete),
      no_viable_owner_local_preserving_alternative: item.blocker_viable_alternative ? "FALSE" : proven(item.blocker_no_viable_alternative),
      constraint_applicable: proven(qualified), constraint_mandatory: proven(qualified),
      essential_hypothesis_affected: qualified ? item.essential_hypothesis_affected : "UNKNOWN",
    }, item, budget, {
      subject: checksFor(F4.trace.assertions, [item.ref]), cause: item.cause,
      condition: checksFor(F4.trace.assertions, [item.blocker_review_ref]),
      review: checksFor(F4.trace.assertions, [item.blocker_review_ref, ...item.paths.map(path => path.ref)]),
      reviewRef: item.blocker_review_ref,
      conflicts: item.local_evidence_conflict ? { reasons: ["F4_CONSTRAINT_EVIDENCE_CONFLICT"] } : null,
    });
  });
  return [...f1, ...f2, ...f3, ...f4];
}

function f5Blockers(config: ValidatedRuntimeConfig, evidence: ReturnType<Bound["evaluateF5Inputs"]>,
  context: HypothesisContext, budget: EvaluationBudget) {
  const subjects = evidence.alternative_evidence?.subjects ?? [];
  return evidence.trace.choices.map(choice => {
    budget.visit();
    const subject = subjects.find(item => item.effect_ref.id === choice.effect_ref.id && item.effect_ref.version === choice.effect_ref.version);
    const complete = subject?.review_complete === "TRUE";
    const designs = subject?.designs ?? [];
    const viable = designs.some(item => item.viable === "TRUE");
    const conflict = designs.some(item => item.conflicting_viability || item.terminal_assertions.some(assertion =>
      assertion.evidence.reasons.includes("UNRESOLVED_SCORING_CONFLICT") || assertion.cause?.reasons.includes("UNRESOLVED_SCORING_CONFLICT")));
    const everyTerminal = complete && designs.length > 0 && designs.every(item => item.terminal_impossibility === "TRUE");
    const qualifiedSubject = subject?.subject_eligible ? "TRUE" : "UNKNOWN";
    const terms: Record<string, Truth> = {
      subject_context_defined_applicable: qualifiedSubject,
      own_atomic_cause_matches_owner: everyTerminal ? "TRUE" : "UNKNOWN",
      eligible_qualified_current_proposition_evidence: everyTerminal ? "TRUE" : "UNKNOWN",
      no_affecting_conflicts: everyTerminal && !conflict ? "TRUE" : "UNKNOWN",
      bounded_alternative_remediation_review_complete: complete ? "TRUE" : "UNKNOWN",
      no_viable_owner_local_preserving_alternative: viable ? "FALSE" : everyTerminal ? "TRUE" : "UNKNOWN",
      formal_decision_material_effect: qualifiedSubject,
      each_admissible_design_has_own_terminal_impossibility: everyTerminal ? "TRUE" : "UNKNOWN",
    };
    const usedReview = subject?.review_candidates.filter(entry => subject.review_ref && sameRef(entry.review.ref, subject.review_ref));
    const terminal = designs.flatMap(item => item.terminal_assertions);
    return blocker(config, "EFFECT_NOT_MEASURABLE", "F5", choice.effect_ref, context, terms, subject ?? null, budget, {
      subject: subject?.effect_evidence, cause: terminal.map(item => item.cause), condition: terminal,
      review: [usedReview, designs.map(item => item.option)], reviewRef: subject?.review_ref,
      conflicts: conflict ? { reasons: ["UNRESOLVED_SCORING_CONFLICT"] } : null,
    });
  });
}

function aggregate(scores: readonly (number | null)[]) {
  if (scores.length !== 5) return invariant("Axis requires five scores.");
  const known = scores.filter(value => value !== null);
  const sum = known.reduce((total, score) => total + score, 0);
  const unknown = 5 - known.length;
  return { known_count: known.length, unknown_count: unknown, known_sum: sum,
    coverage: known.length / 5, range_min: sum + unknown, range_max: sum + 5 * unknown,
    full_score: unknown === 0 ? sum : null };
}

function screeningTriage(config: ValidatedRuntimeConfig, v1: number | null, v2: number | null, budget: EvaluationBudget) {
  const rule = ruleAt(config, "/methodology/screening/rules/SCREENING_TRIAGE_v2.0");
  const branch = choose(rule.ir, { V1: v1, V2: v2 }, budget);
  const triage = output(branch.selected);
  if (triage !== "Insufficient Data" && triage !== "Priority A" && triage !== "Priority B" && triage !== "OTHER") {
    return invariant("Invalid screening outcome.");
  }
  return { triage, trace: { rule_id: rule.id, outcome_pointer: branch.selected.sourcePath, conditions: branch.conditions } };
}

/** PRE-SCORE of a registry row, before an assessment context or qualified VALUE facts exist. */
export function evaluateRegistryScreeningV2(config: ValidatedRuntimeConfig, annualInstances: number | null, hoursPerInstance: number | null) {
  const budget = new EvaluationBudget();
  const capture = (id: "V1" | "V2", name: string, value: number | null) => {
    if (value === null || !Number.isFinite(value)) return null;
    const descriptor = "#/criteria/" + id + "/inputs/" + name;
    const encoded = encodeDecimal(captureBinary64(value));
    return validFactValue(encoded, at(config.capture.value, descriptor), descriptor) ? encoded : null;
  };
  const frequency = capture("V1", "annual_instances", annualInstances);
  const volume = capture("V2", "annual_instances", annualInstances);
  const hours = capture("V2", "hours_per_instance", hoursPerInstance);
  const product = volume && hours ? evaluateExactBinary(budget, "multiply",
    decimalRational(decodeDecimal(volume)), decimalRational(decodeDecimal(hours))) : null;
  const annual = product?.result ?? null;
  if (typeof annual === "number") return invariant("Invalid annual labor output.");
  const v1Rule = root(config, "V1"), v2Rule = root(config, "V2");
  const v1Mapped = frequency ? mappedScore(v1Rule.ir, frequency, budget) : { value: null, pointer: null };
  const v2Mapped = annual ? mappedScore(v2Rule.ir, encodeRational(annual), budget) : { value: null, pointer: null };
  const v1 = v1Mapped.value, v2 = v2Mapped.value;
  return { v1, v2, annualLabor: annual && encodeRational(annual), ...screeningTriage(config, v1, v2, budget),
    criterionTrace: { v1: { rule_id: v1Rule.id, outcome_pointer: v1Mapped.pointer },
      v2: { rule_id: v2Rule.id, outcome_pointer: v2Mapped.pointer } },
    annualLaborTrace: product ? { rule_id: ruleAt(config, "/derivations/rules/DERIVE_ANNUAL_LABOR_HOURS_v2.0").id, ...product.trace } : null };
}

/**
 * Executes criterion rules at one evidence candidate stage. Returns diagnostics for composition
 * into a final axis result. This function is independent of publication and evidence-stage selection.
 */
function evaluateCandidate(bound: Bound, config: ValidatedRuntimeConfig, stage: EvidenceStage, budget: EvaluationBudget) {
  const { mode, context, versions, ref } = bound.snapshot;
  const identity = { context_ref: context.ref, versions, input_snapshot_ref: ref, config_sha256: config.packageIdentity.configSha256 };
  if (mode === "SCREENING") {
    const v1 = evaluateValue(config, bound, "V1", "PRE_SCORE", budget);
    const v2 = evaluateValue(config, bound, "V2", "PRE_SCORE", budget);
    return immutable({ ok: true as const, mode, ...identity, criteria: [v1, v2],
      ...screeningTriage(config, v1.score, v2.score, budget) });
  }
  if (mode === "VALUE") {
    const criteria = valueIds.map(id => evaluateValue(config, bound, id, stage, budget));
    const rule = ruleAt(config, "/aggregation/rules/VALUE_AGGREGATION_v2.0");
    return immutable({ ok: true as const, mode, ...identity, criteria, aggregate: aggregate(criteria.map(item => item.score)),
      aggregate_trace: { rule_id: rule.id, source_pointer: rule.sourcePath, spec_refs: rule.specRefs } });
  }

  if (!("hypothesis_ref" in context)) return invariant("Missing captured hypothesis assessment.");
  const f5 = bound.evaluateF5Inputs(stage, budget);
  const inputs = { F1: bound.evaluateF1Inputs(stage, budget), F2: bound.evaluateF2Inputs(stage, budget),
    F3: bound.evaluateF3Inputs(stage, budget), F4: bound.evaluateF4Inputs(stage, budget), F5: f5 };
  const criteria = feasibilityIds.map(id => evaluateFeasibilityRoot(config, bound, id, stage, budget, inputs[id]));
  const blockers = [...otherBlockers(config, inputs, context, budget), ...f5Blockers(config, f5, context, budget)];
  const issues = blockers.filter(blocker => {
    if (blocker.status !== "CONFIRMED") return false;
    if (blocker.owner === "F5") return f5.consumer_bindings.formal_effect_scores.some(effect =>
      sameRef(effect.ref, blocker.subject_ref) && effect.score !== null && effect.score > 1);
    const rating = criteria.find(criterion => criterion.criterion_id === blocker.owner)?.score;
    return rating != null && rating > 1;
  }).map(blocker => ({ code: "BLOCKER_SCORE_INCONSISTENCY", subject_ref: blocker.subject_ref, criterion_id: blocker.owner }));
  const riskRule = ruleAt(config, "/evidence_policy/rules/RISK_REQUIRES_VERIFICATION_v2.0");
  const risks = bound.bindRiskCandidates().flatMap(candidate => {
    const branch = choose(riskRule.ir, { specific_unconfirmed_potential_constraint_affecting_assessment: true }, budget);
    if (branch.selected.kind === "literal" && branch.selected.value === null) return [];
    const type = output(need(branch.selected, "risk"));
    if (type !== "RISK_REQUIRES_VERIFICATION") return invariant("Invalid risk rule outcome.");
    return [{ ...candidate, type, rule_id: riskRule.id, trace_pointer: branch.selected.sourcePath }];
  });
  const axisRule = ruleAt(config, "/aggregation/rules/FEASIBILITY_AGGREGATION_v2.0");
  const result = { ok: true as const, mode, ...identity, criteria, blockers, issues, risks, aggregate: aggregate(criteria.map(item => item.score)),
    aggregate_trace: { rule_id: axisRule.id, source_pointer: axisRule.sourcePath, spec_refs: axisRule.specRefs } };
  budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(result), "utf8"));
  return immutable(result);
}

export function evaluateScoringRulesV2(request: unknown, config: ValidatedRuntimeConfig, stage: EvidenceStage) {
  const binding = bindAssessmentV2(request, config);
  return binding.ok ? evaluateCandidate(binding.bound, config, stage, new EvaluationBudget()) : binding;
}

type Candidate = ReturnType<typeof evaluateCandidate>;
type AxisCandidate = Exclude<Candidate, { mode: "SCREENING" }>;
type Compatibility = "COMPATIBLE" | "INCOMPATIBLE" | "REVALIDATION_REQUIRED" | "UNKNOWN";

function intraAxis(result: AxisCandidate, bound: Bound): Compatibility {
  return result.criteria.every(item => sameRef(item.context_ref, bound.snapshot.context.ref)) ? "COMPATIBLE" : "INCOMPATIBLE";
}

function axisIssue(result: AxisCandidate) {
  return result.mode === "FEASIBILITY" && result.issues.length > 0;
}

function verified(result: AxisCandidate, compatibility: Compatibility) {
  return compatibility === "COMPATIBLE" && !axisIssue(result) && result.aggregate.coverage === 1
    && result.criteria.every(criterion => criterion.score !== null && !criterion.affecting_conflict && criterion.source_usage.length > 0)
    && (result.mode !== "VALUE" || result.criteria[1].trace.inputs.verified_gate === true);
}

function stageBasis(result: AxisCandidate, bound: Bound, budget: EvaluationBudget) {
  const confirmedBlockerSources = result.mode === "FEASIBILITY" ? result.blockers.flatMap(blocker => {
    if (blocker.status === "UNKNOWN") return [];
    return sourceUsage(bound, collectRefs(blocker.trace.qualified_inputs, budget));
  }) : [];
  return [...new Set([...result.criteria.flatMap(criterion => criterion.source_usage), ...confirmedBlockerSources])].sort(codePointOrder);
}

export function canonicalScoringJson(value: unknown): string {
  return JSON.stringify(value, (_, item: unknown) => plain(item)
    ? Object.fromEntries(Object.keys(item).sort(codePointOrder).map(key => [key, item[key]])) : item);
}

export function resultHash(value: unknown) {
  return createHash("sha256").update(canonicalScoringJson(value), "utf8").digest("hex");
}

function validateCandidate(result: Candidate, bound: Bound, config: ValidatedRuntimeConfig) {
  const expected = result.mode === "SCREENING" ? valueIds.slice(0, 2) : result.mode === "VALUE" ? valueIds : feasibilityIds;
  const refs = bound.snapshot;
  const factKeys = new Set(refs.facts.flatMap(item => plain(item) && anyRef(item.ref) ? [refKey(item.ref)] : []));
  if (!sameRef(result.input_snapshot_ref, refs.ref) || !sameRef(result.context_ref, refs.context.ref)
    || result.mode !== refs.mode || result.versions !== refs.versions || result.config_sha256 !== config.packageIdentity.configSha256
    || result.criteria.length !== expected.length || !result.criteria.every((item, i) => item.criterion_id === expected[i]
      && root(config, item.criterion_id).id === item.root_rule_id && sameRef(item.context_ref, refs.context.ref)
      && item.trace_ref.id === resultHash(item.trace) && item.dependency_closure_hash === resultHash(item.dependency_closure)
      && item.used_fact_refs.every(ptr => ptr.record_type === "Fact" && factKeys.has(refKey(ptr)))
      && (item.score === null || Number.isInteger(item.score) && item.score >= 1 && item.score <= 5))) return false;
  if (result.mode === "SCREENING") return true;
  if (resultHash(result.aggregate) !== resultHash(aggregate(result.criteria.map(item => item.score)))) return false;
  if (result.mode !== "FEASIBILITY") return true;
  const context = refs.context;
  if (!("hypothesis_ref" in context)) return false;
  const identities = result.blockers.map(item => item.type + refKey(item.subject_ref));
  return new Set(identities).size === identities.length && result.blockers.every(item =>
    sameRef(item.hypothesis_ref, context.hypothesis_ref) && sameRef(item.scope_ref, context.scope_ref)
    && at(config.capture.value, "/blockers/types/" + item.type + "/subject_type") === item.subject_type
    && at(config.capture.value, "/blockers/types/" + item.type + "/owner") === item.owner
    && item.trace_ref.id === resultHash(item.trace)
    && item.predicates.every(p => p.evidence_refs.every(ref => ref.record_type === "Evidence")
      && (p.truth !== "UNKNOWN" || p.reasons.length > 0))
    && item.status === (item.predicates.some(p => p.truth === "FALSE") ? "CONFIRMED_ABSENT"
      : item.predicates.length && item.predicates.every(p => p.truth === "TRUE") ? "CONFIRMED" : "UNKNOWN"));
}

/** Pure evaluation entry point. The engine chooses evidence candidates and validates before returning an available result. */
export function evaluateV2(request: unknown, config: ValidatedRuntimeConfig) {
  const binding = bindAssessmentV2(request, config);
  if (!binding.ok) return binding;
  const { bound } = binding;
  const budget = new EvaluationBudget();
  try {
    const identity = { snapshot_ref: bound.request.proposed_snapshot_identity, input_snapshot_sha256: bound.request.input_snapshot_sha256,
      process_id: bound.snapshot.process_id, primary_analysis_unit_id: bound.snapshot.primary_analysis_unit_id,
      assessment_time: bound.request.assessment_time, calculated_at: bound.request.calculation_time,
      package_identity: config.packageIdentity };
    const screened = bound.snapshot.mode === "SCREENING";
    if (identity.snapshot_ref.record_type !== (screened ? "ScreeningResult" : "AxisSnapshot")) {
      return immutable({ ok: false as const, code: "INPUT_ENVELOPE_INVALID" as const });
    }
    const primary = evaluateCandidate(bound, config, screened ? "PRE_SCORE" : "VERIFIED_SCORE", budget);
    if (!validateCandidate(primary, bound, config)) {
      return immutable({ ok: false as const, code: "RESULT_INVARIANT_FAILURE" as const });
    }
    if (primary.mode === "SCREENING") {
      const result = { ...primary, ...identity, warnings: primary.criteria.flatMap(item =>
        item.trace.inputs.hours_per_instance_semantic_verification_required ? ["HOURS_PER_INSTANCE_SEMANTIC_VERIFICATION_REQUIRED"] : []) };
      budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(result), "utf8"));
      return immutable({ ...result, semantic_result_hash: resultHash(result) });
    }
    const compatibility = intraAxis(primary, bound);
    const attempts: { stage: EvidenceStage; accepted: boolean; sources: readonly Source[] }[] = [];
    let result = primary;
    let evidenceStage: EvidenceStage | null = null;
    const eligibleVerified = verified(primary, compatibility);
    attempts.push({ stage: "VERIFIED_SCORE", accepted: eligibleVerified, sources: stageBasis(primary, bound, budget) });
    if (eligibleVerified) {
      evidenceStage = "VERIFIED_SCORE";
    } else if (!axisIssue(primary)) {
      const interview = evaluateCandidate(bound, config, "INTERVIEW_SCORE", budget) as AxisCandidate;
      const interviewSources = stageBasis(interview, bound, budget);
      const interviewAccepted = interviewSources.some(source => source !== "registry");
      attempts.push({ stage: "INTERVIEW_SCORE", accepted: interviewAccepted, sources: interviewSources });
      result = interview;
      if (interviewAccepted) {
        evidenceStage = "INTERVIEW_SCORE";
      } else if (!axisIssue(interview)) {
        const pre = evaluateCandidate(bound, config, "PRE_SCORE", budget) as AxisCandidate;
        const preSources = stageBasis(pre, bound, budget);
        const preAccepted = preSources.length > 0 && preSources.every(source => source === "registry");
        attempts.push({ stage: "PRE_SCORE", accepted: preAccepted, sources: preSources });
        result = pre;
        if (preAccepted) evidenceStage = "PRE_SCORE";
      }
    }
    const accepted = attempts.find(attempt => attempt.accepted)?.stage ?? null;
    if (!validateCandidate(result, bound, config) || accepted !== evidenceStage) {
      return immutable({ ok: false as const, code: "RESULT_INVARIANT_FAILURE" as const });
    }
    const stageRule = ruleAt(config, "/evidence_stages/rules/EVIDENCE_STAGE_v2.0");
    const compatibilityRule = ruleAt(config, "/compatibility/rules/AXIS_COMPATIBILITY_v2.0");
    const payload = { ...result, ...identity, intra_axis_compatibility: compatibility,
      compatibility_trace: { rule_id: compatibilityRule.id, source_pointer: compatibilityRule.sourcePath,
        criterion_context_refs: result.criteria.map(criterion => criterion.context_ref) },
      aggregate: compatibility === "COMPATIBLE" ? result.aggregate : null,
      evidence_stage: axisIssue(result) ? null : evidenceStage,
      stage_trace: { rule_id: stageRule.id, source_pointer: stageRule.sourcePath, attempts } };
    budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(payload), "utf8"));
    const final = immutable({ ...payload, semantic_result_hash: resultHash(payload) });
    return axisIssue(result) ? immutable({ ok: false as const, code: "BLOCKER_SCORE_INCONSISTENCY" as const, diagnostic: final }) : final;
  } catch (error) {
    if (error instanceof KernelFailure) return immutable({ ok: false as const, code: error.code });
    throw error;
  }
}

/** Check one explicit candidate pair against evidence captured in the FEASIBILITY request. */
export function evaluateAxisPairV2(valueRequest: unknown, feasibilityRequest: unknown, config: ValidatedRuntimeConfig) {
  const value = bindAssessmentV2(valueRequest, config);
  if (!value.ok) return value;
  const feasibility = bindAssessmentV2(feasibilityRequest, config);
  if (!feasibility.ok) return feasibility;
  const v = value.bound, f = feasibility.bound;
  const vContext = v.snapshot.context, fContext = f.snapshot.context;
  const vRef = v.request.proposed_snapshot_identity, fRef = f.request.proposed_snapshot_identity;
  if (v.snapshot.mode !== "VALUE" || f.snapshot.mode !== "FEASIBILITY" || !("baseline_ref" in vContext)
    || !("process_context_ref" in fContext) || vRef.record_type !== "AxisSnapshot" || fRef.record_type !== "AxisSnapshot"
    || sameRef(vRef, fRef)) return immutable({ ok: false as const, code: "INPUT_ENVELOPE_INVALID" as const });
  const valueResult = evaluateV2(v.request, config);
  const feasibilityResult = evaluateV2(f.request, config);
  if (!valueResult.ok || !feasibilityResult.ok) {
    return immutable({ ok: false as const, code: "AXIS_RESULT_UNAVAILABLE" as const,
      axis_errors: { VALUE: valueResult.ok ? null : valueResult.code,
        FEASIBILITY: feasibilityResult.ok ? null : feasibilityResult.code } });
  }
  const budget = new EvaluationBudget();
  const candidates = f.evaluatePairQualifications(budget).filter(entry =>
    sameRef(entry.item.value.value_snapshot_ref, vRef) && sameRef(entry.item.value.feasibility_snapshot_ref, fRef));
  const qualified = candidates.filter(entry => entry.evidence.eligible && entry.scope_matches
    && sameRef(entry.item.value.value_context_ref, vContext.ref) && sameRef(entry.item.value.value_baseline_ref, vContext.baseline_ref));
  const claim = qualified.length === 1 ? qualified[0].item.value : null;
  const identityMismatch = v.snapshot.process_id !== f.snapshot.process_id
    || v.snapshot.primary_analysis_unit_id !== f.snapshot.primary_analysis_unit_id;
  const rule = ruleAt(config, "/compatibility/rules/AXIS_COMPATIBILITY_v2.0");
  const branch = choose(rule.ir, {
    proved_context_mismatch: identityMismatch || claim?.proved_context_mismatch === "TRUE",
    previous_compatibility_lost_after_relevant_change: claim?.previous_compatibility_lost_after_relevant_change === "TRUE",
    all_cross_compatibility_requirements_qualified: claim?.proved_context_mismatch === "FALSE"
      && claim.previous_compatibility_lost_after_relevant_change === "FALSE"
      && claim.compatible_process_baseline_context === "TRUE" && claim.hypothesis_assumptions_apply === "TRUE",
  }, budget, undefined, "cross_rows");
  const status = output(branch.selected);
  if (status !== "COMPATIBLE" && status !== "INCOMPATIBLE" && status !== "REVALIDATION_REQUIRED" && status !== "UNKNOWN") {
    return invariant("Invalid pair compatibility outcome.");
  }
  return immutable({ ok: true as const, status, pair_id: resultHash([vRef, fRef]), value_snapshot_ref: valueResult.snapshot_ref,
    feasibility_snapshot_ref: feasibilityResult.snapshot_ref, qualification_refs: qualified.map(entry => entry.item.ref),
    trace: { rule_id: rule.id, spec_refs: rule.specRefs, pointer: branch.selected.sourcePath, conditions: branch.conditions, candidates } });
}
