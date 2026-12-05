import { randomUUID } from 'node:crypto';
import type { Actor, MinerStore, Records, Window } from './types.js';
import { collection, day, permission, reject } from './validation.js';

/** Mutation token is committed atomically with event/identity/cohort changes. */
export async function invalidateReports(tx: Records, actor: Actor) {
  await tx.put(actor.tenantId, collection(actor, 'report-version'), { id: 'current', token: randomUUID() });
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
    cancel = () => { try { checkReportBudget(signal); } catch (error) { fail(error); } };
    signal.addEventListener('abort', cancel, { once: true });
  });
  try {
    const result = await Promise.race([Promise.resolve().then(work), abort]);
    checkReportBudget(signal);
    return result;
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
    return (await store.get<{ token: string }>(actor.tenantId, collection(actor, 'report-version'), 'current'))?.token;
  }
  return async function cached<T>(actor: Actor, range: Window, query: unknown, signal: AbortSignal, compute: () => Promise<T>): Promise<T> {
    permission(actor, 'miner:read');
    const started = clock();
    const cutoff = started - retentionDays * day;
    if (range.cohort || range.from <= cutoff || range.to > started || range.from + retentionDays * day <= started + 15000)
      return compute();
    const token = await version(actor);
    // Legacy/unversioned scopes remain uncached until a participating write commits.
    if (!token) return compute();
    checkReportBudget(signal);
    const cacheKey = JSON.stringify([actor.tenantId, actor.projectId, actor.environment, actor.subject,
      [...(actor.permissions ?? [])].sort(), range.from, range.to, query]);
    const hit = entries.get(cacheKey);
    if (hit && hit.token === token && hit.expires > started) return structuredClone(hit.value) as T;
    entries.delete(cacheKey);
    const result = await compute();
    if (await version(actor) !== token) return reject('Report changed while being generated; retry.', 409);
    checkReportBudget(signal);
    if (entries.size >= 128) entries.delete(entries.keys().next().value!);
    entries.set(cacheKey, { token, expires: Math.min(started + 15000, range.from + retentionDays * day), value: structuredClone(result) });
    return result;
  };
}

export function enforceSmallGroups(counts: Iterable<number>, minimum: number) {
  for (const count of counts) if (count > 0 && count < minimum)
    reject('Report suppressed by the minimum distinct-subject policy.', 403);
}
