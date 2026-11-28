import { EvaluationBudget, KernelFailure } from "./arithmetic";
import { assessmentSnapshotHash, bindAssessmentV2 } from "./binder";
import { anyRef, compareTime, hash, plain, refKey, sameRef, type TypedRef } from "./input-data";
import { loadConfigV2, sha256, type PackageIdentity } from "./loader";
import { immutable } from "./model";
import { NUMERIC_PROFILE } from "./profile";
import { canonicalScoringJson, evaluateV2, resultHash } from "./rule-engine";
import { choose, need, output } from "./rule-execution";
import { B2_PROFILE, isValidatedRuntimeConfig, validateConfigV2, type ValidatedRuntimeConfig } from "./validator";

const archiveFormat = "registry.scoring-v2.archive.v1";
const maxArchiveBytes = 128 * 1024 * 1024;
const maxReplayDepth = 64;
type Bound = Extract<ReturnType<typeof bindAssessmentV2>, { ok: true }>["bound"];
type Success = Extract<ReturnType<typeof evaluateV2>, { ok: true }>;
type Criterion = Success["criteria"][number];
type ArchivedCriterion = Omit<Criterion, "result_origin"> & { result_origin: "RECALCULATED" }
  | Omit<Criterion, "result_origin"> & { result_origin: "REUSED"; reused_from_snapshot_ref: TypedRef;
    reused_from_criterion_result_ref: TypedRef; reuse_proof: { closure_sha256: string; source_archive_sha256: string;
      rule_id: string; pointer: string; spec_refs: readonly string[] } };
type ArchivedResult = Omit<Success, "criteria"> & { criteria: readonly ArchivedCriterion[] };
type ArchiveFailure = { ok: false; code: "NOT_REPRODUCIBLE" | "SNAPSHOT_IDENTITY_CONFLICT" | "REQUEST_FAILED"; reason: string };
export type SnapshotArchiveV2 = Readonly<{ sha256: string; payload: string }>;
export type RuntimeBuildV2 = Readonly<{ engine_version: string; build_sha256: string }>;

const fail = (code: ArchiveFailure["code"], reason: string): ArchiveFailure => Object.freeze({ ok: false, code, reason });

function compareRecords(items: readonly unknown[]) {
  return [...items].sort((a, b) => {
    const left = plain(a) && anyRef(a.ref) ? refKey(a.ref) : "";
    const right = plain(b) && anyRef(b.ref) ? refKey(b.ref) : "";
    return left < right ? -1 : left > right ? 1 : 0;
  });
}

function proofFor(bound: Bound, result: Success, criterion: Criterion, budget: EvaluationBudget) {
  const { snapshot, request } = bound;
  const base = { mode: result.mode, context: snapshot.context, versions: snapshot.versions,
    assessment_time: request.assessment_time, stage: "evidence_stage" in result ? result.evidence_stage : null,
    criterion_id: criterion.criterion_id, root_rule_id: criterion.root_rule_id, package: result.package_identity };
  if (result.mode !== "VALUE" || !("inputs" in criterion.trace)) {
    // The feasibility universe includes evidence that may create a new blocker or change selection.
    return resultHash({ ...base, universe_sha256: assessmentSnapshotHash(snapshot) });
  }
  const inputs = criterion.trace.inputs;
  const descriptors = [...new Set(inputs.dependencies.descriptorRefs)].sort();
  const selectedDescriptors = new Set(descriptors);
  const facts = compareRecords(snapshot.facts.filter(item => plain(item) && typeof item.descriptor_ref === "string"
    && selectedDescriptors.has(item.descriptor_ref)));
  const external = [snapshot.context.ref, ...facts.flatMap(item => plain(item) && anyRef(item.ref) ? [item.ref] : [])];
  if ("baseline_ref" in snapshot.context) external.push(snapshot.context.baseline_ref, snapshot.context.fact_snapshot_ref);
  const dependencies = bound.authority.dependencyClosure(
    [...inputs.dependencies.refs, ...snapshot.conflict_disposition_refs, ...snapshot.atomic_cause_refs], budget, external);
  if (dependencies.missing.length) return null;
  const byTypeAndId = new Set(dependencies.refs.map(ptr => JSON.stringify([ptr.record_type, ptr.id])));
  const authority = compareRecords(snapshot.authority_records.filter(item => plain(item) && anyRef(item.ref)
    && byTypeAndId.has(JSON.stringify([item.ref.record_type, item.ref.id]))));
  return resultHash({ ...base, descriptors, facts, authority,
    conflict_disposition_refs: [...snapshot.conflict_disposition_refs].map(refKey).sort(),
    atomic_cause_refs: [...snapshot.atomic_cause_refs].map(refKey).sort() });
}

