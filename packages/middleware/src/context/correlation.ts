import { randomUUID } from 'node:crypto';
import type { Middleware } from '../core/contracts.js';

export function correlationId(): Middleware {
  return (req, res, next) => {
    const id = req.sapling?.correlationId ?? randomUUID();
    res.setHeader('X-Request-ID', id);
    next();
  };
}
