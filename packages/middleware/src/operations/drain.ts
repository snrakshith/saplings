import type { Middleware } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { boundedInteger } from '../reliability/budget.js';

export interface DrainSnapshot {
  readonly draining: boolean;
  readonly active: number;
}
export function createDrainController(options: { retryAfterSeconds?: number } = {}) {
  const retry = boundedInteger(options.retryAfterSeconds ?? 1, 3600, 'drain retry');
  let draining = false,
    active = 0;
  const seen = new WeakSet<object>();
  const waiters = new Set<() => void>();
  const snapshot = (): DrainSnapshot => Object.freeze({ draining, active });
  const admission: Middleware = (req, res, next) => {
    if (seen.has(req)) return next();
    if (draining) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Retry-After', String(retry));
      res.setHeader('Connection', 'close');
      return next(new HttpError('SERVER_DRAINING', 'Server not accepting requests', 503));
    }
    if (req.aborted || res.destroyed || res.writableEnded) return;
    seen.add(req);
    active++;
    let done = false;
    const release = () => {
      if (done) return;
      done = true;
      active--;
      res.removeListener('finish', release);
      res.removeListener('close', release);
      res.removeListener('error', release);
      req.removeListener('aborted', release);
      if (active === 0) for (const wake of waiters) wake();
    };
    res.once('finish', release);
    res.once('close', release);
    res.once('error', release);
    req.once('aborted', release);
    next();
  };
  return Object.freeze({
    admission,
    snapshot,
    isReady: () => !draining,
    /** One-way admission stop. Host owns listener close and provider shutdown. */
    beginDrain: () => {
      draining = true;
      return snapshot();
    },
    waitForIdle(timeoutMs = 30000): Promise<boolean> {
      const timeout = boundedInteger(timeoutMs, 3600000, 'drain timeout');
      if (!draining) throw new Error('Begin drain before waiting for idle');
      if (!active) return Promise.resolve(true);
      if (waiters.size >= 64) throw new Error('Too many drain waiters');
      return new Promise((resolve) => {
        const finish = (idle: boolean) => {
          clearTimeout(timer);
          waiters.delete(wake);
          resolve(idle);
        };
        const wake = () => finish(true);
        const timer = setTimeout(() => finish(false), timeout);
        waiters.add(wake);
      });
    },
  });
}