function buildMatches(build: RuntimeBuildV2, bound: Bound) {
  return plain(build) && hash(build.build_sha256) && build.engine_version === bound.snapshot.versions.engine_version;
}

function findingRule(config: ValidatedRuntimeConfig, code: string) {
  const found = config.rules.find(rule => rule.sourcePath === "/dependency_rules/rules/" + code + "_v2.0");
  if (!found) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Missing lifecycle rule " + code);
  return found;
}

type SourceRef = Readonly<{ ref: TypedRef; sha256: string }>;
type PreparedSnapshot = {
  archive: SnapshotArchiveV2;
  bound: Bound;
  result: ArchivedResult;
  proofs: Readonly<Record<string, string | null>>;
  criterionDigests: Readonly<Record<string, string>>;
};
type Opened = { ok: true; prepared: PreparedSnapshot } | ArchiveFailure;

function hasIdentityConflict(current: Bound, old: Bound) {
  return sameRef(current.snapshot.ref, old.snapshot.ref)
    && current.request.input_snapshot_sha256 !== old.request.input_snapshot_sha256
    || Object.entries(current.recordIdentityHashes).some(([ref, digest]) =>
      Object.hasOwn(old.recordIdentityHashes, ref) && old.recordIdentityHashes[ref] !== digest);
}

function withOrigins(bound: Bound, fresh: Success, config: ValidatedRuntimeConfig, prior: readonly PreparedSnapshot[], budget: EvaluationBudget) {
  const proofs = Object.fromEntries(fresh.criteria.map(item => [item.criterion_id, proofFor(bound, fresh, item, budget)]));
  const activated = new Map<string, SourceRef>();
  const rule = findingRule(config, "SNAPSHOT_REUSE");
  const criteria = fresh.criteria.map((criterion): ArchivedCriterion => {
    const closureHash = proofs[criterion.criterion_id];
    const source = fresh.mode === "SCREENING" || closureHash === null ? undefined : prior.find(item =>
      item.result.mode === fresh.mode && item.proofs[criterion.criterion_id] === proofs[criterion.criterion_id]
      && item.result.criteria.some(previous => previous.criterion_id === criterion.criterion_id && previous.score === criterion.score));
    const branch = choose(rule.ir, {
      all_dependency_versions_context_policies_compatible: !!source,
      no_new_affecting_conflict_owner_applicability_dependency_change: !!source && !criterion.affecting_conflict,
      source_snapshot_and_concrete_result_provenance_present: !!source?.criterionDigests[criterion.criterion_id],
    }, budget);
    const origin = output(branch.selected);
    if (origin === "RECALCULATED") return criterion;
    if (origin !== "REUSED" || !source || closureHash === null) throw new KernelFailure("INTERNAL_EXECUTION_FAILURE", "Invalid reuse disposition.");
    const previous = source.result.criteria.find(item => item.criterion_id === criterion.criterion_id)!;
    const sourceDigest = source.criterionDigests[criterion.criterion_id];
    activated.set(refKey(source.result.snapshot_ref), { ref: source.result.snapshot_ref, sha256: source.archive.sha256 });
    return { ...criterion, score: previous.score, result_origin: "REUSED" as const,
      reused_from_snapshot_ref: source.result.snapshot_ref,
      reused_from_criterion_result_ref: { record_type: "CriterionResult", id: sourceDigest, version: "1" },
      reuse_proof: { closure_sha256: closureHash, source_archive_sha256: source.archive.sha256,
        rule_id: rule.id, pointer: branch.selected.sourcePath, spec_refs: rule.specRefs } };
  });
  const { semantic_result_hash: freshHash, ...base } = fresh;
  const payload = { ...base, criteria };
  const result: ArchivedResult = activated.size
    ? { ...payload, semantic_result_hash: resultHash(payload) } : { ...fresh, semantic_result_hash: freshHash };
  return { result, proofs, used: [...activated.values()], criterionDigests: Object.fromEntries(criteria.map(item => [item.criterion_id, resultHash(item)])) };
}

