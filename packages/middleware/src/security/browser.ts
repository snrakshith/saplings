import type { Middleware, Request, Response } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { composeMiddleware } from '../core/compose.js';
import { policyBudget, type PolicyBudgetOptions } from '../reliability/budget.js';
import { getVerifiedPrincipal } from '../auth/principal.js';
import { credentialCookie } from '../auth/authenticate.js';
import { appendVary, headerToken, singletonHeader } from './headers.js';

const validOrigin = (value: string) => {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && url.origin === value;
  } catch {
    return false;
  }
};
const safe = new Set(['GET', 'HEAD', 'OPTIONS']);
function origins(values: readonly string[]) {
  if (values.some((value) => value.length > 512 || !validOrigin(value)))
    throw new TypeError('Exact allowed origins required');
  return new Set(values);
}
const denied = () => new HttpError('CORS_DENIED', 'Origin or preflight not allowed', 403);
export interface BrowserSecurityOptions extends PolicyBudgetOptions {
  allowedOrigins: readonly string[];
  allowedMethods: readonly string[];
  allowedHeaders?: readonly string[];
  allowCredentials?: boolean;
  /** Inject existing Security/Defender preflight and/or Helmet-compatible middleware. */
  preflight?: Middleware;
  headers?: Middleware;
}
function basicHeaders(): Middleware {
  return (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  };
}

/** Bounds callback-style policy hooks without treating promise resolution as authorization. */
function securityStage(
  middleware: Middleware,
  options: PolicyBudgetOptions,
  operation: string,
): Middleware {
  const run = policyBudget(options);
  return async (req, res, next) => {
    try {
      const advance = await run(
        req,
        operation,
        (signal) =>
          new Promise<boolean>((resolve, reject) => {
            let settled = false;
            const finish = (proceed: boolean, error?: unknown) => {
              if (settled) return;
              settled = true;
              res.removeListener('finish', ended);
              res.removeListener('close', ended);
              signal.removeEventListener('abort', cancelled);
              if (error !== undefined) reject(error);
              else resolve(proceed);
            };
            const ended = () => finish(false);
            const cancelled = () => finish(false, signal.reason ?? new Error('Policy cancelled'));
            res.once('finish', ended);
            res.once('close', ended);
            signal.addEventListener('abort', cancelled, { once: true });
            if (signal.aborted) return cancelled();
            if (res.writableEnded || res.destroyed) return ended();
            try {
              Promise.resolve(
                middleware(req, res, (err) => (err == null ? finish(true) : finish(false, err))),
              ).catch((err) => finish(false, err ?? new Error('Policy failed')));
            } catch (err) {
              finish(false, err ?? new Error('Policy failed'));
            }
          }),
      );
      if (advance && !res.writableEnded && !res.destroyed) next();
    } catch (error) {
      if (!res.writableEnded && !res.destroyed)
        next(
          error instanceof HttpError
            ? error
            : new HttpError('SECURITY_POLICY_UNAVAILABLE', 'Security policy unavailable', 503),
        );
    }
  };
}

