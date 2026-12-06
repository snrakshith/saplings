import { createHash, randomBytes } from 'node:crypto';
import {
  createOidcKeyCache,
  discoverOidc,
  validateOidcPins,
  verifyOidcIdToken,
} from './oidc-verification.js';

export interface AuthorizationCodeSettings {
  authorizationEndpoint: string;
  tokenEndpoint: string;
  clientId: string;
  redirectUri: string;
  scope?: string;
  issuer?: string;
  jwksUri?: string;
  endSessionEndpoint?: string;
  /** Enable only for a provider enforcing one-time refresh rotation and family reuse revocation. */
  rotateRefreshTokens?: boolean;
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
  if (Boolean(settings.issuer) !== Boolean(settings.jwksUri))
    throw Error('Both issuer and JWKS pins required');
  const pins =
    settings.issuer && settings.jwksUri
      ? { ...settings, issuer: settings.issuer, jwksUri: settings.jwksUri }
      : undefined;
  if (pins) {
    validateOidcPins(pins);
    if (!scope.split(' ').includes('openid')) throw Error('OIDC openid scope required');
  }
  const keyCache = pins ? createOidcKeyCache(pins, send) : undefined;
  const logoutEndpoint = settings.endSessionEndpoint
    ? endpoint(settings.endSessionEndpoint)
    : undefined;
  if (logoutEndpoint && (!pins || logoutEndpoint.origin !== new URL(pins.issuer).origin))
    throw Error('Logout endpoint must be pinned to issuer origin');
  const refreshToken = (value: unknown) => {
    if (typeof value !== 'string' || !/^\S{16,8192}$/.test(value))
      throw Error('Rotating refresh token required');
    return value;
  };
  async function tokenRequest(body: URLSearchParams) {
    const response = await send(token, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
      },
      body,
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
    return result as {
      access_token: string;
      expires_in: number;
      id_token?: unknown;
      refresh_token?: unknown;
    };
  }
  if (settings.rotateRefreshTokens && !pins) throw Error('Refresh requires pinned OIDC');
  return {
    async refresh(previous: string) {
      if (!settings.rotateRefreshTokens) throw Error('Refresh disabled');
      await discoverOidc(pins!, send);
      const result = await tokenRequest(
        new URLSearchParams({
          grant_type: 'refresh_token',
          client_id: settings.clientId,
          refresh_token: refreshToken(previous),
        }),
      );
      const next = refreshToken(result.refresh_token);
      if (next === previous) throw Error('Provider failed to rotate refresh token');
      return {
        accessToken: result.access_token,
        expiresIn: Math.min(result.expires_in, 3600),
        refreshToken: next,
      };
    },
    endSessionUrl() {
      if (!logoutEndpoint) return undefined;
      const url = new URL(logoutEndpoint);
      url.searchParams.set('client_id', settings.clientId);
      return url.href;
    },
    async discover() {
      if (pins) await discoverOidc(pins, send);
    },
    begin(fresh = false) {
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
        ...(pins && { nonce, ...(fresh && { prompt: 'login', max_age: '0' }) }),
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
      if (pins) {
        if (!nonce) throw Error('OIDC nonce required');
        await discoverOidc(pins, send);
      }
      const result = await tokenRequest(
        new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: settings.clientId,
          redirect_uri: redirect.href,
          code,
          code_verifier: verifier,
        }),
      );
      const identity = pins
        ? await verifyOidcIdToken(
            pins,
            result.id_token,
            nonce!,
            send,
            now,
            keyCache,
            result.access_token,
          )
        : undefined;
      return {
        accessToken: result.access_token as string,
        expiresIn: Math.min(result.expires_in as number, 3600, identity?.expiresIn ?? Infinity),
        subject: identity?.subject,
        mfaAt: identity?.mfaAt,
        refreshToken: settings.rotateRefreshTokens ? refreshToken(result.refresh_token) : undefined,
      };
    },
  };
}