function readArchive(archive: SnapshotArchiveV2): Record<string, unknown> | null {
  if (!plain(archive) || !hash(archive.sha256) || typeof archive.payload !== "string"
    || Buffer.byteLength(archive.payload, "utf8") > maxArchiveBytes || sha256(archive.payload) !== archive.sha256) return null;
  try {
    const value: unknown = JSON.parse(archive.payload);
    return plain(value) && value.format === archiveFormat ? value : null;
  } catch {
    return null;
  }
}

function archivedConfig(payload: Record<string, unknown>, pkg: PackageIdentity) {
  const artifact = payload.artifact;
  if (!plain(artifact) || typeof artifact.bytes !== "string" || !hash(artifact.raw_sha256) || !Array.isArray(artifact.sources)) return null;
  const bytes = Buffer.from(artifact.bytes, "base64");
  if (sha256(bytes) !== artifact.raw_sha256) return null;
  const sources = [];
  for (const entry of artifact.sources) {
    if (!plain(entry) || typeof entry.name !== "string" || typeof entry.bytes !== "string" || !hash(entry.raw_sha256)) return null;
    const bytes = Buffer.from(entry.bytes, "base64");
    if (sha256(bytes) !== entry.raw_sha256) return null;
    sources.push({ name: entry.name, bytes });
  }
  const loaded = loadConfigV2({ sourceLocator: "immutable-v2-archive", bytes, sources }, pkg);
  if (!loaded.ok) return null;
  const validated = validateConfigV2(loaded.candidate);
  return validated.ok ? validated.config : null;
}

function open(source: SnapshotArchiveV2, pool: ReadonlyMap<string, SnapshotArchiveV2>, expected: PackageIdentity,
  build: RuntimeBuildV2, cache: Map<string, PreparedSnapshot>, visiting: Set<string>, budget: EvaluationBudget): Opened {
  budget.visit();
  const cached = cache.get(source.sha256);
  if (cached) return { ok: true, prepared: cached };
  if (visiting.has(source.sha256) || visiting.size >= maxReplayDepth) return fail("NOT_REPRODUCIBLE", "Invalid archive dependency graph.");
  const payload = readArchive(source);
  if (!payload || !plain(payload.package_identity) || !plain(payload.build) || !plain(payload.compiler_profile)
    || !plain(payload.numeric_profile) || !plain(payload.proofs) || typeof payload.result !== "string"
    || resultHash(payload.package_identity) !== resultHash(expected) || resultHash(payload.build) !== resultHash(build)
    || resultHash(payload.compiler_profile) !== resultHash(B2_PROFILE) || resultHash(payload.numeric_profile) !== resultHash(NUMERIC_PROFILE)
    || !Array.isArray(payload.reuse_sources)) return fail("NOT_REPRODUCIBLE", "Missing or incompatible execution identity.");
  const config = archivedConfig(payload, expected);
  if (!config) return fail("NOT_REPRODUCIBLE", "Captured package bytes failed pinning.");
  const bound = bindAssessmentV2(payload.request, config);
  if (!bound.ok || !buildMatches(build, bound.bound)) return fail("NOT_REPRODUCIBLE", "Captured input failed validation.");
  const order = [...new Set(bound.bound.request.reuse_candidate_refs.map(refKey))];
  const requested = new Set(order);
  visiting.add(source.sha256);
  try {
    const ancestors: PreparedSnapshot[] = [];
    const seen = new Set<string>();
    for (const entry of payload.reuse_sources) {
      if (!plain(entry) || !hash(entry.sha256) || !anyRef(entry.ref) || !requested.has(refKey(entry.ref))
        || sameRef(entry.ref, bound.bound.request.proposed_snapshot_identity) || seen.has(refKey(entry.ref))) {
        return fail("NOT_REPRODUCIBLE", "Invalid source origin.");
      }
      seen.add(refKey(entry.ref));
      const archive = pool.get(entry.sha256);
      if (!archive) return fail("NOT_REPRODUCIBLE", "Required source archive is absent.");
      const ancestor = open(archive, pool, expected, build, cache, visiting, budget);
      if (!ancestor.ok || !sameRef(ancestor.prepared.result.snapshot_ref, entry.ref)
        || hasIdentityConflict(bound.bound, ancestor.prepared.bound)) {
        return fail("NOT_REPRODUCIBLE", "Source origin failed validation.");
      }
      ancestors.push(ancestor.prepared);
    }
    const fresh = evaluateV2(bound.bound.request, config);
    if (!fresh.ok) return fail("NOT_REPRODUCIBLE", "Captured evaluation failed.");
    const byRef = new Map(ancestors.map(item => [refKey(item.result.snapshot_ref), item]));
    const rebuilt = withOrigins(bound.bound, fresh, config, order.flatMap(key => byRef.has(key) ? [byRef.get(key)!] : []), budget);
    if (payload.result !== canonicalScoringJson(rebuilt.result)) return fail("NOT_REPRODUCIBLE", "Captured result differs.");
    if (resultHash(payload.proofs) !== resultHash(rebuilt.proofs) || resultHash(payload.reuse_sources) !== resultHash(rebuilt.used)) {
      return fail("NOT_REPRODUCIBLE", "Captured closure proofs or source origins differ.");
    }
    const result = immutable({ archive: source, bound: bound.bound, result: rebuilt.result,
      proofs: rebuilt.proofs, criterionDigests: rebuilt.criterionDigests });
    cache.set(source.sha256, result);
    return { ok: true, prepared: result };
  } finally {
    visiting.delete(source.sha256);
  }
}

