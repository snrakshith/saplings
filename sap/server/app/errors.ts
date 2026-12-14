import type { ErrorRequestHandler, RequestHandler } from 'express';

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
  return (req, res, next) => { void Promise.resolve(handler(req, res)).catch(next); };
}
export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error instanceof HttpError ? error.status :
    typeof error === 'object' && error !== null && 'status' in error && (error.status === 400 || error.status === 413) ? error.status : 500;
  const code = error instanceof HttpError ? error.code : status === 500 ? 'internal_error' : 'invalid_request';
  if (status === 500) console.error('SAP request failed', res.locals.requestId);
  res.status(status).json({ error: code, requestId: res.locals.requestId });
};