/** Transport orchestration. Origin, method and header allowlists are exact; never reflect arbitrary origins. */
export function browserSecurity(options: BrowserSecurityOptions): Middleware {
  const allowed = origins(options.allowedOrigins);
  const methods = new Set(options.allowedMethods);
  const headers = new Set((options.allowedHeaders ?? []).map((name) => name.toLowerCase()));
  if (
    !methods.size ||
    [...methods].some((name) => !/^[A-Z]{1,20}$/.test(name)) ||
    [...headers].some((name) => !headerToken.test(name))
  )
    throw new TypeError('Invalid browser policy');
  const credentials = options.allowCredentials === true;
  const apply: Middleware = (req, res, next) => {
    try {
      for (const name of [
        'Access-Control-Allow-Origin',
        'Access-Control-Allow-Credentials',
        'Access-Control-Allow-Methods',
        'Access-Control-Allow-Headers',
      ])
        res.removeHeader(name);
      appendVary(res, 'Origin');
      const origin = singletonHeader(req, 'origin');
      const method = singletonHeader(req, 'access-control-request-method');
      const requested = singletonHeader(req, 'access-control-request-headers');
      if (method !== undefined || requested !== undefined) {
        if (req.method !== 'OPTIONS' || !origin || !method || !/^[A-Z]{1,20}$/.test(method))
          throw denied();
        appendVary(res, 'Access-Control-Request-Method', 'Access-Control-Request-Headers');
      }
      if (origin === undefined) return next();
      if (!allowed.has(origin)) throw denied();
      if (!methods.has(method ?? req.method ?? '')) throw denied();
      if (requested !== undefined) {
        if (requested.length > 4096) throw denied();
        const names = requested.split(',').map((name) => name.trim().toLowerCase());
        if (names.some((name) => !headerToken.test(name) || !headers.has(name))) throw denied();
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
      if (credentials) res.setHeader('Access-Control-Allow-Credentials', 'true');
      if (method) {
        res.setHeader('Access-Control-Allow-Methods', [...methods].join(', '));
        if (headers.size) res.setHeader('Access-Control-Allow-Headers', [...headers].join(', '));
      }
    } catch (error) {
      return next(error);
    }
    next();
  };
  const completePreflight: Middleware = (req, res, next) => {
    if (
      req.method === 'OPTIONS' &&
      singletonHeader(req, 'access-control-request-method') !== undefined
    ) {
      res.statusCode = 204;
      res.setHeader('Cache-Control', 'no-store');
      res.end();
      return;
    }
    next();
  };
  // Header defaults and no-store are applied before early Defender/CORS denials.
  // The host must configure injected Defender/Helmet with equivalent policies, not conflicting CORS directives.
  return composeMiddleware(
    noStore(),
    basicHeaders(),
    ...(options.headers ? [securityStage(options.headers, options, 'security-headers')] : []),
    apply,
    ...(options.preflight ? [securityStage(options.preflight, options, 'security-preflight')] : []),
    apply,
    completePreflight,
  );
}

export interface CsrfOptions extends PolicyBudgetOptions {
  sessionCookieName: string;
  headerName?: string;
  trustedOrigins: readonly string[];
  /** Host Security/session-bound verifier. Missing or invalid token must return false. */
  verify(req: Request, token: string, signal: AbortSignal): boolean | Promise<boolean>;
}
export function csrfProtection(options: CsrfOptions): Middleware {
  const allowed = origins(options.trustedOrigins);
  const cookieName = options.sessionCookieName;
  const name = (options.headerName ?? 'x-csrf-token').toLowerCase();
  if (
    !allowed.size ||
    !headerToken.test(cookieName) ||
    !headerToken.test(name) ||
    typeof options.verify !== 'function'
  )
    throw new TypeError('Invalid CSRF policy');
  const verify = options.verify;
  const run = policyBudget(options);
  return async (req, res, next) => {
    try {
      if (!safe.has(req.method ?? '')) {
        const session =
          getVerifiedPrincipal(req)?.credentialKind === 'session' ||
          credentialCookie(req, cookieName) !== undefined;
        if (session) {
          res.setHeader('Cache-Control', 'no-store');
          const origin = singletonHeader(req, 'origin');
          const token = singletonHeader(req, name);
          if (
            !origin ||
            !allowed.has(origin) ||
            !token ||
            token.length < 32 ||
            token.length > 4096 ||
            !/^[A-Za-z0-9._~+/=-]+$/.test(token)
          )
            throw new HttpError('CSRF_DENIED', 'CSRF verification failed', 403);
          let verified: boolean;
          try {
            verified = await run(req, 'csrf-verification', (signal) => verify(req, token, signal));
          } catch {
            throw new HttpError('CSRF_UNAVAILABLE', 'CSRF verification unavailable', 503);
          }
          if (verified !== true)
            throw new HttpError('CSRF_DENIED', 'CSRF verification failed', 403);
        }
      }
    } catch (error) {
      if (res.writableEnded || res.destroyed) return;
      return next(error);
    }
    next();
  };
}

export function noStore(): Middleware {
  return (_req: Request, res: Response, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  };
}
