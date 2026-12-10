import { createHash, createPublicKey, verify } from 'node:crypto';
import { open, realpath } from 'node:fs/promises';
import { constants } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  definitions,
  exact,
  identifier,
  digest,
  finite,
  validateScope,
  expectations,
  validateObservation,
} from './policy.mjs';

const hash = (bytes) => 'sha256:' + createHash('sha256').update(bytes).digest('hex');
const reject = (code) => {
  throw Error(code);
};
const bytes = (value) => Buffer.from(JSON.stringify(value));
export const policyDigest = (policy) => hash(bytes(policy));
function parseKey(pem) {
  if (typeof pem !== 'string' || pem.length > 2048 || !pem.startsWith('-----BEGIN PUBLIC KEY-----'))
    reject('INVALID_TRUST_KEY');
  const key = createPublicKey(pem);
  if (key.asymmetricKeyType !== 'ed25519') reject('INVALID_TRUST_KEY');
  return { key, fingerprint: hash(key.export({ type: 'spki', format: 'der' })) };
}
function signature(payload, encoded, key) {
  if (typeof encoded !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(encoded))
    reject('INVALID_SIGNATURE');
  const sig = Buffer.from(encoded, 'base64url');
  if (
    sig.length !== 64 ||
    sig.toString('base64url') !== encoded ||
    !verify(null, bytes(payload), key, sig)
  )
    reject('SIGNATURE_REJECTED');
}
async function readBounded(file, max) {
  const h = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await h.stat();
    if (!info.isFile() || info.size > max) reject('INVALID_FILE');
    const data = await h.readFile();
    if (data.length > max) reject('INVALID_FILE');
    return data;
  } finally {
    await h.close();
  }
}
export async function artifactDigest(root, value) {
  if (!digest(value)) reject('INVALID_DIGEST');
  const h = await open(
    join(await realpath(root), value.slice(7) + '.evidence'),
    constants.O_RDONLY | constants.O_NOFOLLOW,
  );
  try {
    const info = await h.stat();
    if (!info.isFile() || info.size < 1 || info.size > 256 * 1024 * 1024) reject('INVALID_FILE');
    const sha = createHash('sha256');
    let size = 0;
    for await (const chunk of h.createReadStream({ autoClose: false })) {
      size += chunk.length;
      if (size > 256 * 1024 * 1024) reject('INVALID_FILE');
      sha.update(chunk);
    }
    if (size !== info.size || 'sha256:' + sha.digest('hex') !== value)
      reject('ARTIFACT_HASH_MISMATCH');
    return size;
  } finally {
    await h.close();
  }
}
function policyFor(config, task) {
  const sources = Object.keys(definitions[task]),
    policy = exact(config.tasks[task], ['scope', 'expected', 'sources', 'reviewer']);
  validateScope(policy.scope);
  expectations(task, policy.expected);
  if (
    policy.scope.repository !== config.repository ||
    policy.scope.commit !== config.commit ||
    policy.scope.campaign !== config.campaign
  )
    reject('SCOPE_MISMATCH');
  if (['IDP-05-054', 'IDP-09-051'].includes(task) && policy.scope.environment !== 'production')
    reject('ENVIRONMENT_MISMATCH');
  if (
    ['IDP-03-051', 'IDP-05-053', 'IDP-08-049', 'IDP-09-049', 'IDP-10-054'].includes(task) &&
    policy.scope.environment !== 'staging'
  )
    reject('ENVIRONMENT_MISMATCH');
  exact(policy.sources, sources);
  const keys = Object.fromEntries(sources.map((s) => [s, parseKey(policy.sources[s])])),
    reviewer = parseKey(policy.reviewer);
  const fingerprints = [reviewer.fingerprint, ...Object.values(keys).map((k) => k.fingerprint)];
  if (new Set(fingerprints).size !== fingerprints.length) reject('NONINDEPENDENT_KEYS');
  return { policy, sources, keys, reviewer };
}
/** Validates independently signed evidence, not truthfulness of the collectors. No deployment or tracker writes. */
export async function verifyBatch(config, bundle, artifactRoot, { now = Date.now() } = {}) {
  exact(config, ['schema', 'repository', 'commit', 'campaign', 'maxAgeMs', 'tasks']);
  if (
    config.schema !== 'saplings-batch37-policy-v1' ||
    !finite(config.maxAgeMs) ||
    config.maxAgeMs < 60000 ||
    config.maxAgeMs > 7 * 86400000 ||
    !identifier(config.campaign)
  )
    reject('INVALID_POLICY');
  exact(config.tasks, Object.keys(definitions));
  exact(bundle, ['schema', 'cases']);
  if (
    bundle.schema !== 'saplings-batch37-bundle-v1' ||
    !Array.isArray(bundle.cases) ||
    bundle.cases.length > 15
  )
    reject('INVALID_BUNDLE');
  const cases = new Map();
  for (const item of bundle.cases) {
    exact(item, ['taskId', 'observations', 'review']);
    if (!Object.hasOwn(definitions, item.taskId) || cases.has(item.taskId))
      reject('DUPLICATE_OR_UNKNOWN_TASK');
    cases.set(item.taskId, item);
  }
  const results = [];
  for (const task of Object.keys(definitions)) {
    try {
      const { policy, sources, keys, reviewer } = policyFor(config, task),
        item = cases.get(task);
      if (!item) reject('EVIDENCE_MISSING');
      if (!Array.isArray(item.observations) || item.observations.length !== sources.length)
        reject('SOURCE_MISSING');
      const bySource = new Map(),
        usedArtifacts = new Set();
      for (const entry of item.observations) {
        exact(entry, ['payload', 'signature']);
        const p = entry.payload,
          s = p?.source;
        if (!Object.hasOwn(keys, s) || bySource.has(s)) reject('DUPLICATE_OR_UNKNOWN_SOURCE');
        validateObservation(task, s, p, policy.scope, policy.expected, now, config.maxAgeMs);
        signature(p, entry.signature, keys[s].key);
        if (usedArtifacts.has(p.artifactSha256)) reject('NONINDEPENDENT_EVIDENCE');
        usedArtifacts.add(p.artifactSha256);
        const size = await artifactDigest(artifactRoot, p.artifactSha256);
        // The independently acquired binary must itself match the selected artifact digest.
        if (
          s === 'artifact' &&
          (p.artifactSha256 !== policy.expected.artifactDigest || p.measurement.bytes !== size)
        )
          reject('ARTIFACT_HASH_MISMATCH');
        if (
          task === 'IDP-05-055' &&
          s === 'destination' &&
          p.artifactSha256 !== policy.expected.backupDigest
        )
          reject('ARTIFACT_HASH_MISMATCH');
        bySource.set(s, { hash: hash(bytes(p)), at: Date.parse(p.observedAt) });
      }
      const review = exact(item.review, ['payload', 'signature']),
        p = exact(review.payload, [
          'schema',
          'taskId',
          'scope',
          'reviewedAt',
          'observations',
          'policyDigest',
          'decision',
        ]);
      if (
        p.schema !== 'saplings-batch37-review-v1' ||
        p.taskId !== task ||
        p.decision !== 'accepted' ||
        p.policyDigest !== policyDigest(policy)
      )
        reject('REVIEW_REJECTED');
      validateScope(p.scope);
      if (Object.keys(policy.scope).some((k) => p.scope[k] !== policy.scope[k]))
        reject('SCOPE_MISMATCH');
      const at = Date.parse(p.reviewedAt);
      if (
        typeof p.reviewedAt !== 'string' ||
        !Number.isFinite(at) ||
        new Date(at).toISOString() !== p.reviewedAt ||
        at > now ||
        now - at > config.maxAgeMs ||
        [...bySource.values()].some((o) => o.at > at)
      )
        reject('STALE_REVIEW');
      exact(p.observations, sources);
      if (sources.some((s) => p.observations[s] !== bySource.get(s)?.hash))
        reject('REVIEW_MISMATCH');
      signature(p, review.signature, reviewer.key);
      results.push({ taskId: task, status: 'evidence-validated', sourceCount: sources.length });
    } catch (e) {
      results.push({
        taskId: task,
        status: 'blocked',
        reason: /^[A-Z_]+(?::[A-Za-z][A-Za-z0-9]*)?$/.test(e?.message ?? '')
          ? e.message
          : 'EVIDENCE_INVALID',
      });
    }
  }
  return {
    schema: 'saplings-batch37-result-v1',
    repository: config.repository,
    commit: config.commit,
    campaign: config.campaign,
    checkedAt: new Date(now).toISOString(),
    decision: results.every((r) => r.status === 'evidence-validated')
      ? 'EVIDENCE_VALIDATED_REQUIRES_RELEASE_APPROVAL'
      : 'BLOCKED',
    results,
  };
}
async function main() {
  const [policyPath, bundlePath, root] = process.argv.slice(2);
  if (process.argv.length !== 5 || !policyPath || !bundlePath || !root) reject('USAGE');
  const config = JSON.parse(await readBounded(resolve(policyPath), 1024 * 1024)),
    bundle = JSON.parse(await readBounded(resolve(bundlePath), 4 * 1024 * 1024));
  const result = await verifyBatch(config, bundle, root);
  console.log(JSON.stringify(result, null, 2));
  if (result.decision === 'BLOCKED') process.exitCode = 1;
}
if (
  process.argv[1] &&
  (import.meta.url === pathToFileURL(resolve(process.argv[1])).href ||
    new URL('../../../ops/production-evidence/verify.mjs', import.meta.url).href ===
      pathToFileURL(resolve(process.argv[1])).href)
)
  main().catch(() => {
    console.error('Batch 37 acceptance verification failed; inspect protected local inputs.');
    process.exitCode = 1;
  });
