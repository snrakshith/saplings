import { createHash } from 'node:crypto';
import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { getVerifiedPrincipal } from '../auth/principal.js';
import { getIngressContext } from '../security/ingress.js';
import { boundedInteger, policyBudget, type PolicyBudgetOptions } from './budget.js';

export interface RateLimitWindow {
  count: number;
  resetAt: number;
}
/** Atomic fixed window: first increment starts the window; concurrent callers never lose increments.
 * Structurally compatible with Security RateState / SDK StoreRateState.
 * On timeout or ambiguous commit, do not retry the increment.
 */
export interface RateLimitStore {
  increment(key: string, windowMs: number, signal?: AbortSignal): Promise<RateLimitWindow>;
}
export type RateLimitScope = 'ip' | 'principal' | 'tenant' | 'route';
export interface RateLimitOptions extends PolicyBudgetOptions {
  store: RateLimitStore;
  /** Stable application/environment namespace and declared route ID, never req.url. */
  namespace: string;
  route: string;
  scope: RateLimitScope;
  maxRequests: number;
  windowMs: number;
  /** Default closed. Explicit public read availability exception; never for credentials or mutations. */
  failureMode?: 'closed' | 'public-read';
  onDecision?: (event: {
    route: string;
    scope: RateLimitScope;
    outcome: 'allowed' | 'limited' | 'unavailable' | 'bypassed';
  }) => void;
}
const identifier = /^[A-Za-z0-9._:/-]{1,120}$/;
function identity(req: Request, scope: RateLimitScope): string[] {
  if (scope === 'route') return [];
  if (scope === 'ip') {
    const ip = getIngressContext(req)?.clientIP;
    if (!ip) throw new HttpError('INGRESS_REQUIRED', 'Trusted ingress required', 400);
    return [ip];
  }
  const principal = getVerifiedPrincipal(req);
  if (!principal) throw new HttpError('UNAUTHENTICATED', 'Authentication required', 401);
  return scope === 'tenant' ? [principal.tenantId] : [principal.tenantId, principal.userId];
}

/** Local-only bounded store. Full capacity refuses new keys instead of evicting active limits. */
export class MemoryRateLimitStore implements RateLimitStore {
  private readonly windows = new Map<string, RateLimitWindow>();
  private readonly capacity: number;
  private sweep: IterableIterator<[string, RateLimitWindow]> | undefined;
  constructor(capacity = 10_000) {
    this.capacity = boundedInteger(capacity, 100_000, 'rate store capacity');
  }
  async increment(key: string, windowMs: number): Promise<RateLimitWindow> {
    if (typeof key !== 'string' || !identifier.test(key)) throw new TypeError('Invalid rate key');
    boundedInteger(windowMs, 86_400_000, 'rate window');
    const now = Date.now();
    let entry = this.windows.get(key);
    if (!entry || entry.resetAt <= now) {
      if (this.windows.size >= this.capacity) {
        this.sweep ??= this.windows.entries();
        for (let n = 0; n < Math.min(this.capacity, 128); n++) {
          let item = this.sweep.next();
          if (item.done) {
            this.sweep = this.windows.entries();
            item = this.sweep.next();
            if (item.done) break;
          }
          const [id, value] = item.value;
          if (value.resetAt <= now && id !== key) this.windows.delete(id);
        }
      }
      if (!this.windows.has(key) && this.windows.size >= this.capacity)
        throw new Error('Rate store capacity reached');
      entry = { count: 1, resetAt: now + windowMs };
    } else
      entry = { count: Math.min(Number.MAX_SAFE_INTEGER, entry.count + 1), resetAt: entry.resetAt };
    this.windows.set(key, entry);
    return { ...entry };
  }
}
export function rateLimit(options: RateLimitOptions): Middleware {
  const { store, namespace, route, scope, onDecision } = options;
  const maximum = boundedInteger(options.maxRequests, 1_000_000, 'rate maximum');
  const windowMs = boundedInteger(options.windowMs, 86_400_000, 'rate window');
  const mode = options.failureMode ?? 'closed';
  if (
    !store ||
    typeof store.increment !== 'function' ||
    typeof namespace !== 'string' ||
    !identifier.test(namespace) ||
    typeof route !== 'string' ||
    !identifier.test(route) ||
    !['ip', 'principal', 'tenant', 'route'].includes(scope) ||
    !['closed', 'public-read'].includes(mode) ||
    (mode === 'public-read' && !['ip', 'route'].includes(scope)) ||
    (onDecision !== undefined && typeof onDecision !== 'function')
  )
    throw new TypeError('Invalid rate policy');
  const run = policyBudget(options, 2_000);
  const report = (
    outcome: Parameters<NonNullable<RateLimitOptions['onDecision']>>[0]['outcome'],
  ) => {
    try {
      onDecision?.({ route, scope, outcome });
    } catch {}
  };
  return async (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    let key: string;
    try {
      // Hash includes scope and window length; does not expose identity or raw URLs to backing store.
      key = createHash('sha256')
        .update(JSON.stringify([namespace, route, scope, windowMs, ...identity(req, scope)]))
        .digest('hex');
    } catch (error) {
      res.setHeader('Cache-Control', 'no-store');
      return next(error);
    }
    let result: RateLimitWindow;
    try {
      result = await run(req, 'rate-limit', (signal) => store.increment(key, windowMs, signal));
      if (
        !result ||
        !Number.isSafeInteger(result.count) ||
        result.count < 1 ||
        !Number.isSafeInteger(result.resetAt) ||
        result.resetAt < 1 ||
        result.resetAt > Date.now() + windowMs + 5_000
      )
        throw new Error('Invalid rate store result');
    } catch {
      // Even explicitly public read bypass cannot follow a request abort or a presented credential.
      const safePublic =
        mode === 'public-read' &&
        ['GET', 'HEAD'].includes(req.method ?? '') &&
        !getVerifiedPrincipal(req) &&
        !req.sapling?.userId &&
        !req.sapling?.tenantId &&
        !['authorization', 'cookie', 'x-api-key', 'x-sapling-assertion'].some(
          (header) => req.headers[header] !== undefined,
        ) &&
        !req.saplingSignal?.aborted &&
        !res.writableEnded &&
        !res.destroyed;
      if (res.writableEnded || res.destroyed) return;
      res.setHeader('Cache-Control', 'no-store');
      if (safePublic) {
        report('bypassed');
        return next();
      }
      report('unavailable');
      return next(new HttpError('RATE_STORE_UNAVAILABLE', 'Rate limit unavailable', 503));
    }
    if (res.writableEnded || res.destroyed) return;
    const seconds = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
    res.setHeader('RateLimit-Limit', String(maximum));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, maximum - result.count)));
    res.setHeader('RateLimit-Reset', String(seconds));
    if (result.count > maximum) {
      report('limited');
      res.setHeader('Retry-After', String(seconds));
      res.setHeader('Cache-Control', 'no-store');
      return next(new HttpError('RATE_LIMITED', 'Rate limit exceeded', 429));
    }
    report('allowed');
    next();
  };
}
