import { createHash } from 'node:crypto';
import type { RateState } from '@saplings/security';
import type { RequestHandler } from 'express';
import { RequestError } from './auth.js';

/** Fixed, host-selected buckets; use the deployment's shared rate state. */
export function serviceRateLimit(
  state: RateState | undefined,
  scope: { projectId: string; tenantId: string; environment: string },
  operation: string,
  maximum: number,
): RequestHandler {
  if (!Number.isSafeInteger(maximum) || maximum < 1) throw Error('Invalid service rate limit.');
  return async (req, res, next) => {
    if (!state) throw new RequestError('Service rate limiting is unavailable.', 503);
    const address = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    // Never persist raw client IPs or allow a caller-supplied token to select a bucket.
    const identity = createHash('sha256').update(address).digest('hex');
    const key = JSON.stringify([
      'starter-service-v1',
      scope.projectId,
      scope.tenantId,
      scope.environment,
      operation,
      identity,
    ]);
    let count: number;
    try {
      ({ count } = await state.increment(key, 60_000));
      if (!Number.isSafeInteger(count) || count < 1) throw Error('Invalid rate state.');
    } catch {
      throw new RequestError('Service rate limiting is unavailable.', 503);
    }
    if (count > maximum) {
      res.set('Retry-After', '60');
      throw new RequestError('Too many requests. Try again shortly.', 429);
    }
    next();
  };
}