/** Storage can persist this canonical, content-addressed record as a single immutable unit. */
export function archiveSnapshotV2(request: unknown, config: ValidatedRuntimeConfig, build: RuntimeBuildV2,
  sourceArchives: readonly SnapshotArchiveV2[] = []) {
  if (!isValidatedRuntimeConfig(config)) return fail("REQUEST_FAILED", "Scoring configuration is unavailable.");
  const binding = bindAssessmentV2(request, config);
  if (!binding.ok) return fail("REQUEST_FAILED", binding.code);
  const { bound } = binding;
  if (!buildMatches(build, bound)) return fail("REQUEST_FAILED", "Scoring build identity mismatch.");
  const budget = new EvaluationBudget();
  try {
    const sourcePool = new Map(sourceArchives.map(source => [source.sha256, source]));
    const requested = bound.request.reuse_candidate_refs;
    const valid = new Map<string, PreparedSnapshot>();
    const ambiguous = new Set<string>();
    const cache = new Map<string, PreparedSnapshot>();
    let retry: PreparedSnapshot | undefined;
    for (const archive of sourcePool.values()) {
      const candidate = readArchive(archive);
      if (!candidate || !plain(candidate.request) || !anyRef(candidate.request.proposed_snapshot_identity)) continue;
      const ref = candidate.request.proposed_snapshot_identity;
      if (sameRef(ref, bound.request.proposed_snapshot_identity)) {
        if (canonicalScoringJson(candidate.request) === canonicalScoringJson(bound.request)) {
          const sameInvocation = open(archive, sourcePool, config.packageIdentity, build, cache, new Set(), budget);
          if (sameInvocation.ok && !retry) { retry = sameInvocation.prepared; continue; }
        }
        return fail("SNAPSHOT_IDENTITY_CONFLICT", "A new assessment requires a distinct snapshot identity.");
      }
      // Every verified archive in the supplied history participates in identity checks.
      const previous = open(archive, sourcePool, config.packageIdentity, build, cache, new Set(), budget);
      if (!previous.ok) continue;
      if (hasIdentityConflict(bound, previous.prepared.bound)) {
        return fail("SNAPSHOT_IDENTITY_CONFLICT", "Captured input or context identity has conflicting content.");
      }
      if (!requested.some(item => sameRef(item, ref))) continue;
      const key = refKey(ref);
      if (valid.has(key)) ambiguous.add(key);
      valid.set(key, previous.prepared);
    }
    if (retry) return immutable({ ok: true as const, result: retry.result, archive: retry.archive });
    const prior = [...new Set(requested.map(refKey))].flatMap(key => !ambiguous.has(key) && valid.has(key) ? [valid.get(key)!] : []);
    const fresh = evaluateV2(bound.request, config);
    if (!fresh.ok) return fail("REQUEST_FAILED", fresh.code);
    const evaluated = withOrigins(bound, fresh, config, prior, budget);
    const captured = config.capture;
    const payload = canonicalScoringJson({ format: archiveFormat, package_identity: config.packageIdentity,
      compiler_profile: config.profile, numeric_profile: NUMERIC_PROFILE, build,
      artifact: { bytes: captured.rawBytesBase64, raw_sha256: captured.rawSha256, sources: captured.sources.map(source => ({
        name: source.name, bytes: source.rawBytesBase64, raw_sha256: source.rawSha256,
      })) },
      request: bound.request, proofs: evaluated.proofs, result: canonicalScoringJson(evaluated.result), reuse_sources: evaluated.used });
    if (Buffer.byteLength(payload, "utf8") > maxArchiveBytes) return fail("REQUEST_FAILED", "Archive resource limit exceeded.");
    return immutable({ ok: true as const, result: evaluated.result, archive: { sha256: sha256(payload), payload } });
  } catch (error) {
    if (error instanceof KernelFailure) return fail("REQUEST_FAILED", error.code);
    if (error instanceof TypeError || error instanceof RangeError) return fail("REQUEST_FAILED", "Malformed archived input.");
    throw error;
  }
}

