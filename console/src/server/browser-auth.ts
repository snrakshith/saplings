import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Router, type Request } from 'express';
import { RateLimiterMemory } from 'rate-limiter-flexible';
import { authorizationCodeClient, type AuthorizationCodeSettings } from '@saplings/kingsman';
import type { enterpriseAuthenticator } from './middleware/enterprise-auth.js';
import { InputError } from './input.js';

const stateCookie = 'saplings-console-login';
const sessionCookie = 'saplings-console-session';
const cookieOptions = { httpOnly: true, sameSite: 'lax' as const, path: '/' };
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
) {
  const redirect = new URL(settings.redirectUri);
  if (
    redirect.protocol !== 'http:' ||
    redirect.hostname !== '127.0.0.1' ||
    redirect.pathname !== '/auth/callback' ||
    redirect.search ||
    redirect.hash
  )
    throw Error('Browser authentication requires an exact loopback callback');
  const client = authorizationCodeClient(settings, send);
  const pending = new Map<string, { state: string; verifier: string; expires: number }>();
  const sessions = new Map<string, { token: string; expires: number }>();
  function prune<T extends { expires: number }>(map: Map<string, T>) {
    for (const [id, entry] of map) if (entry.expires <= now()) map.delete(id);
  }
  function read(req: Request) {
    prune(sessions);
    if (req.get('host') !== redirect.host) return undefined;
    return sessions.get(cookie(req, sessionCookie))?.token;
  }
  function requestAllowed(req: Request) {
    return (
      req.get('host') === redirect.host &&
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
    res.json({ enabled: req.get('host') === redirect.host, session: Boolean(read(req)) });
  });
  const loginLimiter = new RateLimiterMemory({ points: 30, duration: 60 });
  router.use('/auth', async (req, res, next) => {
    try {
      await loginLimiter.consume(req.ip!);
    } catch {
      res.set('Retry-After', '60').status(429).json({ error: 'Too many authentication requests.' });
      return;
    }
    next();
  });
  router.get('/auth/login', (req, res) => {
    if (req.get('host') !== redirect.host)
      throw new InputError('Use the configured local URL.', 403);
    prune(pending);
    pending.delete(cookie(req, stateCookie));
    if (pending.size >= 200) throw new InputError('Too many pending logins.', 429);
    const attempt = client.begin();
    const id = opaque();
    pending.set(id, { state: attempt.state, verifier: attempt.verifier, expires: now() + 300000 });
    res.cookie(stateCookie, id, { ...cookieOptions, maxAge: 300000 });
    res.redirect(303, attempt.url);
  });
  router.get('/auth/callback', async (req, res) => {
    if (req.get('host') !== redirect.host)
      throw new InputError('Use the configured local URL.', 403);
    prune(pending);
    const id = cookie(req, stateCookie);
    const attempt = pending.get(id);
    pending.delete(id);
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
      result = await client.exchange(req.query.code, attempt.verifier);
    } catch {
      throw new InputError('Identity provider exchange failed.', 401);
    }
    if (!(await verify('Bearer ' + result.accessToken)))
      throw new InputError('No authorized console grant.', 403);
    prune(sessions);
    sessions.delete(cookie(req, sessionCookie));
    if (sessions.size >= 200) throw new InputError('Too many console sessions.', 429);
    const session = opaque();
    const maxAge = Math.min(result.expiresIn * 1000, 3600000);
    sessions.set(session, { token: result.accessToken, expires: now() + maxAge });
    res.cookie(sessionCookie, session, { ...cookieOptions, sameSite: 'strict', maxAge });
    res.redirect(303, '/');
  });
  router.post('/auth/logout', (req, res) => {
    if (!requestAllowed(req)) throw new InputError('Cross-origin session request denied.', 403);
    sessions.delete(cookie(req, sessionCookie));
    res.clearCookie(sessionCookie, { ...cookieOptions, sameSite: 'strict' });
    res.json({ signedOut: true });
  });
  return {
    router,
    authorization(req: Request) {
      if (!requestAllowed(req)) return undefined;
      const token = read(req);
      return token ? 'Bearer ' + token : undefined;
    },
  };
}
