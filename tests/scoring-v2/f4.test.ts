
import { describe, expect, it } from "vitest";
import { evaluateV2 } from "../../src/server/scoring-v2/rule-engine";
import { assessmentSnapshotHash, bindAssessmentV2 } from "../../src/server/scoring-v2/binder";
import { coreDomains, f4Descriptors } from "../../src/server/scoring-v2/f4-inputs";
import { captureInputData } from "../../src/server/scoring-v2/input-data";
import { config, context, fixture } from "./f1-fixtures";

const ref = <K extends string>(record_type: K, id: string, version = "1") => ({ record_type, id, version });
const legal = "legal_regulatory_mandatory";
const effects = {
  5: ["ACCOMMODATED_AS_IS", "ACCOMMODATED_BY_CURRENT_DESIGN"],
  4: ["MINOR_INTERNAL_ADAPTATION", "MINOR_ADAPTATION_REQUIRED"],
  3: ["MATERIAL_INTERNAL_ADAPTATION", "MATERIAL_ADAPTATION_OR_SCOPE_LIMITATION"],
  2: ["EXTERNAL_OR_NORMATIVE_CHANGE", "EXTERNAL_OR_NORMATIVE_CHANGE_REQUIRED"],
  1: ["NO_COMPLIANT_PATH", "TARGET_CHANGE_PROHIBITED"],
  unknown: ["UNKNOWN", "UNKNOWN"],
} as const;
type Level = keyof typeof effects;
type Path = {
  level: Level; preservation?: string; context?: string; evidence?: boolean; approval?: string; otherScope?: boolean; version?: string;
};
type Constraint = {
  level: Level; paths?: Path[]; selected?: number; review?: boolean; noPath?: boolean; incomplete?: boolean;
  owner?: string; domain?: "ADDITIONAL_EXPLICIT_DOMAIN" | "AUTHORITY_AND_MANDATE"; essential?: string; wrongAlias?: boolean; wrongSource?: boolean; mandatory?: string; mainScopeMismatch?: boolean;
};
type Options = {
  constraints?: Constraint[]; omitConstraints?: boolean; constraintStatus?: string; incompleteConstraints?: boolean;
  domainProblem?: string; omitDomain?: keyof typeof coreDomains; allExcluded?: boolean; additional?: boolean; badAdditional?: boolean;
  candidate?: string; disposition?: string; wrongExclusion?: boolean; materialConflict?: boolean; missingLink?: boolean;
  sharedCauseWithF1?: boolean; malformed?: string; duplicateDomain?: boolean; reverse?: boolean; badCurrentness?: boolean; dispositionWithoutEvidence?: boolean;
};
const stage = "INTERVIEW_SCORE";
const id = (name: string) => "F4_" + name + "_v2.0";

