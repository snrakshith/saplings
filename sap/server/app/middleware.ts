import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';

export const requestContext: RequestHandler = (_req, res, next) => {
  const id = randomUUID();
  res.locals.requestId = id;
  res.set('X-Request-ID', id);
  next();
};

export function operatorAuth(token: string): RequestHandler {
  if (token.length < 32) throw new Error('Operator token too short');
  const digest = (value: string) => createHash('sha256').update(value).digest();
  const expected = digest(token);
  return (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const match = /^Bearer (.+)$/.exec(req.get('authorization') ?? '');
    if (!match || !timingSafeEqual(digest(match[1]), expected)) {
      res.status(401).json({ error: 'unauthorized', requestId: res.locals.requestId });
      return;
    }
    next();
  };
}
