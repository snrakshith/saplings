import { browserSecurity, requestContext, type Middleware } from '@saplings/middleware';
import { Defender } from '@saplings/security';
import type { Request, Response } from 'express';

export function requestPolicy(origin?: URL): [Middleware, Middleware] {
  const allowedOrigins = [origin?.origin ?? process.env.CORS_ORIGIN ?? 'http://localhost:5173'];
  const security = new Defender({
    policy: {
      allowedOrigins,
      maxContentLength: 1024 * 1024,
    },
  });
  const preflight = security.preflight();
  return [
    requestContext(),
    browserSecurity({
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
      allowCredentials: Boolean(origin),
      preflight: (req, res, next) => preflight(req as Request, res as Response, next),
    }),
  ];
}