function make(options: Options = {}) {
  const f = fixture({ critical: options.sharedCauseWithF1 }, false, false, true);
  if (!options.sharedCauseWithF1) f.facts.length = 0;
  const ev = ref("Evidence", "source");
  const entries = (options.constraints ?? []).map((entry, index) => {
    const key = "constraint-" + index;
    const domain = entry.domain ?? "LEGAL_REGULATORY";
    const authority = domain === "AUTHORITY_AND_MANDATE" ? coreDomains.AUTHORITY_AND_MANDATE : legal;
    const [resolution, effect] = effects[entry.level];
    const pathOptions = entry.paths ?? (entry.level === 1 ? [] : [{ level: entry.level }]);
    const paths = pathOptions.map((path, index) => {
      const pathId = path.version ? key + "-conflicting-path" : key + "-path-" + index;
      const assertion = f.sign("F4CompliantPath", pathId, {
        authority_domain: authority, hypothesis_ref: context.hypothesis_ref, scope_ref: path.otherScope ? ref("AssessmentScope", "other") : context.scope_ref,
        path_context: { design_id: path.context ?? "design", design_version: "1" },
        hypothesis_preservation_status: path.preservation ?? "PRESERVES_ESSENTIAL_MEANING",
        approval_kind: path.approval ?? (path.level === 2 ? "SPECIAL_EXTERNAL_DECISION" : "ROUTINE_EXISTING_PROCEDURE"),
        resolution_mode: effects[path.level][0], effect: effects[path.level][1],
        current_design_compliant: path.level === 5 && path.evidence !== false ? "TRUE" : "UNKNOWN",
        minor_design_adaptation: path.level === 4 && path.evidence !== false ? "bounded change" : null,
        material_internal_adaptation_or_scope_limitation: path.level === 3 ? "material redesign" : null,
        existing_authority: path.level === 3 && path.evidence !== false ? "TRUE" : "UNKNOWN",
        legitimate_special_external_normative_or_mandate_path: path.level === 2 && path.evidence !== false ? "legitimate route confirmed" : null,
      }, authority);
      return path.version ? { ...assertion, ref: { ...assertion.ref, version: path.version } } : assertion;
    });
    const negative = entry.review ? f.sign("F4NoPreservingPathReview", key + "-negative", {
      authority_domain: authority, hypothesis_ref: context.hypothesis_ref, scope_ref: context.scope_ref,
      applicable_prohibition: "applicable prohibition", essential_hypothesis_affected: entry.essential ?? "TRUE", internal_paths_review: "reviewed all relevant internal paths",
      external_normative_paths_review: "reviewed all relevant external and normative paths",
      review_completeness: entry.incomplete ? "INCOMPLETE" : "COMPLETE", no_preserving_compliant_path: entry.noPath === false ? "UNKNOWN" : "TRUE",
    }, authority) : null;
    const originalCause = options.sharedCauseWithF1 ? f.analysis.value.needs[0].value.cause_ref : null;
    const causeRef = originalCause ? { ...originalCause, version: "2" } : ref("AtomicRootCause", key + "-cause");
    const value = f.sign("MandatoryConstraint", key, {
      constraint_id: key, domain_id: domain, authority_domain: authority,
      concrete_obligation: key + "-obligation", competent_source: ref("AuthoritativeSource", entry.wrongSource ? "information_security_personal_data" : authority),
      applicability: "APPLIES", mandatory: entry.mandatory ?? "TRUE",
      subject_bounds: entry.mainScopeMismatch ? ref("AssessmentScope", "other") : context.scope_ref, hypothesis_connection: context.hypothesis_ref,
      own_cause_ref: causeRef, resolution_mode: entry.wrongAlias ? "ACCOMMODATED_AS_IS" : resolution, effect,
      compliant_path_review: { paths, selected_path_ref: entry.selected === undefined ? null : paths[entry.selected]?.ref ?? ref("F4CompliantPath", "missing"),
        no_preserving_path: negative },
    }, authority);
    const details = { statement: "Atomic cause of constraint", atomicity_status: "ATOMIC",
      primary_scoring_owner: entry.owner ?? "F4", candidate_scoring_owners: [entry.owner ?? "F4"],
      confirmed_atomic_piece_refs: [], unresolved_residual_refs: [],
      affected_propositions: [{ criterion_id: "F4", proposition_ref: value.proof.proposition_ref,
        relation: entry.owner === "F1" ? "LINKED_CONSEQUENCE" : "PRIMARY_SCORING_EFFECT", input_descriptor_ref: f4Descriptors.constraints }] };
    const cause = f.sign("AtomicRootCause", causeRef.id, details, entry.owner === "F1" ? "data_existence_coverage_availability_quality"
      : authority, "APPLIES", "FACT", captureInputData(details).sha256);
    f.records.push({ ref: causeRef, context_ref: context.ref, details, proposition_ref: cause.proof.proposition_ref,
      confirmation_ref: cause.proof.confirmation_ref, qualification_ref: cause.proof.qualification_ref, evidence_refs: [ev] });
    return value;
  });
  const domains = Object.entries(coreDomains).filter(([domain]) => domain !== options.omitDomain);
  if (options.additional) domains.push(["ADDITIONAL_EXPLICIT_DOMAIN", legal]);
  if (options.duplicateDomain) domains.push(["LEGAL_REGULATORY", legal]);
  const reviews = domains.map(([name, authority], index) => {
    const isLegal = name === "LEGAL_REGULATORY";
    const additional = name === "ADDITIONAL_EXPLICIT_DOMAIN";
    const excluded = !!options.allExcluded || options.domainProblem === "excluded" && isLegal;
    const linked = entries.filter(item => item.value.domain_id === name);
    const links = options.missingLink ? [] : linked;
    const items = links.map(constraint => f.sign("F4ReviewItem", "link-" + index + "-" + constraint.ref.id, {
      obligation_id: constraint.value.concrete_obligation, status: options.disposition ?? "ADMITTED", candidate_evidence: "EVIDENCE_ATTACHED",
      candidate_evidence_refs: options.dispositionWithoutEvidence ? null : [ev], source_refs: [ref("AuthoritativeSource", authority)],
      disposition: "reviewed evidence" as string | null,
      constraint_refs: [constraint.ref],
    }, authority));
    if (options.candidate && isLegal) {
      const [status, candidate] = options.candidate.split("/");
      items.push(f.sign("F4ReviewItem", "extra", { obligation_id: "extra", status, candidate_evidence: candidate,
        candidate_evidence_refs: candidate === "EVIDENCE_ATTACHED" ? [ev] : null,
        source_refs: [ref("AuthoritativeSource", authority)],
        disposition: status === "CANDIDATE" ? null : "reviewed and demonstrated irrelevant",
        constraint_refs: [] }, authority));
    }
    return f.sign("ConstraintDomainReview", name + "-" + index, {
      domain_id: name, authority_domain: authority, domain_applicability: excluded ? "CONFIRMED_NOT_APPLICABLE"
        : isLegal && options.domainProblem === "unknown-applicability" ? "UNKNOWN" : "APPLIES",
      domain_review_completeness: !isLegal && name === "PERSONAL_DATA" && options.domainProblem === "incomplete" ? "INCOMPLETE" : "COMPLETE",
      domain_review_outcome: excluded || isLegal && options.domainProblem === "unknown-outcome" ? "UNKNOWN"
        : linked.some(item => item.value.effect !== effects[5][1]) && !options.materialConflict ? "CONSTRAINTS_IDENTIFIED" : "NO_MATERIAL_CONSTRAINT",
      hypothesis_ref: context.hypothesis_ref, reviewed_scope: context.scope_ref,
      sources_currentness: excluded ? [] : [ref("AuthoritativeSource", options.badCurrentness && isLegal ? "missing" : authority)],
      relevant_obligations: links.map(constraint => constraint.value.concrete_obligation), review_items: items,
      additional_domain: additional ? { name: "Confirmed extra domain", definition: "Explicit bounded domain", reason_not_covered: "New applicable area",
        owner: "Named competent owner", source_classes: ["interview"], confirmed_relevance: options.badAdditional ? "UNKNOWN" : "TRUE" } : null,
    }, authority, excluded && !options.wrongExclusion ? "CONFIRMED_NOT_APPLICABLE" : "APPLIES", "F4_DOMAIN");
  });
  const reviewCollection = f.sign("F4ConstraintDomainReviews", "reviews", { authority_domain: legal,
    items: reviews, completeness: "COMPLETE", completeness_evidence_refs: [ev] }, legal);
  const constraintCollection = f.sign("F4MandatoryConstraints", "constraints", { authority_domain: legal,
    items: entries, completeness: options.incompleteConstraints ? "INCOMPLETE" : "COMPLETE", completeness_evidence_refs: [ev] }, legal);
  f.facts.push(f.wrap(options.malformed === f4Descriptors.reviews ? { ...reviewCollection, extra: true } : reviewCollection, f4Descriptors.reviews));
  if (!options.omitConstraints) {
    const fact = f.wrap(options.malformed === f4Descriptors.constraints ? { ...constraintCollection, extra: true } : constraintCollection, f4Descriptors.constraints);
    if (options.constraintStatus) fact.status = options.constraintStatus;
    f.facts.push(fact);
  }
  const request = f.request();
  const snapshot = options.reverse ? { ...request.input_snapshot, facts: [...request.input_snapshot.facts].reverse(),
    authority_records: [...request.input_snapshot.authority_records].reverse() } : request.input_snapshot;
  const bound = bindAssessmentV2({ ...request, input_snapshot: snapshot, input_snapshot_sha256: assessmentSnapshotHash(snapshot) }, config);
  if (!bound.ok) throw new Error(bound.code);
  return bound.bound;
}
const run = (options?: Options) => make(options).evaluateF4Inputs(stage);
const output = (result: ReturnType<typeof run>, name: string) => result.producers.find(producer => producer.rule_id === id(name))?.value;
const gate = (result: ReturnType<typeof run>) => result.consumer_bindings.any_required_review_effect_preservation_unknown_or_conflict;

