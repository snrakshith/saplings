import type { ErrorMiddleware, Middleware, MiddlewareConfig, ErrorEnvelope } from './contracts.js';
import { json } from '../response/json.js';

export class HttpError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly statusCode = 400,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export function notFound(): Middleware {
  return (_req, _res, next) => next(new HttpError('NOT_FOUND', 'Resource not found', 404));
}
export function errorHandler(config: MiddlewareConfig = {}): ErrorMiddleware {
  return (error, req, res, next) => {
    if (res.headersSent || res.writableEnded) return next(error);
    const id = String(res.getHeader('X-Request-ID') ?? req.sapling?.correlationId ?? '');
    try {
      config.onError?.(error, id);
    } catch {}
    const e = error as { statusCode?: number; status?: number; code?: string; message?: string };
    const candidate =
      e?.code === 'LIMIT_FILE_SIZE'
        ? 413
        : typeof e?.code === 'string' && e.code.startsWith('LIMIT_')
          ? 400
          : (e?.statusCode ?? e?.status ?? 500);
    const status =
      Number.isInteger(candidate) && candidate >= 400 && candidate <= 599 ? candidate : 500;
    const trusted = error instanceof HttpError;
    const body: ErrorEnvelope = {
      error: {
        code: trusted ? error.code : status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
        message: status >= 500 ? 'Unexpected error' : trusted ? error.message : 'Request rejected',
        ...(trusted && status < 500 && error.details ? { details: error.details } : {}),
      },
      correlationId: id,
    };
    json(res, status, body);
  };
}
