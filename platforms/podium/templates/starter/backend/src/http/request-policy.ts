import {
  browserSecurity,
  requestContext,
  singletonHeader,
  type Middleware,
} from '@saplings/middleware';
import { Defender } from '@saplings/security';
import type { Request, Response } from 'express';

function browserPolicy(allowedOrigins: string[], credentials: boolean): Middleware {
  const security = new Defender({
    policy: { allowedOrigins, maxContentLength: 1024 * 1024 },
  });
  const preflight = security.preflight();
  return browserSecurity({
    allowedOrigins,
    allowedMethods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'authorization',
      'content-type',
      'x-csrf-token',
      'x-api-key',
      'idempotency-key',
      'x-request-id',
      'x-api-version',
      'x-saplings-tenant',
      'x-saplings-project',
      'x-saplings-environment',
    ],
    allowCredentials: credentials,
    preflight: (req, res, next) => preflight(req as Request, res as Response, next),
  });
}

export function requestPolicy(origin?: URL): [Middleware, Middleware] {
  const allowed = [origin?.origin ?? process.env.CORS_ORIGIN ?? 'http://localhost:5173'];
  const fixed = browserPolicy(allowed, Boolean(origin));
  if (origin) return [requestContext(), fixed];
  // Local server binds loopback. Vite preserves the browser's Host for its same-origin
  // API proxy, including ephemeral preview ports. This is not a cross-origin wildcard.
  const local: Middleware = (req, res, next) => {
    try {
      const presented = singletonHeader(req, 'origin');
      const host = singletonHeader(req, 'host');
      const url = presented && URL.parse(presented);
      const sameLoopback =
        url &&
        url.protocol === 'http:' &&
        url.origin === presented &&
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
        url.host === host &&
        ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '');
      if (sameLoopback && presented && !allowed.includes(presented))
        return browserPolicy([...allowed, presented], false)(req, res, next);
    } catch (error) {
      return next(error);
    }
    return fixed(req, res, next);
  };
  return [requestContext(), local];
}
