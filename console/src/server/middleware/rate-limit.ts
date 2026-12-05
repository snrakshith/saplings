import { trackRequest } from '../hosting-security.js';
import { MemoryRateLimitStore } from '@saplings/harbor';
import type { RequestHandler } from 'express';

/** Loopback-only console: limit work before authentication and discovery. */
export function consoleRateLimit(maximum = 600): RequestHandler {
  if (!Number.isSafeInteger(maximum) || maximum < 1) throw Error('Invalid console rate limit');
  const store = new MemoryRateLimitStore();
  return async (req, res, next) => trackRequest(req, async () => {
    const result = await store.check(req.socket.remoteAddress ?? 'unknown', maximum, 60_000);
    if (!result.allowed) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000))));
      res.status(429).json({ error: 'Too many console requests.' });
      return;
    }
    if (!res.destroyed) next();
  });
}
