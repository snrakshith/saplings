import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Router, type Request } from 'express';
import { RateLimiterMemory } from 'rate-limiter-flexible';
import { authorizationCodeClient, type AuthorizationCodeSettings } from '@saplings/kingsman';
import type { enterpriseAuthenticator } from './middleware/enterprise-auth.js';
import { memoryBrowserState, type BrowserStateStore } from './browser-state.js';
import type {DurableBrowserState} from './postgres-repository.js';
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
  state: BrowserStateStore | DurableBrowserState = memoryBrowserState(),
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

  async function read(req: Request) {
    if (req.get('host') !== redirect.host) return undefined;
    return (await state.get('session', cookie(req, sessionCookie), now()))?.token;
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
  router.get('/auth/status', async (req, res) => {
    res.json({ enabled: req.get('host') === redirect.host, session: Boolean(await read(req)) });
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
  router.get('/auth/login', async (req, res) => {
    if (req.get('host') !== redirect.host)
      throw new InputError('Use the configured local URL.', 403);
    await state.remove('pending', cookie(req, stateCookie));
    const attempt = client.begin();
    const id = opaque();
    if (
      !await state.put(
        'pending',
        id,
        { state: attempt.state, verifier: attempt.verifier, expires: now() + 300000 },
        now(),
      )
    )
      throw new InputError('Too many pending logins.', 429);
    res.cookie(stateCookie, id, { ...cookieOptions, maxAge: 300000 });
    res.redirect(303, attempt.url);
  });
  router.get('/auth/callback', async (req, res) => {
    if (req.get('host') !== redirect.host)
      throw new InputError('Use the configured local URL.', 403);
    const id = cookie(req, stateCookie);
    const attempt = await state.take('pending', id, now());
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
      throw new InputError('Identity provider exchange failed. Restart sign-in.', 401);
    }
    if (!(await verify('Bearer ' + result.accessToken)))
      throw new InputError('No authorized console grant.', 403);
    await state.remove('session', cookie(req, sessionCookie));
    const session = opaque();
    const maxAge = Math.min(result.expiresIn * 1000, 3600000);
    if (
      !await state.put('session', session, { token: result.accessToken, expires: now() + maxAge }, now())
    )
      throw new InputError('Too many console sessions.', 429);
    res.cookie(sessionCookie, session, { ...cookieOptions, maxAge });
    res.redirect(303, '/');
  });
  router.post('/auth/refresh',async(req,res)=>{
    if(!requestAllowed(req))throw new InputError('Cross-origin session request denied.',403);
    const id=cookie(req,sessionCookie),entry=await state.get('session',id,now());
    if(!entry)throw new InputError('Session expired. Sign in again.',401);
    if(!(await verify('Bearer '+entry.token)))throw new InputError('Identity provider unavailable or session no longer authorized. Sign in again.',401);
    const next=opaque();
    if(!await state.rotate(id,next,now()))throw new InputError('Session already rotated. Sign in again if necessary.',409);
    res.cookie(sessionCookie,next,{...cookieOptions,maxAge:Math.max(0,entry.expires-now())});
    res.json({refreshed:true});
  });
  router.post('/auth/logout', async (req, res) => {
    if (!requestAllowed(req)) throw new InputError('Cross-origin session request denied.', 403);
    await state.remove('session', cookie(req, sessionCookie));
    res.clearCookie(sessionCookie, cookieOptions);
    res.json({ signedOut: true });
  });
  return {
    router,
    async authorization(req: Request) {
      if (!requestAllowed(req)) return undefined;
      const token = await read(req);
      return token ? 'Bearer ' + token : undefined;
    },
  };
}
