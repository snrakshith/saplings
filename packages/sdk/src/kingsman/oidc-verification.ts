import { createHash, createPublicKey, timingSafeEqual, verify } from 'node:crypto';

export type OidcPins = {
  issuer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  jwksUri: string;
  clientId: string;
};
function https(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw Error('Invalid pinned HTTPS endpoint');
  return url;
}
export function validateOidcPins(pins: OidcPins) {
  for (const value of [pins.issuer, pins.authorizationEndpoint, pins.tokenEndpoint, pins.jwksUri])
    https(value);
  if (!pins.clientId || pins.clientId.length > 200) throw Error('Invalid OIDC client');
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Invalid OIDC object');
  return value as Record<string, unknown>;
}
async function json(url: URL, send: typeof fetch) {
  const response = await send(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
    headers: { accept: 'application/json' },
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw Error('OIDC metadata unavailable');
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const item = await reader.read();
      if (item.done) break;
      size += item.value.byteLength;
      if (size > 65536) {
        await reader.cancel();
        throw Error('OIDC metadata too large');
      }
      chunks.push(item.value);
    }
  } finally {
    reader.releaseLock();
  }
  return object(JSON.parse(Buffer.concat(chunks).toString('utf8')));
}
export async function discoverOidc(pins: OidcPins, send: typeof fetch = fetch) {
  validateOidcPins(pins);
  const metadata = await json(
    new URL(pins.issuer.replace(/\/$/, '') + '/.well-known/openid-configuration'),
    send,
  );
  if (
    metadata.issuer !== pins.issuer ||
    metadata.authorization_endpoint !== pins.authorizationEndpoint ||
    metadata.token_endpoint !== pins.tokenEndpoint ||
    metadata.jwks_uri !== pins.jwksUri ||
    !Array.isArray(metadata.id_token_signing_alg_values_supported) ||
    !metadata.id_token_signing_alg_values_supported.includes('RS256') ||
    !Array.isArray(metadata.response_types_supported) ||
    !metadata.response_types_supported.includes('code') ||
    !Array.isArray(metadata.code_challenge_methods_supported) ||
    !metadata.code_challenge_methods_supported.includes('S256')
  )
    throw Error('OIDC discovery differs from pinned configuration');
}
/** One cache per pinned client. Unknown kids may trigger one refresh per five seconds. */
export function createOidcKeyCache(pins: OidcPins, send: typeof fetch = fetch, clock = Date.now) {
  validateOidcPins(pins);
  let keys: unknown[] = [],
    expires = 0,
    lastFetch = -Infinity;
  let pending: Promise<void> | undefined;
  return async (kid: string) => {
    const matches = () =>
      keys.filter((k) => k && typeof k === 'object' && (k as { kid?: unknown }).kid === kid);
    const at = clock();
    if (at >= expires || (!matches().length && at - lastFetch >= 5000)) {
      if (!pending) {
        lastFetch = at;
        pending = (async () => {
          const value = await json(https(pins.jwksUri), send);
          if (!Array.isArray(value.keys) || value.keys.length > 100) throw Error('Invalid JWKS');
          keys = value.keys;
          expires = clock() + 300000;
        })().finally(() => {
          pending = undefined;
        });
      }
      await pending;
    }
    if (clock() >= expires) throw Error('JWKS expired');
    return { keys };
  };
}
function decode(part: string) {
  if (
    !/^[A-Za-z0-9_-]+$/.test(part) ||
    Buffer.from(part, 'base64url').toString('base64url') !== part
  )
    throw Error('Invalid JWT encoding');
  return object(JSON.parse(Buffer.from(part, 'base64url').toString('utf8')));
}
export async function verifyOidcIdToken(
  pins: OidcPins,
  token: unknown,
  nonce: string,
  send: typeof fetch = fetch,
  now = Date.now,
  cachedKeys?: ReturnType<typeof createOidcKeyCache>,
  accessToken?: string,
) {
  validateOidcPins(pins);
  if (typeof token !== 'string' || token.length > 16384 || !/^[A-Za-z0-9_-]{43}$/.test(nonce))
    throw Error('Invalid ID token or nonce');
  const parts = token.split('.');
  if (parts.length !== 3) throw Error('Invalid ID token');
  const [headerPart, payloadPart, signature] = parts as [string, string, string];
  const header = decode(headerPart),
    claims = decode(payloadPart);
  if (
    header.alg !== 'RS256' ||
    typeof header.kid !== 'string' ||
    !header.kid ||
    header.kid.length > 200 ||
    header.crit !== undefined ||
    header.jku !== undefined ||
    header.jwk !== undefined ||
    header.x5u !== undefined ||
    !/^[A-Za-z0-9_-]+$/.test(signature)
  )
    throw Error('Invalid ID token header');
  const jwks = cachedKeys ? await cachedKeys(header.kid) : await json(https(pins.jwksUri), send);
  if (!Array.isArray(jwks.keys) || jwks.keys.length > 100) throw Error('Invalid JWKS');
  const keys = (jwks.keys as Record<string, unknown>[]).filter(
    (k) => k && typeof k === 'object' && k.kid === header.kid,
  );
  if (keys.length !== 1) throw Error('Unknown or ambiguous signing key');
  const key = keys[0];
  if (
    key.kty !== 'RSA' ||
    (key.alg !== undefined && key.alg !== 'RS256') ||
    (key.use !== undefined && key.use !== 'sig') ||
    (key.key_ops !== undefined &&
      (!Array.isArray(key.key_ops) || !key.key_ops.includes('verify'))) ||
    typeof key.n !== 'string' ||
    typeof key.e !== 'string'
  )
    throw Error('Invalid signing key');
  const publicKey = createPublicKey({ key: { kty: 'RSA', n: key.n, e: key.e }, format: 'jwk' });
  if (
    (publicKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048 ||
    !verify(
      'RSA-SHA256',
      Buffer.from(headerPart + '.' + payloadPart),
      publicKey,
      Buffer.from(signature, 'base64url'),
    )
  )
    throw Error('Invalid ID token signature');
  const seconds = Math.floor(now() / 1000);
  const aud = typeof claims.aud === 'string' ? [claims.aud] : claims.aud;
  if (
    claims.iss !== pins.issuer ||
    !Array.isArray(aud) ||
    !aud.length ||
    aud.length > 16 ||
    new Set(aud).size !== aud.length ||
    aud.some((a) => typeof a !== 'string' || !a) ||
    !aud.includes(pins.clientId) ||
    (aud.length > 1 && claims.azp !== pins.clientId) ||
    (claims.azp !== undefined && claims.azp !== pins.clientId) ||
    claims.nonce !== nonce ||
    typeof claims.sub !== 'string' ||
    !claims.sub ||
    claims.sub.length > 512 ||
    typeof claims.exp !== 'number' ||
    !Number.isSafeInteger(claims.exp) ||
    claims.exp <= seconds ||
    typeof claims.iat !== 'number' ||
    !Number.isSafeInteger(claims.iat) ||
    claims.iat > seconds + 30 ||
    claims.iat < seconds - 600 ||
    claims.exp <= claims.iat ||
    (claims.nbf !== undefined &&
      (typeof claims.nbf !== 'number' || !Number.isSafeInteger(claims.nbf) || claims.nbf > seconds))
  )
    throw Error('Invalid ID token claims');
  if (claims.at_hash !== undefined) {
    if (typeof accessToken !== 'string' || typeof claims.at_hash !== 'string')
      throw Error('Missing access token binding');
    const expected = createHash('sha256')
      .update(accessToken)
      .digest()
      .subarray(0, 16)
      .toString('base64url');
    const actual = Buffer.from(claims.at_hash),
      wanted = Buffer.from(expected);
    if (actual.length !== wanted.length || !timingSafeEqual(actual, wanted))
      throw Error('Invalid access token binding');
  }
  return {
    subject: claims.sub,
    expiresIn: claims.exp - seconds,
    ...(typeof claims.auth_time === 'number' &&
    Number.isSafeInteger(claims.auth_time) &&
    claims.auth_time <= seconds &&
    Array.isArray(claims.amr) &&
    claims.amr.includes('mfa')
      ? { mfaAt: claims.auth_time * 1000 }
      : {}),
  };
}
