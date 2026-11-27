import { EvaluationBudget, KernelFailure } from "./arithmetic";
import type { EvidenceRef, GateOutcome, Truth } from "./confirmation-eligibility";
import { immutable } from "./model";

export const roles = [
  "process_owner", "executor", "data_owner", "system_owner", "IT", "technical_expert",
  "information_security", "legal_expert", "regulatory_owner", "external_authority_representative", "analyst", "other",
] as const;
export type DomainRole = typeof roles[number];
export type HumanPolicyMode = "ANY_OF_ROLE_GROUP" | "ALL_OF_ROLE_GROUPS" | "AUTHORITATIVE_SOURCE_OR_ROLE";

type Group = readonly DomainRole[];
type Candidate = Readonly<{ actor: string; binding: EvidenceRef; role: DomainRole; gate: GateOutcome }>;

function completeAssignment(
  groups: readonly Group[], candidates: readonly Candidate[], distinct: boolean,
  allowUnknown: boolean, budget: EvaluationBudget,
): (Candidate | undefined)[] {
  const assigned = new Array<Candidate | undefined>(groups.length);
  const occupied = new Map<string, number>();
  const keyOf = (candidate: Candidate) => distinct ? candidate.actor : JSON.stringify([candidate.binding.id, candidate.binding.version]);
  for (const start of groups.keys()) {
    const queue = [start];
    const seenGroups = new Set(queue);
    const seenKeys = new Set<string>();
    const parent = new Map<number, { previousGroup: number; candidate: Candidate }>();
    for (let i = 0; i < queue.length; i++) {
      const group = queue[i];
      let free: Candidate | undefined;
      for (const candidate of candidates) {
        budget.visit();
        if (!(candidate.gate.truth === "TRUE" || allowUnknown && candidate.gate.truth === "UNKNOWN")
          || !groups[group].includes(candidate.role)) continue;
        const key = keyOf(candidate);
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        const previous = occupied.get(key);
        if (previous === undefined) { free = candidate; break; }
        if (!seenGroups.has(previous)) {
          seenGroups.add(previous);
          parent.set(previous, { previousGroup: group, candidate });
          queue.push(previous);
        }
      }
      if (!free) continue;
      let cursor = group;
      let candidate = free;
      for (;;) {
        budget.visit();
        assigned[cursor] = candidate;
        occupied.set(keyOf(candidate), cursor);
        const edge = parent.get(cursor);
        if (!edge) break;
        cursor = edge.previousGroup;
        candidate = edge.candidate;
      }
      break;
    }
    if (!assigned[start]) break;
  }
  return assigned;
}

/** Candidates are results of evaluated human gates for this proposition, not an external input DTO. */
export function evaluateHumanRoleGroups(
  policy: Readonly<{ mode: HumanPolicyMode; role_groups: readonly Group[]; distinct_actor_required: boolean }>,
  candidates: readonly Candidate[], permittedRoles: readonly DomainRole[], budget: EvaluationBudget,
) {
  budget.visit();
  if (policy.role_groups.length > 10_000 || candidates.length > 10_000) {
    throw new KernelFailure("EXECUTION_LIMIT_EXCEEDED", "Role policy collection exceeds numeric-profile-v1.");
  }
  const groups = policy.role_groups.map(group => [...group].sort());
  const groupKey = (group: Group) => group.join(",");
  groups.sort((left, right) => groupKey(left) < groupKey(right) ? -1 : groupKey(left) > groupKey(right) ? 1 : 0);
  if (policy.mode === "ANY_OF_ROLE_GROUP" && groups.length !== 1 || groups.length === 0
    || typeof policy.distinct_actor_required !== "boolean"
    || groups.some(group => group.length === 0 || new Set(group).size !== group.length
      || group.some(role => role === "other" || !permittedRoles.includes(role)))) {
    return immutable({ truth: "FALSE" as Truth, reasons: ["INVALID_INPUT"], evidenceRefs: [] as EvidenceRef[], assignment: [] as EvidenceRef[] });
  }

  const ordered = [...candidates].sort((a, b) => {
    const left = JSON.stringify([a.actor, a.binding.id, a.binding.version]);
    const right = JSON.stringify([b.actor, b.binding.id, b.binding.version]);
    return left < right ? -1 : left > right ? 1 : 0;
  });
  const known = completeAssignment(groups, ordered, policy.distinct_actor_required, false, budget);
  const satisfied = known.filter(Boolean).length === groups.length;
  const possible = satisfied || completeAssignment(groups, ordered, policy.distinct_actor_required, true, budget).filter(Boolean).length === groups.length;
  const presentRoles = new Set(ordered.map(candidate => candidate.role));
  const missingGroup = groups.some(group => !group.some(role => presentRoles.has(role)));
  const truth: Truth = satisfied ? "TRUE" : possible || missingGroup ? "UNKNOWN" : "FALSE";
  const refs = new Map<string, EvidenceRef>();
  for (const candidate of ordered) {
    for (const ref of candidate.gate.evidenceRefs) refs.set(JSON.stringify([ref.record_type, ref.id, ref.version]), { ...ref });
  }
  return immutable({
    truth,
    reasons: satisfied ? [] : [...new Set(["INSUFFICIENT_EVIDENCE", ...ordered.flatMap(candidate => candidate.gate.reasons)])].sort(),
    evidenceRefs: [...refs.values()],
    assignment: satisfied ? known.filter(candidate => candidate !== undefined).map(candidate => ({ ...candidate.binding })) : [],
  });
}