it("C2 F4 retains the independent prohibition when an unrelated domain keeps F4 null", () => {
  const input = make({ domainProblem: "incomplete", constraints: [{ level: 1, review: true }] });
  const result = evaluateV2(input.request, config);
  if (!result.ok || result.mode !== "FEASIBILITY") throw new Error("Expected a FEASIBILITY result");
  expect(result.criteria[3].score).toBeNull();
  expect(result.blockers).toMatchObject([{ type: "MANDATORY_CONSTRAINT_PROHIBITS_CHANGE", status: "CONFIRMED" }]);
});

describe("C1-F4 via bindAssessmentV2", () => {
  it.each(["F1", "F4"] as const)("shares the owner conflict across criteria when %s is evaluated first", first => {
    const bound = make({ sharedCauseWithF1: true, constraints: [{ level: 3, selected: 0 }] });
    const f1 = () => expect(bound.evaluateF1Inputs(stage).consumer_bindings.affecting_conflict).toBe(true);
    const f4 = () => expect(bound.evaluateF4Inputs(stage).reasons).toContain("UNRESOLVED_SCORING_CONFLICT");
    const ordered = first === "F1" ? [f1, f4] : [f4, f1];
    ordered.forEach(assertConflict => assertConflict());
    expect(bound.evaluateOwnerInputs("F4", new Set([f4Descriptors.constraints]), undefined, stage).unresolvedMandatoryInputs)
      .toContain(f4Descriptors.constraints);
  });

  it.each(Object.values(f4Descriptors))("binds the qualified descriptor and rejects a malformed record at %s", descriptor => {
    expect(make().evaluateFactInput(descriptor, stage).value).not.toBeNull();
    expect(make({ malformed: descriptor }).evaluateFactInput(descriptor, stage).value).toBeNull();
    expect(gate(run({ malformed: descriptor }))).toBe(true);
  });
  it.each(Object.keys(coreDomains) as (keyof typeof coreDomains)[])("does not exclude an absent core domain %s", omitDomain => {
    expect(output(run({ omitDomain }), "DOMAIN_COMPLETENESS")).toBeNull();
  });
  it.each<Options>([
    { duplicateDomain: true }, { domainProblem: "incomplete" }, { domainProblem: "unknown-applicability" },
    { domainProblem: "unknown-outcome" }, { badCurrentness: true }, { additional: true, badAdditional: true },
    { allExcluded: true, wrongExclusion: true }, { candidate: "CANDIDATE/EVIDENCE_ATTACHED" },
    { candidate: "REJECTED_AS_IRRELEVANT/UNSUPPORTED" }, { constraints: [{ level: 3 }], dispositionWithoutEvidence: true },
  ])("fails closed for an incomplete or unqualified review %o", options => {
    expect(output(run(options), "COMPLETE_REVIEW_NO_MATERIAL_CONSTRAINT")).toBeNull();
    expect(gate(run(options))).toBe(true);
  });
  it.each<Options>([
    { omitConstraints: true }, { allExcluded: true, omitConstraints: true }, { domainProblem: "excluded" },
    { additional: true }, { candidate: "CANDIDATE/UNSUPPORTED" },
    { candidate: "REJECTED_AS_IRRELEVANT/EVIDENCE_ATTACHED" }, { constraints: [{ level: 5 }] },
  ])("derives 5 only from a complete no-material review for %o", options => {
    const result = run(options);
    expect(output(result, "DOMAIN_COMPLETENESS")).toBe("COMPLETE");
    expect(output(result, "COMPLETE_REVIEW_NO_MATERIAL_CONSTRAINT")).toBe(5);
    expect(gate(result)).toBe(false);
  });
  it.each([5, 4, 3, 2, 1] as const)("derives path effect, mapped score and correct gate for level %s", level => {
    const result = run({ constraints: [{ level, review: level === 1 }] });
    expect(output(result, "COMPLIANT_PATH")).toEqual([effects[level][1]]);
    expect(output(result, "CONSTRAINT_EFFECT")).toEqual([level]);
    expect(output(result, "CONSTRAINTS_MIN")).toBe(level);
    expect(result.consumer_bindings.complete_review_with_material_constraints).toBe(level < 5);
  });
  it.each<Constraint>([
    { level: 1 }, { level: 1, review: true, incomplete: true }, { level: 1, review: true, noPath: false },
    { level: 4, paths: [{ level: 4, preservation: "UNKNOWN" }] },
    { level: 4, paths: [{ level: 4, preservation: "CHANGES_HYPOTHESIS" }], selected: 0 },
    { level: 4, paths: [{ level: 4 }, { level: 4, preservation: "UNKNOWN" }], selected: 0 },
    { level: 4, paths: [{ level: 4 }, { level: 3 }] }, { level: 4, paths: [{ level: 4 }, { level: 4, context: "different" }] },
    { level: 4, paths: [{ level: 4, otherScope: true }] }, { level: 4, selected: 99 },
    { level: 2, paths: [{ level: 2, evidence: false }] }, { level: 2, paths: [{ level: 2, approval: "ROUTINE_EXISTING_PROCEDURE" }] },
    { level: 3, paths: [{ level: 3, evidence: false }] }, { level: 4, paths: [{ level: 4, approval: "NORMATIVE_CHANGE" }] },
    { level: 4, owner: "F1" }, { level: 4, wrongAlias: true }, { level: 4, wrongSource: true },
    { level: 4, mainScopeMismatch: true }, { level: 4, mandatory: "UNKNOWN" }, { level: "unknown" },
    { level: 1, review: true, paths: [{ level: 4 }] },
    { level: 4, selected: 0, paths: [{ level: 4, version: "1" }, { level: 3, version: "2" }] },
  ])("keeps the score and unproven prohibition null for %o", constraint => {
    const result = run({ constraints: [constraint] });
    expect(output(result, "CONSTRAINTS_MIN")).toBeNull();
    expect(result.consumer_bindings.prohibitions_proven).toEqual([]);
    expect(gate(result)).toBe(true);
  });
  it.each<Constraint>([
    { level: 4, paths: [{ level: 4 }, { level: 3 }], selected: 0 },
    { level: 4, paths: [{ level: 4 }, { level: 4 }] },
    { level: 4, paths: [{ level: 4 }, { level: 3, preservation: "CHANGES_HYPOTHESIS" }] },
    { level: 4, paths: [{ level: 4 }, { level: 4, context: "different" }], selected: 0 },
  ])("supports a selection or a common preserving effect without ranking alternatives %o", constraint => {
    expect(output(run({ constraints: [constraint] }), "CONSTRAINTS_MIN")).toBe(4);
  });
  it("includes a material constraint from a confirmed additional domain in strict_min", () => {
    const result = run({ additional: true, constraints: [{ level: 4 }, { level: 3, domain: "ADDITIONAL_EXPLICIT_DOMAIN" },
      { level: 2, domain: "AUTHORITY_AND_MANDATE" }] });
    expect(output(result, "CONSTRAINTS_MIN")).toBe(2);
    expect(result.consumer_bindings.all_applicable_constraint_scores).toEqual(expect.arrayContaining([2, 3, 4]));
    expect(result.trace.domains).toHaveLength(8);
  });
  it("preserves all tied minima and does not let a proven 1 bypass an unknown", () => {
    const result = run({ constraints: [{ level: 2 }, { level: 2 }, { level: 4 }] });
    expect(output(result, "CONSTRAINTS_MIN")).toBe(2);
    expect(result.trace.minimum.ties).toHaveLength(2);
    const unknown = run({ constraints: [{ level: 1, review: true }, { level: "unknown" }] });
    expect(output(unknown, "CONSTRAINTS_MIN")).toBeNull();
    expect(unknown.consumer_bindings.prohibitions_proven).toHaveLength(1);
  });
  it.each<Options>([
    { omitConstraints: true }, { constraintStatus: "Unknown" }, { incompleteConstraints: true },
    { missingLink: true }, { materialConflict: true }, { disposition: "REJECTED_AS_IRRELEVANT" },
  ])("requires a complete, reconciled mandatory constraint set %o", options => {
    const result = run({ constraints: [{ level: 4 }], ...options });
    expect(gate(result)).toBe(true);
    expect(output(result, "CONSTRAINTS_MIN")).toBeNull();
  });
  it("keeps proof of a prohibition independent of an incomplete unrelated domain and preserves evidence", () => {
    const result = run({ domainProblem: "incomplete", constraints: [{ level: 1, review: true, paths: [{ level: 3, preservation: "CHANGES_HYPOTHESIS" }] }] });
    expect(gate(result)).toBe(true);
    expect(result.consumer_bindings.prohibitions_proven).toEqual([ref("MandatoryConstraint", "constraint-0")]);
    expect(result.dependency_closure).toEqual(expect.arrayContaining([ref("F4NoPreservingPathReview", "constraint-0-negative"),
      ref("AtomicRootCause", "constraint-0-cause"), ref("AuthoritativeSource", legal), ref("Evidence", "source")]));
    expect(result.trace.constraints[0].path_branch).toBe("complete_internal_external_review_no_preserving_path");
  });
  it("requires positive essential-hypothesis evidence and local coherence for a blocker projection", () => {
    const unknown = run({ constraints: [{ level: 1, review: true, essential: "UNKNOWN" }] });
    expect(output(unknown, "CONSTRAINTS_MIN")).toBe(1);
    expect(unknown.consumer_bindings.prohibitions_proven).toEqual([]);
    const contradicted = run({ constraints: [{ level: 1, review: true }], materialConflict: true });
    expect(output(contradicted, "CONSTRAINTS_MIN")).toBeNull();
    expect(contradicted.consumer_bindings.prohibitions_proven).toEqual([]);
  });
  it("excludes a confirmed linked consequence without converting an unreconciled outcome into a 5", () => {
    const linked = run({ constraints: [{ level: 4, owner: "F1" }], materialConflict: true });
    expect(linked.trace.constraints[0].excluded_foreign_owner).toBe(true);
    expect(output(linked, "COMPLETE_REVIEW_NO_MATERIAL_CONSTRAINT")).toBe(5);
    expect(output(run({ constraints: [{ level: 4, owner: "F1" }] }), "COMPLETE_REVIEW_NO_MATERIAL_CONSTRAINT")).toBeNull();
  });
  it("binds every F4 rule selector to a runtime projection", () => {
    const result = run({ constraints: [{ level: 4 }] });
    const binding = result.consumer_bindings;
    expect(result.consumer_manifest).toHaveLength(22);
    for (const consumer of result.consumer_manifest) {
      const projection = consumer.rule_id === id("DOMAIN_COMPLETENESS") ? binding.domain_completeness
        : consumer.rule_id === id("COMPLETE_REVIEW_NO_MATERIAL_CONSTRAINT") ? binding.complete_review_conditions
          : consumer.rule_id === id("COMPLIANT_PATH") || consumer.rule_id === id("CONSTRAINT_EFFECT") ? binding.per_constraint[0] : binding;
      expect(Object.hasOwn(projection, consumer.selector), consumer.selector).toBe(true);
    }
    expect(result.input_consumer_manifest.map(item => item.name)).toEqual(
      ["constraint_domain_reviews.items", "item.domain_review_outcome"]);
    expect(result.required_input_projection.constraint_domain_reviews.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ domain_review_outcome: "CONSTRAINTS_IDENTIFIED" }),
    ]));
    expect(binding.constraint_collection_required).toBe(true);
    expect(run({ omitConstraints: true }).consumer_bindings.constraint_collection_required).toBe(false);
  });
  it("recomputes registered outputs under exact version, value, snapshot, stage, time and dependency closure", () => {
    const result = run({ constraints: [{ level: 4 }, { level: 2 }] });
    expect(result.producers).toHaveLength(6);
    expect(result.consumer_manifest).toEqual(expect.arrayContaining([
      expect.objectContaining({ rule_id: id("CONSTRAINT_EFFECT"), selector: "effect", producer_refs: [f4Descriptors.constraints.replace("inputs/mandatory_constraints", "rules/" + id("COMPLIANT_PATH"))] }),
      expect.objectContaining({ rule_id: id("CONSTRAINTS_MIN"), selector: "all_applicable_constraint_scores" }),
      expect.objectContaining({ rule_id: id("REGULATORY_ORGANIZATIONAL_CONSTRAINTS"), selector: "complete_review_with_material_constraints" }),
    ]));
    const valid = {
      input_snapshot_ref: result.input_snapshot_ref, input_snapshot_sha256: result.input_snapshot_sha256,
      assessment_time: result.assessment_time, evaluation_stage: stage,
      rule_id: id("CONSTRAINTS_MIN"), rule_version: "2.0", config_sha256: result.config_sha256,
      context_ref: result.context_ref, value: 2, dependency_closure: result.dependency_closure,
    };
    expect(result.verifyDerived(valid)).toBe(true);
    for (const producer of result.producers.filter(producer => producer.value !== null)) {
      expect(result.verifyDerived({ ...valid, rule_id: producer.rule_id, value: producer.value })).toBe(true);
    }
    expect(result.verifyDerived({ ...valid, dependency_closure: [...valid.dependency_closure].reverse() })).toBe(true);
    for (const invalid of [{ value: 5 }, { rule_id: id("UNKNOWN") }, { rule_version: "3.0" },
      { input_snapshot_ref: ref("InputSnapshot", "other") }, { input_snapshot_sha256: "0".repeat(64) }, { config_sha256: "0".repeat(64) },
      { assessment_time: "2026-11-26T12:01:00+03:00" }, { evaluation_stage: "VERIFIED_SCORE" },
      { context_ref: ref("AssessmentContext", "other") }, { dependency_closure: valid.dependency_closure.slice(1) },
      { dependency_closure: [...valid.dependency_closure, valid.dependency_closure[0]] },
      { dependency_closure: [...valid.dependency_closure, ref("Evidence", "invented")] }]) {
      expect(result.verifyDerived({ ...valid, ...invalid })).toBe(false);
    }
    expect(run({ constraints: [{ level: 4 }, { level: 2 }], reverse: true }).input_snapshot_sha256).toBe(result.input_snapshot_sha256);
  });
});
