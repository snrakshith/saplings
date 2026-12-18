import type { Middleware } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';

export function requireContentType(...types: string[]): Middleware {
  return (req, _res, next) => {
    const type = String(req.headers['content-type'] ?? '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (!types.includes(type))
      return next(new HttpError('UNSUPPORTED_MEDIA_TYPE', 'Unsupported content type', 415));
    next();
  };
}
export function limitContentLength(max: number): Middleware {
  if (!Number.isSafeInteger(max) || max < 1) throw Error('Invalid byte limit');
  return (req, _res, next) => {
    const len = req.headers['content-length'];
    if (len !== undefined && (!/^\d+$/.test(len) || Number(len) > max))
      return next(new HttpError('PAYLOAD_TOO_LARGE', 'Request body too large', 413));
    next();
  };
}
