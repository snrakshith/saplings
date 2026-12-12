import { createHash, createPublicKey, verify } from 'node:crypto';
import { artifactDigest } from '../production-evidence/verify.mjs';

export const requiredTasks = Object.freeze([
  'PFA-12-02','PFA-12-03','PFA-12-04','PFA-12-05','PFA-12-06','PFA-12-07',
  'PFA-12-08','PFA-12-09','PFA-12-10','PFA-12-11','PFA-12-12','PFA-12-15',
]);
const hex = /^[a-f0-9]{64}$/;
const id = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const validId = v => typeof v === 'string' && id.test(v);
const bytes = v => Buffer.from(JSON.stringify(v));
const sha = v => createHash('sha256').update(v).digest('hex');
function key(pem) {
  if (typeof pem !== 'string' || pem.length > 2048 || !pem.startsWith('-----BEGIN PUBLIC KEY-----')) throw Error('Invalid trust key');
  const k = createPublicKey(pem);
  if (k.asymmetricKeyType !== 'ed25519') throw Error('Invalid trust key');
  return k;
}
const fingerprint = k => sha(k.export({ type: 'spki', format: 'der' }));
function validSignature(payload, encoded, k) {
  if (typeof encoded !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(encoded)) return false;
  const sig = Buffer.from(encoded, 'base64url');
  return sig.toString('base64url') === encoded && verify(null, bytes(payload), k, sig);
}
function targetArray(t) {
  if (!t || typeof t.commit !== 'string' || !/^[a-f0-9]{40}$/.test(t.commit) ||
      !validId(t.campaign) || !validId(t.projectId) || !validId(t.tenantId) ||
      !['test','staging'].includes(t.environment) || typeof t.releaseDigest !== 'string' || !hex.test(t.releaseDigest)) throw Error('Invalid target');
  return [t.commit,t.campaign,t.projectId,t.tenantId,t.environment,t.releaseDigest];
}
function fresh(at, now, age) {
  return Number.isSafeInteger(at) && at >= 0 && at <= now && now - at <= age;
}
export function observationPayload(target, row) {
  if (!requiredTasks.includes(row.taskId) || row.mode !== 'isolated-live' ||
      !['pass','fail','blocked'].includes(row.outcome) || typeof row.evidenceDigest !== 'string' ||
      !hex.test(row.evidenceDigest) || !Number.isSafeInteger(row.observedAt)) throw Error('Invalid observation');
  return ['saplings-pfa-t10-observation-v1', ...targetArray(target), row.taskId, row.mode, row.outcome, row.evidenceDigest, row.observedAt];
}
export function reviewPayload(target, observationHashes, reviewedAt) {
  if (!Array.isArray(observationHashes) || observationHashes.length !== requiredTasks.length ||
      observationHashes.some(x => typeof x !== 'string' || !hex.test(x)) || !Number.isSafeInteger(reviewedAt)) throw Error('Invalid review');
  return ['saplings-pfa-t10-review-v1', ...targetArray(target), 'accepted', reviewedAt, ...observationHashes];
}
/** Host-configured keys and target only; no browser supplied trust policy.
 * Validates signed bytes and independent review, not actual collector truthfulness.
 * No deployment authorization, status updates or automatic production signoff. */
export async function verifyReleaseEvidence(policy, bundle, artifactRoot, now = Date.now()) {
  const target = policy.target;
  targetArray(target);
  const age = policy.maxAgeMs;
  if (!Number.isSafeInteger(now) || !Number.isSafeInteger(age) || age < 60000 || age > 7 * 86400000) throw Error('Invalid freshness policy');
  if (!policy.collectorKeys || Object.keys(policy.collectorKeys).length !== requiredTasks.length ||
      requiredTasks.some(t => !Object.hasOwn(policy.collectorKeys,t))) throw Error('Incomplete trust policy');
  const reviewer = key(policy.reviewerKey);
  const keys = new Map(requiredTasks.map(t => [t,key(policy.collectorKeys[t])]));
  if ([...keys.values()].some(k => fingerprint(k) === fingerprint(reviewer))) throw Error('Reviewer must be independent');
  if (!bundle || !Array.isArray(bundle.observations) || bundle.observations.length > requiredTasks.length) throw Error('Invalid bundle');
  const byTask = new Map();
  for (const row of bundle.observations) {
    if (!row || !requiredTasks.includes(row.taskId) || byTask.has(row.taskId)) throw Error('Unknown or duplicate task');
    byTask.set(row.taskId,row);
  }
  const used = new Set(), hashes = [], results = [];
  let latest = 0;
  for (const taskId of requiredTasks) {
    const row = byTask.get(taskId);
    try {
      if (!row) throw Error('missing');
      const payload = observationPayload(target,row);
      if (row.outcome !== 'pass' || !fresh(row.observedAt,now,age) ||
          used.has(row.evidenceDigest) || !validSignature(payload,row.signature,keys.get(taskId))) throw Error('invalid');
      await artifactDigest(artifactRoot,'sha256:'+row.evidenceDigest);
      used.add(row.evidenceDigest);
      latest = Math.max(latest,row.observedAt);
      hashes.push(sha(bytes(payload)));
      results.push({taskId,status:'evidence-validated'});
    } catch {
      results.push({taskId,status:'blocked',reason:row?'invalid-or-failed-evidence':'missing-evidence'});
    }
  }
  let reviewAccepted = false;
  const review = bundle.review;
  if (hashes.length === requiredTasks.length && review && review.decision === 'accepted' &&
      fresh(review.reviewedAt,now,age) && review.reviewedAt >= latest) {
    reviewAccepted = validSignature(reviewPayload(target,hashes,review.reviewedAt),review.signature,reviewer);
  }
  return {schema:'saplings-pfa-t10-release-result-v1', commit:target.commit, campaign:target.campaign,
    results, reviewAccepted, decision:reviewAccepted?'EVIDENCE_VALIDATED_REQUIRES_RELEASE_APPROVAL':'BLOCKED',
    productionQualified:false};
}