export function replaySnapshotV2(archive: SnapshotArchiveV2, expected: PackageIdentity, build: RuntimeBuildV2,
  sourceArchives: readonly SnapshotArchiveV2[] = []) {
  try {
    const pool = new Map(sourceArchives.map(source => [source.sha256, source]));
    const result = open(archive, pool, expected, build, new Map(), new Set(), new EvaluationBudget());
    return result.ok ? immutable({ ok: true as const, result: result.prepared.result, archive }) : result;
  } catch (error) {
    if (error instanceof KernelFailure || error instanceof TypeError || error instanceof RangeError) {
      return fail("NOT_REPRODUCIBLE", "Archived execution could not be reproduced.");
    }
    throw error;
  }
}

/** Plan new evaluations from explicit archived authority and a fresh captured invocation. */
export function planAuthorityInvalidationV2(source: SnapshotArchiveV2, nextRequest: unknown, config: ValidatedRuntimeConfig,
  build: RuntimeBuildV2, ancestors: readonly SnapshotArchiveV2[] = []) {
  if (!isValidatedRuntimeConfig(config)) return fail("REQUEST_FAILED", "Scoring configuration is unavailable.");
  const next = bindAssessmentV2(nextRequest, config);
  if (!next.ok) return fail("REQUEST_FAILED", next.code);
  if (!buildMatches(build, next.bound)) return fail("REQUEST_FAILED", "Scoring build identity mismatch.");
  const budget = new EvaluationBudget();
  const prior = open(source, new Map(ancestors.map(item => [item.sha256, item])), config.packageIdentity, build, new Map(), new Set(), budget);
  if (!prior.ok) return prior;
  if (hasIdentityConflict(next.bound, prior.prepared.bound)
    || sameRef(next.bound.request.proposed_snapshot_identity, prior.prepared.result.snapshot_ref)) {
    return fail("SNAPSHOT_IDENTITY_CONFLICT", "Invalidation requires distinct changed input and result identities.");
  }
  const old = prior.prepared.bound.snapshot;
  const changes = next.bound.snapshot.authority_records.flatMap(record => {
    if (!plain(record) || !anyRef(record.ref) || !["ActorRoleBinding", "AuthorityGrant", "CapabilityGrant"].includes(record.ref.record_type)
      || next.bound.authority.invalid(record.ref)) return [];
    const ptr = record.ref;
    const state = ptr.record_type === "ActorRoleBinding" ? record.binding_status : record.status;
    if (state !== "INVALIDATED" && state !== "REVOKED") return [];
    const previous = old.authority_records.filter(entry => plain(entry) && anyRef(entry.ref)
      && entry.ref.record_type === ptr.record_type && entry.ref.id === ptr.id && resultHash(entry) !== resultHash(record));
    const priorKeys = new Set(previous.flatMap(entry => plain(entry) && anyRef(entry.ref) ? [refKey(entry.ref)] : []));
    const affected = prior.prepared.result.criteria.filter(item => item.dependency_closure.some(dependency => priorKeys.has(refKey(dependency))))
      .map(item => item.criterion_id);
    if (!affected.length) return [];
    const rule = findingRule(config, "CONFIRMATION_INVALIDATION");
    const branch = choose(rule.ir, { authority_status: state }, budget);
    const history = output(need(branch.selected, "history"));
    const action = state === "INVALIDATED" ? output(need(branch.selected, "current_eligibility")) : output(need(branch.selected, "new_confirmations"));
    return [{ authority_ref: ptr, state, history, action, affected_criteria: affected,
      cascade: state === "INVALIDATED" ? output(need(branch.selected, "cascade")) : [],
      rule_id: rule.id, pointer: branch.selected.sourcePath }];
  });
  const changedTime = compareTime(prior.prepared.bound.request.assessment_time, next.bound.request.assessment_time) !== 0;
  return immutable({ ok: true as const, historical_snapshot_ref: prior.prepared.result.snapshot_ref,
    candidate_snapshot_ref: next.bound.request.proposed_snapshot_identity, assessment_time_changed: changedTime, changes });
}
