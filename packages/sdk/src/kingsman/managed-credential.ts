import { createHash, randomBytes } from 'node:crypto';

export function managedCredentialDigest(token: string): string | undefined {
  if (!/^scl_[A-Za-z0-9_-]{43}$/.test(token)) return undefined;
  return createHash('sha256').update(token).digest('hex');
}

/** Issue an opaque random credential; store only its digest, never its plaintext. */
export function issueManagedCredential() {
  const token = 'scl_' + randomBytes(32).toString('base64url');
  return { token, digest: managedCredentialDigest(token)! };
}
