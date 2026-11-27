import { describe, expect, it } from "vitest";
import { finishConfirmationEligibilityV2, type ConfirmationBasis, type EvidenceRef, type GateOutcome } from "../../src/server/scoring-v2/confirmation-eligibility";
import { validateConfigV2 } from "../../src/server/scoring-v2/validator";
import { frozenCandidate } from "./mutations";

const validation = validateConfigV2(frozenCandidate());
if (!validation.ok) throw new Error("The frozen B2 package must compile.");
const config = validation.config;
const human = ["capability_CONFIRM", "binding_verified_authority_basis", "binding_active_at_confirmation", "binding_scope_match", "policy_satisfied"];
const source = ["source_admissible", "authority_domain_sufficient", "version_current_effective_for_content_period",
  "source_scope_match", "exact_attestation_verified", "policy_satisfied"];
const branches = [
  { basis: "HUMAN_CONFIRMATION", row: 0, names: human, recordType: "ActorRoleBinding" },
  { basis: "AUTHORITATIVE_SOURCE_ATTESTATION", row: 1, names: source, recordType: "AuthoritativeSource" },
] as const;

function gates(names: readonly string[], recordType: string): Record<string, GateOutcome> {
  return Object.fromEntries(names.map((name, index) => [name, {
    truth: "TRUE", reasons: [], evidenceRefs: [{ record_type: recordType, id: `ref-${index}`, version: "1" }],
  }]));
}

describe.each(branches)("confirmation compatibility for $basis", ({ basis, row, names, recordType }) => {
  it("allows only an all-TRUE branch and retains the evaluated source branch", () => {
    const input = gates(names, recordType);
    const result = finishConfirmationEligibilityV2(config, basis, input);
    expect(result.eligible).toBe(true);
    expect(result.trace.truth).toBe("TRUE");
    expect(result.trace.basis).toBe(basis);
    expect(result.trace.selectedBranchPath).toMatch(new RegExp(`/rows/${row}$`));
    expect(result.trace.predicates.map(predicate => predicate.name)).toEqual(names);
    expect(result.trace.configSha256).toBe(config.packageIdentity.configSha256);
    expect(result.trace.specRefs).toEqual(["SCORING_ENGINE_SPEC_V2_DRAFT.md:0.4:§6.1–6.2"]);
    expect(result.trace.predicates.every(predicate => predicate.evidenceRefs[0].record_type === recordType)).toBe(true);
    expect(JSON.stringify(finishConfirmationEligibilityV2(config, basis,
      Object.fromEntries(Object.entries(input).reverse())))).toBe(JSON.stringify(result));
  });

  it.each(names)("denies UNKNOWN %s with the original truth, reasons and evidence in trace", name => {
    const input = gates(names, recordType);
    const ref = { record_type: recordType, id: "unresolved", version: "1" };
    const evidenceRefs: EvidenceRef[] = [ref];
    const reasons = ["INSUFFICIENT_EVIDENCE", "CONTEXT_UNDEFINED"];
    input[name] = { truth: "UNKNOWN", reasons, evidenceRefs };
    const result = finishConfirmationEligibilityV2(config, basis, input);
    expect(result.eligible).toBe(false);
    expect(result.trace.truth).toBe("UNKNOWN");
    ref.id = "changed";
    reasons.length = 0;
    expect(result.trace.predicates.find(predicate => predicate.name === name)).toMatchObject({
      truth: "UNKNOWN", reasons: ["INSUFFICIENT_EVIDENCE", "CONTEXT_UNDEFINED"],
      evidenceRefs: [{ record_type: recordType, id: "unresolved", version: "1" }],
    });
    expect(Object.isFrozen(result.trace.predicates[0].evidenceRefs[0])).toBe(true);
  });

  it("keeps FALSE precedence without dropping a different UNKNOWN gate", () => {
    const input = gates(names, recordType);
    input[names[0]] = { ...input[names[0]], truth: "UNKNOWN", reasons: ["UNCONFIRMED_INPUT"] };
    input[names[1]] = { ...input[names[1]], truth: "FALSE", reasons: ["INELIGIBLE_EVIDENCE"] };
    const result = finishConfirmationEligibilityV2(config, basis, input);
    expect(result.eligible).toBe(false);
    expect(result.trace.truth).toBe("FALSE");
    expect(result.trace.predicates.slice(0, 2).map(predicate => predicate.truth)).toEqual(["UNKNOWN", "FALSE"]);
  });

  it("rejects incomplete, extra or malformed gate results", () => {
    const input = gates(names, recordType);
    expect(() => finishConfirmationEligibilityV2(config, basis, {})).toThrow(TypeError);
    expect(() => finishConfirmationEligibilityV2(config, basis, { ...input, eligible: input[names[0]] })).toThrow(TypeError);
    input[names[0]] = { ...input[names[0]], truth: "UNKNOWN", reasons: [] };
    expect(() => finishConfirmationEligibilityV2(config, basis, input)).toThrow(TypeError);
    input[names[0]] = { ...input[names[0]], truth: true as unknown as GateOutcome["truth"] };
    expect(() => finishConfirmationEligibilityV2(config, basis, input)).toThrow(TypeError);
  });
});

it("cannot apply the compatibility rule to a forged config or unknown basis", () => {
  const input = gates(human, "ActorRoleBinding");
  expect(() => finishConfirmationEligibilityV2({ ...config }, "HUMAN_CONFIRMATION", input)).toThrow(TypeError);
  expect(() => finishConfirmationEligibilityV2(config, "UNKNOWN" as ConfirmationBasis, input)).toThrow(TypeError);
});
