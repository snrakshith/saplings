import { createHash } from 'node:crypto';
const sha = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const commit = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const plain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Requirements are extracted only from actual package manifests. No invented engine support. */
export function runtimeRequirements(plan) {
  const result = [];
  for (const file of plan.files) {
    if (!/(^|\/)package\.json$/.test(file.path)) continue;
    const manifest = JSON.parse(file.content);
    if (!plain(manifest)) throw Error('Invalid package manifest');
    const engines = manifest.engines ?? {};
    if (!plain(engines)) throw Error('Invalid engine requirements');
    for (const value of [engines.node, engines.pnpm, manifest.packageManager])
      if (value !== undefined && (typeof value !== 'string' || !value.trim() || value.length > 200))
        throw Error('Invalid runtime requirement');
    result.push({
      path: file.path,
      node: engines.node ?? null,
      pnpm: engines.pnpm ?? null,
      packageManager: manifest.packageManager ?? null,
    });
  }
  return result.sort((a, b) => a.path.localeCompare(b.path));
}

/** Source commit is build metadata, not a cryptographic attestation of source origin.
 * Missing/dirty build provenance is explicitly null. Snapshot hash still pins actual input. */
export function snapshotEvidence(snapshot) {
  if (!plain(snapshot) || !Array.isArray(snapshot.packages))
    throw Error('Invalid catalog snapshot');
  const sourceCommit =
    typeof snapshot.sourceCommit === 'string' && commit.test(snapshot.sourceCommit)
      ? snapshot.sourceCommit
      : null;
  return { sourceCommit, snapshotSha256: sha(snapshot) };
}
export function reviewEvidence(plan, profile, source, compatibility, graph) {
  if (
    !/^[a-z][a-z0-9-]{0,63}$/.test(profile) ||
    !plain(source) ||
    !/^[a-f0-9]{64}$/.test(source.snapshotSha256) ||
    (source.sourceCommit !== null && !commit.test(source.sourceCommit))
  )
    throw Error('Invalid template evidence');
  const evidence = {
    schema: 'saplings-template-review-v1',
    profile,
    sourceCommit: source.sourceCommit,
    snapshotSha256: source.snapshotSha256,
    planSha256: sha(plan),
    runtime: runtimeRequirements(plan),
    compatibility,
    graph,
  };
  return { ...evidence, reviewSha256: sha(evidence) };
}
export function verifyReviewEvidence(plan, profile, evidence) {
  if (!plain(evidence) || evidence.profile !== profile || evidence.planSha256 !== sha(plan))
    throw Error('Template evidence mismatch');
  const rebuilt = reviewEvidence(
    plan,
    profile,
    { sourceCommit: evidence.sourceCommit, snapshotSha256: evidence.snapshotSha256 },
    evidence.compatibility,
    evidence.graph,
  );
  if (JSON.stringify(rebuilt) !== JSON.stringify(evidence))
    throw Error('Template evidence mismatch');
  return rebuilt;
}
export function eligibleReviewedVersion(entry) {
  if (entry.state !== 'approved' || !entry.evidence?.sourceCommit) return false;
  try {
    return (
      verifyReviewEvidence(entry.plan, entry.id, entry.evidence).reviewSha256 ===
        entry.approvedReviewSha256 && entry.digest === entry.evidence.planSha256
    );
  } catch {
    return false;
  }
}
