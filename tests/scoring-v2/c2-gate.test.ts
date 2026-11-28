import { describe, expect, it } from "vitest";
import { evaluateV2 } from "../../src/server/scoring-v2/rule-engine";
import { archiveSnapshotV2, replaySnapshotV2 } from "../../src/server/scoring-v2/snapshot-runtime";
import { sha256 } from "../../src/server/scoring-v2/loader";
import { config, fixture } from "./f1-fixtures";

const counters = ["F1", "F2", "F3"] as const;
const requirements = ["data_requirement_status", "integration_requirement_status", "technical_solution_requirement_status"] as const;
const profiles = ["data_existence_coverage_availability_quality", "integration_interface_system", "technical_maturity_validation"] as const;

describe("C2 requirement gate execution against frozen inputs", () => {
  it.each(counters)("%s requires every positive absence proof", criterion => {
    const index = counters.indexOf(criterion);
    const input = fixture({}, true, true);
    const descriptor = "#/criteria/" + criterion + "/inputs/" + requirements[index];
    input.facts.length = 0;
    input.facts.push(input.wrap("CONFIRMED_NOT_REQUIRED", descriptor));
    const absent = config.rules.find(rule => rule.id === criterion + "_CONFIRMED_NOT_REQUIRED_v2.0")!;
    for (const binding of absent.bindings) {
      const domain = binding.name === "absence_profile_dependency_confirmed" || binding.name === "absence_technical_uncertainty_confirmed"
        ? profiles[index] : "business_requirement_scope_criticality";
      input.facts.push(input.wrap(true, "#" + binding.sourcePath, "not_applicable", domain));
    }
    const positive = evaluateV2(input.request(), config);
    if (!positive.ok || positive.mode !== "FEASIBILITY") throw new Error(positive.ok ? positive.mode : positive.code);
    expect(positive.criteria[index]).toMatchObject({ score: 5, trace: { gate: { kind: "ABSENCE_SCORE_5" } } });
    expect(positive.criteria[index].dependency_closure.some(ref => ref.record_type === "ConfirmationRecord")).toBe(true);
    expect(positive.criteria[index].trace_ref.id).toMatch(/^[0-9a-f]{64}$/u);
    input.facts.pop();
    const unknown = evaluateV2(input.request(), config);
    if (!unknown.ok || unknown.mode !== "FEASIBILITY") throw new Error(unknown.ok ? unknown.mode : unknown.code);
    expect(unknown.criteria[index]).toMatchObject({ score: null, trace: { gate: { kind: "INSUFFICIENT" } } });
  });
});

it("V2D-C01 and V2D-C03 make an unknown or missing requirement insufficient", () => {
  const f = fixture({ emptyGroups: true }, true, true);
  for (const withUnknown of [false, true]) {
    f.facts.length = 0;
    if (withUnknown) for (let i = 0; i < counters.length; i++) {
      f.facts.push(f.wrap("UNKNOWN", "#/criteria/" + counters[i] + "/inputs/" + requirements[i]));
    }
    const result = evaluateV2(f.request(), config);
    if (!result.ok || result.mode !== "FEASIBILITY") throw new Error("Expected FEASIBILITY");
    expect(result.criteria.slice(0, 3).map(criterion => criterion.score)).toEqual([null, null, null]);
    expect(result.aggregate).toMatchObject({ known_count: 0, range_min: 5, range_max: 25 });
  }
});

it("V2D-C04 preserves contradiction between positive requirement facts", () => {
  const f = fixture();
  const status = "#/criteria/F1/inputs/data_requirement_status";
  const absence = f.wrap("CONFIRMED_NOT_REQUIRED", status);
  f.facts.push({ ...absence, ref: { ...absence.ref, version: "2" } });
  const result = evaluateV2(f.request(), config);
  if (!result.ok || result.mode !== "FEASIBILITY") throw new Error("Expected FEASIBILITY");
  expect(result.criteria[0]).toMatchObject({ score: null, reasons: expect.arrayContaining(["UNRESOLVED_SCORING_CONFLICT"]) });
});

it.each([[0, 1], [199, 1], [200, 2], [399, 2], [400, 3], [699, 3], [700, 4], [899, 4], [900, 5], [1000, 5],
  [-10, null], [1010, null]] as const)(
  "V2D-F1-01/V2D-F1-02 qualify exact coverage %i/1000 without rounding or clamping", (covered, expected) => {
    const f = fixture({ coverageCounts: { total: 1000, covered } });
    const result = evaluateV2(f.request(), config);
    if (!result.ok || result.mode !== "FEASIBILITY") throw new Error("Expected FEASIBILITY");
    expect(result.criteria[0].score).toBe(expected);
  }, 20_000);

it("C3 repeats a FEASIBILITY snapshot with unchanged closure and emits a new axis and origins", () => {
  const request = fixture({ critical: true, access: "UNKNOWN" }).request();
  const build = { engine_version: request.expected_versions.engine_version, build_sha256: sha256("c3 feasibility fixture") };
  const original = archiveSnapshotV2(request, config, build);
  if (!original.ok) throw new Error(original.reason);
  const newRef = { ...request.proposed_snapshot_identity, version: "2" };
  const next = archiveSnapshotV2({ ...request, proposed_snapshot_identity: newRef,
    reuse_candidate_refs: [request.proposed_snapshot_identity] }, config, build, [original.archive]);
  expect(next).toMatchObject({ ok: true, result: { snapshot_ref: newRef,
    criteria: expect.arrayContaining([expect.objectContaining({ criterion_id: "F1", result_origin: "REUSED", score: null })]),
    blockers: [{ type: "CRITICAL_DATA_UNAVAILABLE", status: "CONFIRMED" }] } });
  if (!next.ok) throw new Error(next.reason);
  expect(replaySnapshotV2(next.archive, config.packageIdentity, build, [original.archive])).toEqual(next);
}, 20_000);
