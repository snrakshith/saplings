import { createHash, createPublicKey, timingSafeEqual, verify } from 'node:crypto';

export type IdTokenSettings = { issuer: string; jwksUrl: string };
const b64 = /^[A-Za-z0-9_-]+$/;
const eq = (a: string, b: string) =>
  timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
function https(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw Error('Invalid identity endpoint');
  return url;
}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid ID token');
  return value as Record<string, unknown>;
}
function decode(segment: string) {
  if (!b64.test(segment)) throw Error('Invalid ID token');
  const bytes = Buffer.from(segment, 'base64url');
  if (bytes.toString('base64url') !== segment) throw Error('Invalid ID token');
  return record(JSON.parse(bytes.toString('utf8')));
}
export function idTokenVerifier(
  settings: IdTokenSettings,
  audience: string,
  send = fetch,
  now = Date.now,
) {
  const issuer = https(settings.issuer),
    jwks = https(settings.jwksUrl);
  if (issuer.origin !== jwks.origin || !audience || audience.length > 200)
    throw Error('Invalid ID token configuration');
  return async (token: unknown, nonce: string, accessToken: string) => {
    if (typeof token !== 'string' || token.length > 16384 || !/^[A-Za-z0-9_-]{43}$/.test(nonce))
      throw Error('Invalid ID token');
    const parts = token.split('.');
    if (parts.length !== 3) throw Error('Invalid ID token');
    const [h, p, s] = parts as [string, string, string];
    const header = decode(h),
      claims = decode(p);
    if (
      header.alg !== 'RS256' ||
      typeof header.kid !== 'string' ||
      !header.kid ||
      header.kid.length > 200 ||
      Object.keys(header).some((k) => !['alg', 'kid', 'typ'].includes(k)) ||
      (header.typ !== undefined && header.typ !== 'JWT') ||
      !b64.test(s) ||
      Buffer.from(s, 'base64url').toString('base64url') !== s
    )
      throw Error('Invalid ID token header');
    const time = Math.floor(now() / 1000);
    const aud = typeof claims.aud === 'string' ? [claims.aud] : claims.aud;
    if (
      claims.iss !== settings.issuer ||
      !Array.isArray(aud) ||
      !aud.length ||
      aud.length > 16 ||
      aud.some((a) => typeof a !== 'string' || !a) ||
      new Set(aud).size !== aud.length ||
      !aud.includes(audience) ||
      ((aud.length > 1 || claims.azp !== undefined) && claims.azp !== audience) ||
      typeof claims.sub !== 'string' ||
      !claims.sub ||
      claims.sub.length > 512 ||
      typeof claims.nonce !== 'string' ||
      !eq(claims.nonce, nonce) ||
      typeof claims.exp !== 'number' ||
      !Number.isSafeInteger(claims.exp) ||
      claims.exp <= time ||
      typeof claims.iat !== 'number' ||
      !Number.isSafeInteger(claims.iat) ||
      claims.iat > time + 30 ||
      claims.iat < time - 600 ||
      claims.exp <= claims.iat ||
      (claims.nbf !== undefined &&
        (typeof claims.nbf !== 'number' || !Number.isSafeInteger(claims.nbf) || claims.nbf > time))
    )
      throw Error('Invalid ID token claims');
    if (
      claims.at_hash !== undefined &&
      (typeof claims.at_hash !== 'string' ||
        !eq(
          claims.at_hash,
          createHash('sha256').update(accessToken).digest().subarray(0, 16).toString('base64url'),
        ))
    )
      throw Error('Invalid access token binding');
    const response = await send(jwks, {
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: { accept: 'application/json' },
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw Error('Identity keys unavailable');
    }
    const reader = response.body.getReader(),
      chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > 65536) {
          await reader.cancel();
          throw Error('Identity keys too large');
        }
        chunks.push(chunk.value);
      }
    } finally {
      reader.releaseLock();
    }
    const keys = record(JSON.parse(Buffer.concat(chunks).toString('utf8'))).keys;
    if (!Array.isArray(keys) || keys.length > 64) throw Error('Invalid identity keys');
    const matches = keys.map(record).filter((k) => k.kid === header.kid);
    if (matches.length !== 1) throw Error('Unknown or ambiguous identity key');
    const k = matches[0]!;
    if (
      k.kty !== 'RSA' ||
      (k.alg !== undefined && k.alg !== 'RS256') ||
      (k.use !== undefined && k.use !== 'sig') ||
      (k.key_ops !== undefined && (!Array.isArray(k.key_ops) || !k.key_ops.includes('verify'))) ||
      typeof k.n !== 'string' ||
      !b64.test(k.n) ||
      k.n.length > 1400 ||
      typeof k.e !== 'string' ||
      !b64.test(k.e) ||
      k.e.length > 8 ||
      Object.hasOwn(k, 'd')
    )
      throw Error('Invalid signing key');
    const key = createPublicKey({ key: { kty: 'RSA', n: k.n, e: k.e }, format: 'jwk' });
    if (
      (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048 ||
      !verify('RSA-SHA256', Buffer.from(h + '.' + p), key, Buffer.from(s, 'base64url'))
    )
      throw Error('Invalid ID token signature');
    return { subject: claims.sub, expiresAt: claims.exp * 1000 };
  };
}
