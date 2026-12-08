import { SecurityAttestations, type EvidenceKey } from '../../security-attestation.js';
import { existingCategories, type CategoryId } from '../../../project-provisioning.js';
import { object } from '../../input.js';
import type { Qualification } from './live.js';

const requiredScanners = ['sast', 'sca', 'secrets', 'iac', 'container'] as const;
const digestPattern = /^[a-f0-9]{64}$/;
type Scan = { kind: string; reportSha256: string; status: 'passed' };
type Evidence = {
  category: CategoryId;
  snapshotDigest: string;
  checks: string[];
  scans: Scan[];
  attestation: unknown;
};
/** Public signing contract for the independent qualification operator. Not a scanner. */
export function qualificationBinding(
  category: CategoryId,
  snapshotDigest: string,
  checks: readonly string[],
  scans: readonly Scan[],
  requireCodeowners: boolean,
) {
  return [
    'saplings-project-template-security-v1',
    category,
    snapshotDigest,
    [...checks].sort(),
    requireCodeowners,
    scans
      .map((scan) => [scan.kind, scan.reportSha256, scan.status])
      .sort((a, b) => a[0].localeCompare(b[0])),
  ];
}
/** Validate independently signed, snapshot-bound scanner results. No unsigned or skipped scanner counts as approval. */
export function templateSecurityGate(
  raw: unknown,
  keys: readonly EvidenceKey[],
  qualification: Qualification,
  requiredChecks: readonly string[],
  requireCodeowners: boolean,
  now = Date.now,
) {
  if (
    !Array.isArray(raw) ||
    raw.length < 1 ||
    raw.length > existingCategories.length ||
    !Array.isArray(keys) ||
    keys.length < 1 ||
    keys.length > 32
  )
    throw Error('Independent template security evidence required.');
  if (
    keys.some(
      (key) =>
        key.source !== 'release-provenance' ||
        typeof key.id !== 'string' ||
        !Number.isSafeInteger(key.validFrom) ||
        !Number.isSafeInteger(key.validUntil) ||
        key.validFrom >= key.validUntil,
    )
  )
    throw Error('Invalid template qualification trust key.');
  const trust = new SecurityAttestations(keys);
  const byCategory = new Map<CategoryId, Evidence>();
  const checks = [...new Set(requiredChecks)].sort();
  for (const item of raw) {
    const entry = object(item),
      category = entry.category as CategoryId;
    if (
      Object.keys(entry).length !== 5 ||
      !existingCategories.includes(category) ||
      byCategory.has(category) ||
      typeof entry.snapshotDigest !== 'string' ||
      !digestPattern.test(entry.snapshotDigest) ||
      qualification[category] !== entry.snapshotDigest
    )
      throw Error('Invalid template security evidence identity.');
    if (
      !Array.isArray(entry.checks) ||
      entry.checks.some((check) => typeof check !== 'string') ||
      JSON.stringify([...entry.checks].sort()) !== JSON.stringify(checks)
    )
      throw Error('Required check mapping does not match security evidence.');
    if (!Array.isArray(entry.scans) || entry.scans.length !== requiredScanners.length)
      throw Error('Mandatory scanner results are missing.');
    const scans = entry.scans.map((value) => {
      const scan = object(value);
      if (
        Object.keys(scan).length !== 3 ||
        typeof scan.kind !== 'string' ||
        !requiredScanners.some((kind) => kind === scan.kind) ||
        typeof scan.reportSha256 !== 'string' ||
        !digestPattern.test(scan.reportSha256) ||
        scan.status !== 'passed'
      )
        throw Error('Mandatory scanner result is not qualified.');
      return { kind: scan.kind, reportSha256: scan.reportSha256, status: 'passed' as const };
    });
    if (new Set(scans.map((scan) => scan.kind)).size !== requiredScanners.length)
      throw Error('Duplicate scanner evidence.');
    const evidence = {
      category,
      snapshotDigest: entry.snapshotDigest,
      checks,
      scans,
      attestation: entry.attestation,
    };
    trust.verify(
      'release-provenance',
      'project-self-service:' + category,
      'shared',
      qualificationBinding(category, evidence.snapshotDigest, checks, scans, requireCodeowners),
      entry.attestation,
      now(),
    );
    byCategory.set(category, evidence);
  }
  for (const id of existingCategories)
    if (qualification[id] && !byCategory.has(id))
      throw Error('Qualified template is missing independent scanner evidence.');
  return (category: CategoryId, snapshotDigest: string): string[] => {
    const evidence = byCategory.get(category);
    if (!evidence || evidence.snapshotDigest !== snapshotDigest)
      return ['Independent security qualification is missing for this snapshot.'];
    try {
      trust.verify(
        'release-provenance',
        'project-self-service:' + category,
        'shared',
        qualificationBinding(category, snapshotDigest, checks, evidence.scans, requireCodeowners),
        evidence.attestation,
        now(),
      );
      return [];
    } catch {
      return ['Independent security qualification has expired or is untrusted.'];
    }
  };
}
