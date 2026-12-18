import type { ErrorRequestHandler, RequestHandler } from 'express';
import { asyncHandler, normalizeHttpError, HttpError as MiddlewareError, json } from './generated/middleware/dist/index.js';

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}
export function asyncRoute(handler: (req: Parameters<RequestHandler>[0], res: Parameters<RequestHandler>[1]) => Promise<unknown>): RequestHandler {
  return (req, res, next) => asyncHandler(() => handler(req, res))(req, res, next);
}
export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (res.destroyed || res.writableEnded) return;
  const normalized = normalizeHttpError(error);
  const status = error instanceof HttpError ? error.status : error instanceof MiddlewareError ? normalized.status :
    typeof error === 'object' && error !== null && 'status' in error && (error.status === 400 || error.status === 413) ? error.status : 500;
  const code = error instanceof HttpError ? error.code : status === 401 ? 'unauthorized' : status === 403 ? 'forbidden' :
    status === 429 ? 'rate_limited' : status === 503 ? 'service_unavailable' : status >= 500 ? 'internal_error' : 'invalid_request';
  if (status === 500) console.error('SAP request failed', res.locals.requestId);
  json(res, status, { error: code, requestId: res.locals.requestId });
};
