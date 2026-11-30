import { createHash, randomUUID, sign, verify, type KeyObject } from 'node:crypto';

export interface AssertionRequest {
  subject: string;
  tenantId?: string;
  audience: string;
  method: string;
  target: string;
  body?: Uint8Array;
}

export interface PrincipalAssertion extends Omit<AssertionRequest, 'body'> {
  version: 1;
  issuer: string;
  issuedAt: number;
  expiresAt: number;
  nonce: string;
  bodyDigest: string;
}

function bounded(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= max;
}

function digest(body?: Uint8Array) {
  return createHash('sha256')
    .update(body ?? new Uint8Array())
    .digest('hex');
}

function requestValid(request: AssertionRequest) {
  return (
    bounded(request.subject, 256) &&
    (request.tenantId === undefined || bounded(request.tenantId, 256)) &&
    bounded(request.audience, 256) &&
    /^[A-Z]{1,20}$/.test(request.method) &&
    bounded(request.target, 4096) &&
    request.target.startsWith('/') &&
    !request.target.startsWith('//')
  );
}

export function createPrincipalAssertionSigner(options: {
  issuer: string;
  key: KeyObject;
  ttlSeconds?: number;
}) {
  const { issuer, key } = options;
  const ttl = options.ttlSeconds ?? 30;
  if (
    !bounded(issuer, 256) ||
    key.type !== 'private' ||
    key.asymmetricKeyType !== 'ed25519' ||
    !Number.isSafeInteger(ttl) ||
    ttl < 1 ||
    ttl > 60
  )
    throw Error('Invalid assertion signer settings');
  return (request: AssertionRequest): string => {
    if (!requestValid(request)) throw Error('Invalid assertion request');
    const issuedAt = Math.floor(Date.now() / 1000);
    const claims: PrincipalAssertion = {
      version: 1,
      issuer,
      subject: request.subject,
      tenantId: request.tenantId,
      audience: request.audience,
      method: request.method,
      target: request.target,
      issuedAt,
      expiresAt: issuedAt + ttl,
      nonce: randomUUID(),
      bodyDigest: digest(request.body),
    };
    const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
    return payload + '.' + sign(null, Buffer.from(payload), key).toString('base64url');
  };
}

/** A consuming service must use an atomic shared nonce claim to prevent replay across replicas. */
export function createPrincipalAssertionVerifier(options: {
  issuer: string;
  audience: string;
  key: KeyObject;
  claimNonce: (nonce: string, expiresAt: number) => Promise<boolean>;
}) {
  const { issuer, audience, key, claimNonce } = options;
  if (
    !bounded(issuer, 256) ||
    !bounded(audience, 256) ||
    key.type !== 'public' ||
    key.asymmetricKeyType !== 'ed25519'
  )
    throw Error('Invalid assertion verifier settings');
  return async (
    token: string,
    request: Pick<AssertionRequest, 'method' | 'target' | 'body'>,
  ): Promise<PrincipalAssertion> => {
    const invalid = () => Error('Invalid principal assertion');
    if (!bounded(token, 16384) || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) throw invalid();
    const [payload, signature] = token.split('.');
    const bytes = Buffer.from(signature, 'base64url');
    if (bytes.length !== 64 || !verify(null, Buffer.from(payload), key, bytes)) throw invalid();
    const value: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!value || typeof value !== 'object') throw invalid();
    const claims = value as PrincipalAssertion;
    const now = Math.floor(Date.now() / 1000);
    if (
      claims.version !== 1 ||
      !requestValid(claims) ||
      claims.issuer !== issuer ||
      claims.audience !== audience ||
      claims.method !== request.method ||
      claims.target !== request.target ||
      claims.bodyDigest !== digest(request.body) ||
      !Number.isSafeInteger(claims.issuedAt) ||
      !Number.isSafeInteger(claims.expiresAt) ||
      claims.issuedAt > now ||
      claims.expiresAt <= now ||
      claims.expiresAt <= claims.issuedAt ||
      claims.expiresAt - claims.issuedAt > 60 ||
      !bounded(claims.nonce, 128)
    )
      throw invalid();
    if (!(await claimNonce(claims.nonce, claims.expiresAt))) throw invalid();
    if (claims.expiresAt <= Math.floor(Date.now() / 1000)) throw invalid();
    return claims;
  };
}
