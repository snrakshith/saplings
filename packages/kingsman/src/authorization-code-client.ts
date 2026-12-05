import { createHash, randomBytes } from 'node:crypto';
import { discoverOidc, validateOidcPins, verifyOidcIdToken } from './oidc-verification.js';

export interface AuthorizationCodeSettings {
  authorizationEndpoint: string;
  tokenEndpoint: string;
  clientId: string;
  redirectUri: string;
  scope?: string;
  issuer?: string;
  jwksUri?: string;
}

function endpoint(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.search)
    throw Error('Expected a trusted HTTPS identity endpoint');
  return url;
}

/** OAuth authorization code with S256 PKCE. Access-token verification is the host's responsibility. */
export function authorizationCodeClient(settings: AuthorizationCodeSettings, send = fetch) {
  const authorization = endpoint(settings.authorizationEndpoint);
  const token = endpoint(settings.tokenEndpoint);
  const redirect = new URL(settings.redirectUri);
  if (
    !settings.clientId ||
    settings.clientId.length > 200 ||
    redirect.username ||
    redirect.password ||
    redirect.hash ||
    redirect.search ||
    (redirect.protocol !== 'https:' &&
      !(redirect.protocol === 'http:' && redirect.hostname === '127.0.0.1'))
  )
    throw Error('Invalid authorization code client');
  const scope = settings.scope ?? 'openid';
  if (!scope || scope.length > 512 || /[^a-zA-Z0-9_.: -]/.test(scope))
    throw Error('Invalid authorization scope');
  if (Boolean(settings.issuer) !== Boolean(settings.jwksUri)) throw Error('Both issuer and JWKS pins required');
  const pins = settings.issuer && settings.jwksUri ? {...settings, issuer: settings.issuer, jwksUri: settings.jwksUri} : undefined;
  if (pins) { validateOidcPins(pins); if (!scope.split(' ').includes('openid')) throw Error('OIDC openid scope required'); }
  return {
    async discover() { if (pins) await discoverOidc(pins, send); },
    begin() {
      const state = randomBytes(32).toString('base64url');
      const verifier = randomBytes(32).toString('base64url');
      const nonce = randomBytes(32).toString('base64url');
      const url = new URL(authorization);
      url.search = new URLSearchParams({
        response_type: 'code',
        client_id: settings.clientId,
        redirect_uri: redirect.href,
        scope,
        state,
        ...(pins && { nonce }),
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
      }).toString();
      return { state, verifier, nonce, url: url.href };
    },
    async exchange(code: string, verifier: string, nonce?: string, now = Date.now) {
      if (
        typeof code !== 'string' ||
        !code ||
        code.length > 4096 ||
        !/^[A-Za-z0-9_-]{43,128}$/.test(verifier)
      )
        throw Error('Invalid authorization response');
      if (pins) { if (!nonce) throw Error('OIDC nonce required'); await discoverOidc(pins, send); }
      const response = await send(token, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/json',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: settings.clientId,
          redirect_uri: redirect.href,
          code,
          code_verifier: verifier,
        }),
      });
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        throw Error('Authorization exchange failed');
      }
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          size += chunk.value.byteLength;
          if (size > 32768) {
            await reader.cancel();
            throw Error('Authorization response too large');
          }
          chunks.push(chunk.value);
        }
      } finally {
        reader.releaseLock();
      }
      const result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (
        typeof result.access_token !== 'string' ||
        !/^\S{16,8192}$/.test(result.access_token) ||
        String(result.token_type).toLowerCase() !== 'bearer' ||
        !Number.isSafeInteger(result.expires_in) ||
        result.expires_in < 1
      )
        throw Error('Invalid authorization token response');
      const identity = pins ? await verifyOidcIdToken(pins, result.id_token, nonce!, send, now) : undefined;
      return {
        accessToken: result.access_token as string,
        expiresIn: Math.min(result.expires_in as number, 3600, identity?.expiresIn ?? Infinity),
        subject: identity?.subject,
      };
    },
  };
}
