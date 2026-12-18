import { randomUUID } from 'node:crypto';
import type { Middleware } from '../core/contracts.js';
import { getRequestContext, validRequestId } from './request-context.js';

export function correlationId(): Middleware {
  return (req, res, next) => {
    const id =
      getRequestContext(req)?.requestId ??
      (validRequestId(req.sapling?.correlationId) ? req.sapling.correlationId : randomUUID());
    res.setHeader('X-Request-ID', id);
    next();
  };
}
