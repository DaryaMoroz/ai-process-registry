import { at, immutable, record } from "./model";
import { isValidatedRuntimeConfig, type ValidatedRuntimeConfig } from "./validator";

const ruleId = "CONFIRMATION_ELIGIBILITY_v2.0";
const rulePath = "/confirmation_policy/rules/CONFIRMATION_ELIGIBILITY_v2.0";
const profile = "confirmation-eligibility-outcome-v1";

export type ConfirmationBasis = "HUMAN_CONFIRMATION" | "AUTHORITATIVE_SOURCE_ATTESTATION";
export type Truth = "TRUE" | "FALSE" | "UNKNOWN";
export type EvidenceRef = Readonly<{ record_type: string; id: string; version: string; content_hash?: string }>;
export type GateOutcome = Readonly<{
  truth: Truth;
  reasons: readonly string[];
  evidenceRefs: readonly EvidenceRef[];
}>;

function closedNonemptyStrings(values: readonly string[]): boolean {
  return Array.isArray(values) && [...values].every(value => typeof value === "string" && value.length > 0);
}

function validRef(ref: EvidenceRef): boolean {
  if (!record(ref)) return false;
  const required = ["record_type", "id", "version"];
  return required.every(key => Object.hasOwn(ref, key))
    && Object.keys(ref).every(key => required.includes(key) || key === "content_hash")
    && closedNonemptyStrings(Object.values(ref));
}

/** Called with gate outcomes computed by the kernel after selecting the confirmation basis. */
export function finishConfirmationEligibilityV2(
  config: ValidatedRuntimeConfig,
  basis: ConfirmationBasis,
  evaluatedGates: Readonly<Record<string, GateOutcome>>,
) {
  if (!isValidatedRuntimeConfig(config)) throw new TypeError("Expected an issued v2 config.");
  if (basis !== "HUMAN_CONFIRMATION" && basis !== "AUTHORITATIVE_SOURCE_ATTESTATION") {
    throw new TypeError("Expected a selected confirmation basis.");
  }
  const rule = config.rules.find(rule => rule.id === ruleId && rule.sourcePath === rulePath);
  const policy = at(config.capture.value, "/confirmation_policy");
  const definitions = record(policy) ? policy.basis_definitions : undefined;
  const definition = record(definitions) ? definitions[basis] : undefined;
  const names = record(definition) ? definition.required_predicates : undefined;
  if (rule?.effectiveOutputType !== "boolean" || !Array.isArray(names) || names.length === 0
    || !names.every((name): name is string => typeof name === "string")) {
    throw new TypeError("Confirmation eligibility contract is missing.");
  }
  if (!record(evaluatedGates) || Object.keys(evaluatedGates).length !== names.length
    || !names.every(name => Object.hasOwn(evaluatedGates, name))) {
    throw new TypeError("Expected exactly the evaluated gates for the selected basis.");
  }
  const predicates = names.map((name, index) => {
    const gate = evaluatedGates[name];
    if (!record(gate) || !Object.hasOwn(gate, "truth") || !Object.hasOwn(gate, "reasons")
      || !Object.hasOwn(gate, "evidenceRefs")
      || (gate.truth !== "TRUE" && gate.truth !== "FALSE" && gate.truth !== "UNKNOWN")
      || !closedNonemptyStrings(gate.reasons) || (gate.truth === "UNKNOWN" && gate.reasons.length === 0)
      || !Array.isArray(gate.evidenceRefs) || ![...gate.evidenceRefs].every(validRef)) {
      throw new TypeError("Invalid confirmation gate outcome.");
    }
    return {
      name,
      sourcePath: `/confirmation_policy/basis_definitions/${basis}/required_predicates/${index}`,
      truth: gate.truth,
      reasons: [...gate.reasons],
      evidenceRefs: gate.evidenceRefs.map(ref => ({ ...ref })),
    };
  });
  const truth = predicates.some(gate => gate.truth === "FALSE") ? "FALSE"
    : predicates.every(gate => gate.truth === "TRUE") ? "TRUE" : "UNKNOWN";
  const eligible = truth === "TRUE";
  return immutable({
    eligible,
    trace: {
      profile, ruleId, basis, truth,
      sourcePath: rulePath,
      selectedBranchPath: `${rulePath}/definition/rows/${basis === "HUMAN_CONFIRMATION" ? 0 : 1}`,
      specRefs: [...rule.specRefs],
      configSha256: config.packageIdentity.configSha256,
      predicates,
    },
  });
}
