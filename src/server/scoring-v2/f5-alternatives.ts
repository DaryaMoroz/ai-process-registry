import { EvaluationBudget } from "./arithmetic";
import { reviewSchema } from "./f1-inputs";
import type { F1CauseCheck, F1CheckRecord } from "./f1-kernel";
import { f5Domains, f5Effects, f5TerminalAssertion, f5TerminalDomain } from "./f5-inputs";
import { scopeMatches, type F5Context } from "./f5-measurement";
import { refKey, sameRef, typedRef } from "./input-data";
import { immutable } from "./model";

const designRef = typedRef("MeasurementDesign");

export function bindF5AlternativeEvidence(context: F5Context, effects: unknown,
  inputs: { reviews: readonly unknown[]; terminal_assertions: readonly unknown[] },
  check: F1CheckRecord, checkCause: F1CauseCheck, budget: EvaluationBudget) {
  const reviews = inputs.reviews.filter(reviewSchema);
  const assertions = inputs.terminal_assertions.filter(f5TerminalAssertion);
  const byReview = new Map<string, typeof assertions>();
  for (const assertion of assertions) {
    budget.visit();
    const key = refKey(assertion.value.review_ref);
    const group = byReview.get(key);
    if (group) group.push(assertion);
    else byReview.set(key, [assertion]);
  }
  const byEffect = new Map<string, typeof reviews>();
  for (const review of reviews) {
    budget.visit();
    const key = refKey(review.value.subject_ref);
    const group = byEffect.get(key);
    if (group) group.push(review);
    else byEffect.set(key, [review]);
  }
  const effectsList = f5Effects(effects) ? effects.value.items : [];
  const subjects = effectsList.filter(item => item.value.role !== "SECONDARY_CONTEXT").map(effect => {
    const effectCheck = check(effect, f5Domains.effect, false, budget);
    const subjectEligible = effectCheck.eligible && effect.ref.id === effect.value.effect_id
      && effect.value.expected_effect_defined === true && sameRef(effect.value.hypothesis_ref, context.hypothesis_ref)
      && sameRef(effect.value.scope_link, context.scope_ref);
    const candidates = (byEffect.get(refKey(effect.ref)) ?? []).map(review => ({
      review, evidence: check(review, f5Domains.design, false, budget),
    }));
    const eligible = candidates.filter(({ review, evidence }) =>
      evidence.eligible && sameRef(review.value.scope, context.scope_ref));
    const resolved = eligible.length === 1 ? eligible[0] : undefined;
    const review = resolved?.review;
    const options = review?.value.admissible_options ?? [];
    const designIds = new Map<string, number>();
    for (const option of options) {
      budget.visit();
      designIds.set(option.option_ref.id, (designIds.get(option.option_ref.id) ?? 0) + 1);
    }
    const complete = subjectEligible && !!review?.proof && review.value.completeness === "COMPLETE"
      && sameRef(review.value.completeness_confirmation_ref, review.proof.confirmation_ref)
      && review.value.preserves_hypothesis_and_scope === "TRUE"
      && review.value.reviewed_classes.length > 0 && review.value.inclusion_exclusion_rationales.length > 0
      && review.value.evidence_dispositions.length > 0 && options.length > 0
      && options.every(option => designRef(option.option_ref) && designIds.get(option.option_ref.id) === 1);
    const byDesign = new Map<string, typeof assertions>();
    for (const assertion of review ? byReview.get(refKey(review.ref)) ?? [] : []) {
      budget.visit();
      const key = refKey(assertion.value.design_ref);
      const group = byDesign.get(key);
      if (group) group.push(assertion);
      else byDesign.set(key, [assertion]);
    }
    const designs = options.map(option => {
      budget.visit();
      const applicable = subjectEligible && review?.value.preserves_hypothesis_and_scope === "TRUE"
        && designRef(option.option_ref) && designIds.get(option.option_ref.id) === 1;
      const terminalAssertions = (byDesign.get(refKey(option.option_ref)) ?? []).map(item => {
        const evidence = check(item, f5TerminalDomain(item.value.terminal_type), false, budget);
        const matches = sameRef(item.value.effect_ref, effect.ref) && scopeMatches(context, item.value.context);
        const cause = applicable && matches && evidence.eligible && item.proof
          ? checkCause(item.value.own_cause_ref, item.proof.proposition_ref, budget) : null;
        const eligible = applicable && matches && evidence.eligible && cause?.eligible === true && cause.owner === "F5";
        return { assertion: item, evidence, cause, eligible, context_matches: matches };
      });
      const viable = applicable ? option.viable : "UNKNOWN";
      const hasTerminal = terminalAssertions.some(item => item.eligible);
      const conflict = viable === "TRUE" && hasTerminal;
      return { design_ref: option.option_ref, option, viable: conflict ? "UNKNOWN" : viable,
        terminal_impossibility: hasTerminal && !conflict ? "TRUE" as const : "UNKNOWN" as const,
        conflicting_viability: conflict, terminal_assertions: terminalAssertions };
    });
    return { effect_ref: effect.ref, formal_role: effect.value.role, subject_eligible: subjectEligible, effect_evidence: effectCheck,
      review_ref: review?.ref ?? null, review_complete: complete ? "TRUE" as const : "UNKNOWN" as const,
      review_candidates: candidates, designs };
  });
  const result = { subjects, invalid_review_count: inputs.reviews.length - reviews.length,
    invalid_terminal_assertion_count: inputs.terminal_assertions.length - assertions.length };
  budget.accountTraceBytes(Buffer.byteLength(JSON.stringify(result), "utf8"));
  return immutable(result);
}
