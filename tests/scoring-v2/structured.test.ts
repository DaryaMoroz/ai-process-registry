
import { describe, expect, it } from "vitest";
import { f5Descriptors } from "../../src/server/scoring-v2/f5-inputs";
import { validateStructuredValue } from "../../src/server/scoring-v2/structured";

describe("structured descriptor registry", () => {
  it("rejects the legacy F5 collection without versioned qualification", () => {
    const evidence = { record_type: "Evidence", id: "e", version: "1" };
    expect(validateStructuredValue(f5Descriptors.effects, {
      items: [{
        effect_id: "effect", defined_outcome_change: "change", role: "PRIMARY",
        scope_link: { record_type: "AssessmentScope", id: "s", version: "1" },
        expected_effect_defined: true, confirmation_ref: { record_type: "ConfirmationRecord", id: "c", version: "1" },
        evidence_refs: [evidence],
      }],
      completeness: "COMPLETE", completeness_evidence_refs: [evidence],
    })).toBe(false);
  });
  it("rejects an unregistered descriptor", () => {
    expect(validateStructuredValue("#/criteria/F1/inputs/unknown_structured_input", {})).toBe(false);
  });
});
