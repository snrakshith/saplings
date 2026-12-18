import type { Middleware } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { singletonHeader } from '../security/headers.js';

export function requireContentType(...types: string[]): Middleware {
  const allowed = types.map((type) => type.toLowerCase());
  if (
    !allowed.length ||
    allowed.some((type) => !/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(type))
  )
    throw new TypeError('Invalid content type policy');
  return (req, _res, next) => {
    try {
      const type = (singletonHeader(req, 'content-type') ?? '').split(';')[0].trim().toLowerCase();
      if (!allowed.includes(type))
        throw new HttpError('UNSUPPORTED_MEDIA_TYPE', 'Unsupported content type', 415);
    } catch (error) {
      return next(error);
    }
    next();
  };
}
export function limitContentLength(max: number): Middleware {
  if (!Number.isSafeInteger(max) || max < 1) throw Error('Invalid byte limit');
  return (req, _res, next) => {
    try {
      const len = singletonHeader(req, 'content-length');
      if (
        len !== undefined &&
        (!/^\d+$/.test(len) || !Number.isSafeInteger(Number(len)) || Number(len) > max)
      )
        throw new HttpError('PAYLOAD_TOO_LARGE', 'Request body too large', 413);
    } catch (error) {
      return next(error);
    }
    next();
  };
}
