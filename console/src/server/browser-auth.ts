import { trackRequest, csrfFor, validCsrf, mutation, externalOrigin, requestOrigin } from './hosting-security.js';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Router, type Request } from 'express';
import { RateLimiterMemory } from 'rate-limiter-flexible';
import { authorizationCodeClient, type AuthorizationCodeSettings } from '@saplings/kingsman';
import type { enterpriseAuthenticator } from './middleware/enterprise-auth.js';
import { memoryBrowserState, type BrowserStateStore } from './browser-state.js';
import { InputError } from './input.js';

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
  audit: (event: 'login.success'|'login.failure'|'logout.local'|'logout.global'|'session.renew', actor: string|null, status: number) => void = () => {},
) {
  const redirect = new URL(settings.redirectUri);
  if (
    (configuredOrigin ? redirect.origin !== externalOrigin(configuredOrigin) : redirect.protocol !== 'http:' || redirect.hostname !== '127.0.0.1') ||
    redirect.username || redirect.password ||
    redirect.pathname !== '/auth/callback' ||
    redirect.search ||
    redirect.hash
  )
    throw Error('Browser authentication requires an exact loopback callback');
  if (!settings.issuer || !settings.jwksUri) throw Error('Browser login requires pinned OIDC issuer and JWKS URI');
  if(settings.rotateRefreshTokens&&!state.durable)throw Error('Rotating refresh tokens require encrypted durable browser state');
  const client = authorizationCodeClient(settings, send);
  const cookieOptions = { httpOnly: true, sameSite: 'lax' as const, path: '/', secure: redirect.protocol === 'https:' };
  const correctHost = (req: Request) => requestOrigin(req) === redirect.origin;
  const csrfAllowed = (req: Request) => validCsrf(cookie(req, sessionCookie), req.get('x-saplings-csrf'));

  const idleMs = 15 * 60 * 1000, absoluteMs = 60 * 60 * 1000;
  function record(event: Parameters<typeof audit>[0],actor:string|null,status:number){audit(event,actor,status);}
  function sessionFor(req: Request, allowExpiredAccess = false) {
    if (!correctHost(req)) return undefined;
    const session = state.get('session', cookie(req, sessionCookie), now());
    return session?.oidcVerified === true && session.subject && session.principalEpoch === state.principalEpoch(session.subject) && (session.absoluteExpires??0)>now() && (allowExpiredAccess || (session.accessExpires??0)>now()) ? session : undefined;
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
    res.json({ enabled: correctHost(req), session: Boolean(sessionFor(req) || sessionFor(req,true)?.refreshToken) });
  });
  router.get('/auth/csrf', (req, res) => {
    if (!requestAllowed(req) || !sessionFor(req,true)) throw new InputError('Browser session required.',403);
    res.json({ token: csrfFor(cookie(req,sessionCookie)) });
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
  router.get('/auth/login', async (req, res) => trackRequest(req, async () => {
    if (!correctHost(req))
      throw new InputError('Use the configured console URL.', 403);
    state.remove('pending', cookie(req, stateCookie));
    try { await client.discover(); } catch { record('login.failure',null,503);throw new InputError('Identity discovery verification failed.', 503); }
    const attempt = client.begin(req.query.fresh==='1');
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
  }));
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
      {record('login.failure',null,403);throw new InputError('Invalid or expired login attempt.', 403);}
    let result;
    try {
      result = await client.exchange(req.query.code, attempt.verifier, attempt.nonce, now);
    } catch {
      record('login.failure',null,401);throw new InputError('Identity provider exchange failed.', 401);
    }
    const grant = result.subject ? await verify('Bearer ' + result.accessToken, result.subject) : undefined;
    if (!result.subject || !grant) {record('login.failure',null,403);throw new InputError('No authorized console grant.', 403);}
    state.revokeSession(cookie(req, sessionCookie),now());
    const session = opaque();
    const started = now(), accessExpires = started + result.expiresIn * 1000, absoluteExpires = started + absoluteMs;
    const maxAge = Math.min(result.refreshToken ? Infinity : result.expiresIn * 1000, idleMs, absoluteMs);
    if (
      !state.put('session', session, { token: result.accessToken, expires: started + maxAge, oidcVerified: true, subject: result.subject, principalEpoch: state.principalEpoch(result.subject), absoluteExpires, accessExpires, mfaAt: result.mfaAt, refreshToken: result.refreshToken }, now())
    )
      throw new InputError('Too many console sessions.', 429);
    record('login.success',grant.id,200);
    res.cookie(sessionCookie, session, { ...cookieOptions, maxAge });
    res.redirect(303, '/');
  }));
  router.post('/auth/refresh', async (req,res) => trackRequest(req, async () => {
    if(!requestAllowed(req)||!csrfAllowed(req))throw new InputError('Invalid session or CSRF token.',403);
    const session=sessionFor(req),id=cookie(req,sessionCookie);
    const grant=session?.subject?await verify('Bearer '+session.token,session.subject):undefined;
    if(!session||!grant)throw new InputError('Session expired. Sign in again.',401);
    const next=opaque();
    if(!state.rotateSession(id,next,now()))throw new InputError('Session already rotated. Sign in again.',409);
    res.cookie(sessionCookie,next,{...cookieOptions,maxAge:Math.max(0,session.expires-now())});
    res.json({refreshed:true});
  }));
  router.post('/auth/renew', async (req,res) => {
    if(!requestAllowed(req)||!csrfAllowed(req))throw new InputError('Invalid session or CSRF token.',403);
    const session=sessionFor(req,true), id=cookie(req,sessionCookie);
    if(!session?.subject)throw new InputError('Session expired. Sign in again.',401);
    if(session.refreshToken && (session.accessExpires??0)-now()<=60000){
      // Consume the old encrypted session before network I/O: concurrent requests cannot reuse its refresh token.
      const claimed=state.take('session',id,now());
      if(!claimed?.refreshToken||claimed.subject!==session.subject)throw new InputError('Session already renewed or revoked.',401);
      try{
        const next=await client.refresh(claimed.refreshToken),grant=await verify('Bearer '+next.accessToken,session.subject);
        if(!grant||session.principalEpoch!==state.principalEpoch(session.subject)||!session.absoluteExpires||session.absoluteExpires<=now())throw Error('Session revoked');
        const newId=id,accessExpires=now()+next.expiresIn*1000,expires=Math.min(now()+idleMs,session.absoluteExpires);
        if(!state.put('session',newId,{...session,token:next.accessToken,refreshToken:next.refreshToken,accessExpires,expires},now()))throw Error('Session capacity');
        record('session.renew',grant.id,200);res.cookie(sessionCookie,newId,{...cookieOptions,maxAge:expires-now()});res.json({renewed:true,expires});return;
      }catch{record('login.failure',null,401);res.clearCookie(sessionCookie,cookieOptions);throw new InputError('Session renewal failed. Sign in again.',401);}
    }
    const grant=await verify('Bearer '+session.token,session.subject);
    if(!grant||!state.renew(id,now(),now()+idleMs))throw new InputError('Session expired. Sign in again.',401);
    const renewed=state.get('session',id,now())!;record('session.renew',grant.id,200);
    res.cookie(sessionCookie,id,{...cookieOptions,maxAge:renewed.expires-now()});res.json({renewed:true,expires:renewed.expires});
  });
  router.post('/auth/logout-all', async(req,res)=>{
    if(!requestAllowed(req)||!csrfAllowed(req))throw new InputError('Invalid session or CSRF token.',403);
    const session=sessionFor(req),grant=session?.subject?await verify('Bearer '+session.token,session.subject):undefined;
    if(!session?.subject||!grant)throw new InputError('Verified session required.',401);
    state.revokePrincipal(session.subject);state.revokeSession(cookie(req,sessionCookie),now());res.clearCookie(sessionCookie,cookieOptions);record('logout.global',grant.id,200);res.json({signedOut:true,endSessionUrl:client.endSessionUrl()});
  });
  router.post('/auth/logout', async (req, res) => {
    if (!requestAllowed(req)||!csrfAllowed(req)) throw new InputError('Invalid session or CSRF token.', 403);
    const session=sessionFor(req),grant=session?.subject?await verify('Bearer '+session.token,session.subject).catch(()=>undefined):undefined;
    state.revokeSession(cookie(req, sessionCookie),now());
    res.clearCookie(sessionCookie, cookieOptions);
    record('logout.local',grant?.id??null,200);res.json({ signedOut: true, endSessionUrl: client.endSessionUrl() });
  });
  return {
    router,
    freshMfa(req: Request) { const session=requestAllowed(req)?sessionFor(req):undefined; return Boolean(session?.mfaAt && session.mfaAt<=now() && now()-session.mfaAt<=300000); },
    authorization(req: Request) {
      if (!requestAllowed(req)) return undefined;
      const token = sessionFor(req)?.token;
      if (token && mutation(req.method) && !csrfAllowed(req)) throw new InputError('Invalid CSRF token.',403);
      return token ? 'Bearer ' + token : undefined;
    },
  };
}
