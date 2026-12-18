import { trackRequest } from '../hosting-security.js';
import { MemoryRateLimitStore } from '@saplings/sdk/harbor';
import type { RequestHandler } from 'express';
import type { SharedRateLimit } from '../shared-rate-limit.js';

/** Loopback-only console: limit work before authentication and discovery. */
export function consoleRateLimit(maximum = 600, shared?: SharedRateLimit): RequestHandler {
  if (!Number.isSafeInteger(maximum) || maximum < 1) throw Error('Invalid console rate limit');
  const store = shared ?? new MemoryRateLimitStore();
  return async (req, res, next) =>
    trackRequest(req, async () => {
      let result;
      try {
        result = await store.check(req.socket.remoteAddress ?? 'unknown', maximum, 60_000);
      } catch {
        res.status(503).json({ error: 'Rate limit store unavailable.' });
        return;
      }
      if (!result.allowed) {
        res.set(
          'Retry-After',
          String(Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000))),
        );
        res.status(429).json({ error: 'Too many console requests.' });
        return;
      }
      if (!res.destroyed) next();
    });
}
