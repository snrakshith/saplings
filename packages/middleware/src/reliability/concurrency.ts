import { AsyncResource } from 'node:async_hooks';
import type { Middleware, Request, Response, Next } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { getVerifiedPrincipal } from '../auth/principal.js';
import { boundedInteger } from './budget.js';

export interface ConcurrencyOptions {
  maxConcurrent: number;
  /** Requires verified tenant identity when set. */
  maxPerTenant?: number;
  maxQueued?: number;
  queueTimeoutMs?: number;
  retryAfterSeconds?: number;
  onDecision?: (event: {
    outcome: 'admitted' | 'queued' | 'shed' | 'expired' | 'cancelled' | 'released';
    active: number;
    queued: number;
  }) => void;
}
interface Pending {
  req: Request;
  res: Response;
  next: Next;
  tenant?: string;
  state: 'queued' | 'active' | 'done';
  timer?: ReturnType<typeof setTimeout>;
  signal?: AbortSignal;
  stop(): void;
  abort(): void;
  requestClosed(): void;
}
/** Per-process transport admission. Queue and in-flight counters share one instance per policy. */
export function concurrencyLimit(options: ConcurrencyOptions): Middleware {
  const maximum = boundedInteger(options.maxConcurrent, 100_000, 'concurrency limit');
  const perTenant =
    options.maxPerTenant === undefined
      ? undefined
      : boundedInteger(options.maxPerTenant, maximum, 'tenant concurrency limit');
  const maxQueued = boundedInteger(options.maxQueued ?? 0, 10_000, 'queue length', 0);
  const wait = boundedInteger(options.queueTimeoutMs ?? 1_000, 300_000, 'queue timeout');
  const retry = boundedInteger(options.retryAfterSeconds ?? 1, 3600, 'retry after');
  const observe = options.onDecision;
  if (observe !== undefined && typeof observe !== 'function')
    throw new TypeError('Invalid observer');
  const queue: Pending[] = [];
  const tenants = new Map<string, number>();
  let active = 0;
  let draining = false;
  const report = (
    outcome: Parameters<NonNullable<ConcurrencyOptions['onDecision']>>[0]['outcome'],
  ) => {
    try {
      observe?.({ outcome, active, queued: queue.length });
    } catch {}
  };
  const available = (tenant?: string) =>
    active < maximum && (perTenant === undefined || (tenants.get(tenant!) ?? 0) < perTenant);
  const live = ({ req, res }: Pending) =>
    !req.aborted && !req.saplingSignal?.aborted && !res.destroyed && !res.writableEnded;
  const detach = (entry: Pending) => {
    if (entry.timer) clearTimeout(entry.timer);
    entry.req.removeListener('aborted', entry.abort);
    entry.req.removeListener('close', entry.requestClosed);
    entry.signal?.removeEventListener('abort', entry.abort);
    entry.res.removeListener('finish', entry.stop);
    entry.res.removeListener('close', entry.stop);
    entry.res.removeListener('error', entry.stop);
  };
  const done = (entry: Pending, outcome: 'released' | 'cancelled' | 'expired') => {
    if (entry.state === 'done') return;
    if (entry.state === 'active') {
      active--;
      if (entry.tenant !== undefined) {
        const count = (tenants.get(entry.tenant) ?? 1) - 1;
        if (count === 0) tenants.delete(entry.tenant);
        else tenants.set(entry.tenant, count);
      }
    } else {
      const i = queue.indexOf(entry);
      if (i !== -1) queue.splice(i, 1);
    }
    entry.state = 'done';
    detach(entry);
    report(outcome);
    drain();
  };
  const reject = (res: Response, next: Next, code: string) => {
    if (res.destroyed || res.writableEnded) return;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Retry-After', String(retry));
    next(new HttpError(code, 'Server capacity unavailable', 503));
  };
  const admit = (entry: Pending) => {
    if (!live(entry)) return done(entry, 'cancelled');
    entry.state = 'active';
    if (entry.timer) clearTimeout(entry.timer);
    active++;
    if (entry.tenant !== undefined) tenants.set(entry.tenant, (tenants.get(entry.tenant) ?? 0) + 1);
    report('admitted');
    try {
      entry.next();
    } catch (error) {
      done(entry, 'released');
      entry.res.destroy(error instanceof Error ? error : undefined);
    }
  };
  function drain() {
    if (draining) return;
    draining = true;
    try {
      // Oldest eligible entry wins; saturated tenants cannot block other tenants.
      while (active < maximum) {
        const index = queue.findIndex((entry) => available(entry.tenant));
        if (index === -1) break;
        const [entry] = queue.splice(index, 1);
        admit(entry);
      }
    } finally {
      draining = false;
    }
  }
  return (req, res, next) => {
    const tenant = perTenant === undefined ? undefined : getVerifiedPrincipal(req)?.tenantId;
    if (perTenant !== undefined && !tenant) {
      res.setHeader('Cache-Control', 'no-store');
      return next(new HttpError('UNAUTHENTICATED', 'Authentication required', 401));
    }
    if (!available(tenant) && queue.length >= maxQueued) {
      report('shed');
      return reject(res, next, 'CONCURRENCY_LIMIT');
    }
    const entry: Pending = {
      req,
      res,
      next: AsyncResource.bind(next),
      tenant,
      signal: req.saplingSignal,
      state: 'queued',
      stop: () => done(entry, entry.state === 'active' ? 'released' : 'cancelled'),
      // Active permits follow the actual HTTP lifetime; cancelling a signal alone does not release them early.
      abort: () => {
        if (entry.state === 'queued') {
          done(entry, 'cancelled');
          queueMicrotask(() => reject(res, entry.next, 'ADMISSION_CANCELLED'));
        }
      },
      requestClosed: () => {
        if (!req.complete) done(entry, entry.state === 'active' ? 'released' : 'cancelled');
      },
    };
    if (!live(entry)) return;
    req.once('aborted', entry.requestClosed);
    req.once('close', entry.requestClosed);
    entry.signal?.addEventListener('abort', entry.abort, { once: true });
    res.once('finish', entry.stop);
    res.once('close', entry.stop);
    res.once('error', entry.stop);
    if (available(tenant)) return admit(entry);
    queue.push(entry);
    report('queued');
    entry.timer = setTimeout(() => {
      done(entry, 'expired');
      reject(res, entry.next, 'ADMISSION_TIMEOUT');
    }, wait);
    entry.timer.unref();
  };
}
