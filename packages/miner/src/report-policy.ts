import { randomUUID } from 'node:crypto';
import type { Actor, MinerStore, Records, Window } from './types.js';
import { collection, day, permission, reject } from './validation.js';

/** Mutation token is committed atomically with event/identity/cohort changes. */
export async function invalidateReports(tx: Records, actor: Actor) {
  await tx.put(actor.tenantId, collection(actor, 'report-version'), {
    id: 'current',
    token: randomUUID(),
  });
}

export function reportBudget(signal?: AbortSignal) {
  return AbortSignal.any([AbortSignal.timeout(4000), ...(signal ? [signal] : [])]);
}
export function checkReportBudget(signal: AbortSignal) {
  if (signal.aborted) return reject('Report cancelled or deadline exceeded.', 504);
}
/** Keep the actual work observed even when the caller is disconnected. */
export async function boundedReport<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
  checkReportBudget(signal);
  let cancel!: () => void;
  const abort = new Promise<never>((_, fail) => {
    cancel = () => {
      try {
        checkReportBudget(signal);
      } catch (error) {
        fail(error);
      }
    };
    signal.addEventListener('abort', cancel, { once: true });
  });
  try {
    const result = await Promise.race([Promise.resolve().then(work), abort]);
    checkReportBudget(signal);
    return result;
  } catch (error) {
    checkReportBudget(signal);
    throw error;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

/** In-process, aggregate-only cache. No raw events, shared HTTP caches or stale fallback.
 * Cohorts bypass caching because their lookback may cross the moving retention cutoff.
 * All writers for a scope must participate in the transactional mutation-token protocol.
 */
export function createReportCache(store: MinerStore, retentionDays: number, clock: () => number) {
  const entries = new Map<string, { token: string; expires: number; value: unknown }>();
  async function version(actor: Actor) {
    return (
      await store.get<{ token: string }>(
        actor.tenantId,
        collection(actor, 'report-version'),
        'current',
      )
    )?.token;
  }
  return async function cached<T>(
    actor: Actor,
    range: Window,
    query: unknown,
    signal: AbortSignal,
    compute: () => Promise<T>,
  ): Promise<T> {
    permission(actor, 'miner:read');
    const started = clock();
    const cutoff = started - retentionDays * day;
    if (
      range.cohort ||
      range.from <= cutoff ||
      range.to > started ||
      range.from + retentionDays * day <= started + 15000
    )
      return compute();
    const token = await version(actor);
    // Legacy/unversioned scopes remain uncached until a participating write commits.
    if (!token) return compute();
    checkReportBudget(signal);
    const cacheKey = JSON.stringify([
      actor.tenantId,
      actor.projectId,
      actor.environment,
      actor.subject,
      [...(actor.permissions ?? [])].sort(),
      range.from,
      range.to,
      query,
    ]);
    const hit = entries.get(cacheKey);
    if (hit && hit.token === token && hit.expires > started) return structuredClone(hit.value) as T;
    entries.delete(cacheKey);
    const result = await compute();
    if ((await version(actor)) !== token)
      return reject('Report changed while being generated; retry.', 409);
    checkReportBudget(signal);
    if (entries.size >= 128) entries.delete(entries.keys().next().value!);
    entries.set(cacheKey, {
      token,
      expires: Math.min(started + 15000, range.from + retentionDays * day),
      value: structuredClone(result),
    });
    return result;
  };
}

/** Bounded scan for secondary report inputs; never silently truncates results. */
export async function reportRows<T>(
  store: MinerStore,
  actor: Actor,
  name: string,
  signal: AbortSignal,
): Promise<T[]> {
  const limit = 50000;
  checkReportBudget(signal);
  if (!store.page) return reject('Bounded report storage pagination is required.', 503);
  const rows: T[] = [];
  const seen = new Set<string>();
  let after: string | undefined;
  do {
    checkReportBudget(signal);
    const page = await store.page<T>(actor.tenantId, name, 500, after);
    checkReportBudget(signal);
    if (
      !Array.isArray(page.items) ||
      page.items.length > 500 ||
      rows.length + page.items.length > limit ||
      (rows.length + page.items.length === limit && page.next !== undefined)
    )
      return reject('Report exceeds row budget.', 413);
    rows.push(...page.items);
    if (page.next !== undefined) {
      if (
        typeof page.next !== 'string' ||
        !page.next ||
        !page.items.length ||
        seen.has(page.next) ||
        seen.size >= 100
      )
        return reject('Invalid report storage cursor.', 503);
      seen.add(page.next);
    }
    after = page.next;
  } while (after);
  return rows;
}

export function enforceSmallGroups(counts: Iterable<number>, minimum: number) {
  for (const count of counts)
    if (count > 0 && count < minimum)
      reject('Report suppressed by the minimum distinct-subject policy.', 403);
}

/** Process-local admission: one hot scope cannot consume every report slot.
 * Durable DB queries still enforce their own statement deadlines; this is not a
 * distributed rate limiter or a claim of cross-replica concurrency enforcement.
 */
export function createReportAdmission(globalLimit = 16, scopeLimit = 4) {
  let active = 0;
  const scopes = new Map<string, number>();
  return async <T>(actor: Actor, task: () => Promise<T>): Promise<T> => {
    const scope = JSON.stringify([actor.tenantId, actor.projectId, actor.environment]);
    const count = scopes.get(scope) ?? 0;
    if (active >= globalLimit || count >= scopeLimit)
      return reject('Analytics is busy; retry shortly.', 429);
    active++;
    scopes.set(scope, count + 1);
    try {
      return await task();
    } finally {
      active--;
      const next = (scopes.get(scope) ?? 1) - 1;
      if (next) scopes.set(scope, next);
      else scopes.delete(scope);
    }
  };
}
