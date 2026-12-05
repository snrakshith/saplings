import { trackRequest } from './hosting-security.js';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Router, type Request } from 'express';
import { RateLimiterMemory } from 'rate-limiter-flexible';
import { authorizationCodeClient, type AuthorizationCodeSettings } from '@saplings/kingsman';
import type { enterpriseAuthenticator } from './middleware/enterprise-auth.js';
import { memoryBrowserState, type BrowserStateStore } from './browser-state.js';
import { InputError } from './input.js';
import { csrfFor, validCsrf, mutation, externalOrigin, requestOrigin } from './hosting-security.js';

const stateCookie = 'saplings-console-login';
const sessionCookie = 'saplings-console-session';
const opaque = () => randomBytes(32).toString('base64url');
const match = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

function cookie(req: Request, name: string) {
  const values = (req.get('cookie') ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(name + '='))
    .map((part) => part.slice(name.length + 1));
  return values.length === 1 && /^[A-Za-z0-9_-]{43}$/.test(values[0]) ? values[0] : '';
}

/** Local-only browser sessions; never exposes the provider bearer token to JavaScript. */
export function browserAuthentication(
  settings: AuthorizationCodeSettings,
  verify: ReturnType<typeof enterpriseAuthenticator>,
  send = fetch,
  now = Date.now,
  state: BrowserStateStore = memoryBrowserState(),
  configuredOrigin?: string,
) {
  const redirect = new URL(settings.redirectUri);
  if (
    (configuredOrigin ? redirect.origin !== externalOrigin(configuredOrigin) :
      redirect.protocol !== 'http:' || redirect.hostname !== '127.0.0.1') ||
    redirect.username || redirect.password ||
    redirect.pathname !== '/auth/callback' ||
    redirect.search ||
    redirect.hash
  )
    throw Error('Browser authentication requires an exact loopback callback');
  if (configuredOrigin && !settings.oidc) throw Error('Shared hosting requires OIDC ID-token verification');
  const client = authorizationCodeClient(settings, send);
  const cookieOptions = { httpOnly: true, sameSite: 'lax' as const, path: '/', secure: redirect.protocol === 'https:' };
  const correctHost = (req: Request) => requestOrigin(req) === redirect.origin;

  function read(req: Request) {
    if (!correctHost(req)) return undefined;
    return state.get('session', cookie(req, sessionCookie), now())?.token;
  }
  function requestAllowed(req: Request) {
    return (
      correctHost(req) &&
      req.get('x-saplings-console-session') === '1' &&
      (!req.get('origin') || req.get('origin') === redirect.origin) &&
      (!req.get('sec-fetch-site') || req.get('sec-fetch-site') === 'same-origin')
    );
  }
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/auth/status', (req, res) => {
    res.json({ enabled: correctHost(req), session: Boolean(read(req)) });
  });
  router.get('/auth/csrf', (req, res) => {
    if (!requestAllowed(req) || !read(req)) throw new InputError('Browser session required.', 403);
    res.json({ token: csrfFor(cookie(req, sessionCookie)) });
  });
  const loginLimiter = new RateLimiterMemory({ points: 30, duration: 60 });
  router.use('/auth', async (req, res, next) => trackRequest(req, async () => {
    try {
      await loginLimiter.consume(req.ip!);
    } catch {
      res.set('Retry-After', '60').status(429).json({ error: 'Too many authentication requests.' });
      return;
    }
    if (!res.destroyed) next();
  }));
  router.get('/auth/login', (req, res) => {
    if (!correctHost(req))
      throw new InputError('Use the configured console URL.', 403);
    state.remove('pending', cookie(req, stateCookie));
    const attempt = client.begin();
    const id = opaque();
    if (
      !state.put(
        'pending',
        id,
        { state: attempt.state, verifier: attempt.verifier, nonce: attempt.nonce, expires: now() + 300000 },
        now(),
      )
    )
      throw new InputError('Too many pending logins.', 429);
    res.cookie(stateCookie, id, { ...cookieOptions, maxAge: 300000 });
    res.redirect(303, attempt.url);
  });
  router.get('/auth/callback', async (req, res) => trackRequest(req, async () => {
    if (!correctHost(req))
      throw new InputError('Use the configured console URL.', 403);
    const id = cookie(req, stateCookie);
    const attempt = state.take('pending', id, now());
    res.clearCookie(stateCookie, cookieOptions);
    if (
      !attempt ||
      typeof req.query.state !== 'string' ||
      !/^[A-Za-z0-9_-]{43}$/.test(req.query.state) ||
      !match(attempt.state, req.query.state) ||
      typeof req.query.code !== 'string'
    )
      throw new InputError('Invalid or expired login attempt.', 403);
    let result;
    try {
      result = await client.exchange(req.query.code, attempt.verifier, attempt.nonce);
    } catch {
      throw new InputError('Identity provider exchange failed.', 401);
    }
    if (!(await verify('Bearer ' + result.accessToken, result.identity?.subject)))
      throw new InputError('No authorized console grant.', 403);
    state.remove('session', cookie(req, sessionCookie));
    const session = opaque();
    const maxAge = Math.min(result.expiresIn * 1000, 3600000, result.identity ? result.identity.expiresAt - now() : Infinity);
    if (maxAge <= 0) throw new InputError('Identity token expired.', 401);
    if (
      !state.put('session', session, { token: result.accessToken, expires: now() + maxAge }, now())
    )
      throw new InputError('Too many console sessions.', 429);
    res.cookie(sessionCookie, session, { ...cookieOptions, maxAge });
    res.redirect(303, '/');
  }));
  router.post('/auth/logout', (req, res) => {
    if (!requestAllowed(req) || !read(req) || !validCsrf(cookie(req, sessionCookie), req.get('x-saplings-csrf')))
      throw new InputError('Invalid session or CSRF token.', 403);
    state.remove('session', cookie(req, sessionCookie));
    res.clearCookie(sessionCookie, cookieOptions);
    res.json({ signedOut: true });
  });
  return {
    router,
    authorization(req: Request) {
      if (!requestAllowed(req)) return undefined;
      const token = read(req);
      if (token && mutation(req.method) && !validCsrf(cookie(req, sessionCookie), req.get('x-saplings-csrf')))
        throw new InputError('Invalid CSRF token.', 403);
      return token ? 'Bearer ' + token : undefined;
    },
  };
}
