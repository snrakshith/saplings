import { createHash, createPublicKey, verify, type KeyObject } from 'node:crypto';
import { InputError, object } from './input.js';

export type EvidenceKey = {
  id: string;
  source: string;
  publicKey: string;
  validFrom: number;
  validUntil: number;
  revoked?: boolean;
};
type Purpose = 'security-remediation' | 'release-provenance';
type Stamp = {
  keyId: string;
  observedAt: number;
  expiresAt: number;
  fingerprint: string;
  signature: string;
  bindingDigest: string;
};
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const DAY = 86400000;
const invalid = (): never => {
  throw new InputError('Invalid, expired or untrusted security attestation.', 409);
};
/** Canonical ordered input. The server supplies the binding, not the caller. */
export function securityAttestationPayload(
  purpose: Purpose,
  project: string,
  environment: string,
  binding: readonly unknown[],
  keyId: string,
  observedAt: number,
  expiresAt: number,
) {
  return JSON.stringify([
    'saplings-security-attestation-v1',
    purpose,
    project,
    environment,
    binding,
    keyId,
    observedAt,
    expiresAt,
  ]);
}
export class SecurityAttestations {
  private readonly keys = new Map<string, EvidenceKey & { key: KeyObject; fingerprint: string }>();
  constructor(keys: readonly EvidenceKey[] = []) {
    for (const entry of keys) {
      if (entry.source !== 'security-remediation' && entry.source !== 'release-provenance')
        continue;
      const key = createPublicKey(entry.publicKey);
      if (key.asymmetricKeyType !== 'ed25519' || this.keys.has(entry.id))
        throw Error('Invalid security evidence trust key.');
      this.keys.set(entry.id, {
        ...entry,
        key,
        fingerprint: createHash('sha256')
          .update(key.export({ type: 'spki', format: 'der' }))
          .digest('hex'),
      });
    }
  }
  verify(
    purpose: Purpose,
    project: string,
    env: string,
    binding: readonly unknown[],
    input: unknown,
    now: number,
  ): Stamp {
    const body = object(input);
    const { keyId, observedAt, expiresAt, signature } = body;
    if (
      Object.keys(body).length !== 4 ||
      typeof keyId !== 'string' ||
      typeof observedAt !== 'number' ||
      typeof expiresAt !== 'number' ||
      !Number.isSafeInteger(observedAt) ||
      !Number.isSafeInteger(expiresAt) ||
      observedAt > now ||
      observedAt < now - 30 * DAY ||
      expiresAt <= now ||
      expiresAt > observedAt + 30 * DAY ||
      typeof signature !== 'string' ||
      !/^[A-Za-z0-9_-]{86}$/.test(signature)
    )
      return invalid();
    const key = this.keys.get(keyId);
    if (
      !key ||
      key.revoked ||
      key.source !== purpose ||
      observedAt < key.validFrom ||
      observedAt >= key.validUntil ||
      now >= key.validUntil
    )
      return invalid();
    const payload = securityAttestationPayload(
      purpose,
      project,
      env,
      binding,
      keyId,
      observedAt,
      expiresAt,
    );
    if (!verify(null, Buffer.from(payload), key.key, Buffer.from(signature, 'base64url')))
      return invalid();
    return {
      keyId,
      observedAt,
      expiresAt,
      fingerprint: key.fingerprint,
      signature,
      bindingDigest: hash(JSON.stringify(binding)),
    };
  }
  current(
    purpose: Purpose,
    project: string,
    env: string,
    binding: readonly unknown[],
    stamp: Stamp | undefined,
    now: number,
  ): boolean {
    if (!stamp) return false;
    try {
      const checked = this.verify(
        purpose,
        project,
        env,
        binding,
        {
          keyId: stamp.keyId,
          observedAt: stamp.observedAt,
          expiresAt: stamp.expiresAt,
          signature: stamp.signature,
        },
        now,
      );
      return (
        checked.fingerprint === stamp.fingerprint && checked.bindingDigest === stamp.bindingDigest
      );
    } catch {
      return false;
    }
  }
}
export type SecurityStamp = Stamp;
