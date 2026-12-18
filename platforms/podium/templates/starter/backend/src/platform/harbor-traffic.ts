import { createHash, randomUUID } from 'node:crypto';
import type { GatewayConfig } from '@saplings/sdk/harbor';
const slug = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,100}$/.test(v);
type Bucket = { requests: number; errors: number; latencyTotalMs: number };
/** One actual running gateway instance, bound to its exact loaded config.
 * No user, URL, header, body, correlation ID or raw event retention. */
export function harborTraffic(config: GatewayConfig, clock = Date.now) {
  const digest = createHash('sha256').update(JSON.stringify(config)).digest('hex'),
    instance = randomUUID();
  const routes = config.spec.services.flatMap((service) =>
    service.routes.map((route) => ({ service: service.name, route: route.name })),
  );
  if (
    routes.length > 200 ||
    routes.some((r) => !slug(r.service) || !slug(r.route)) ||
    new Set(routes.map((r) => JSON.stringify([r.service, r.route]))).size !== routes.length
  )
    throw Error('Invalid bounded Harbor traffic routes');
  const allowed = new Map(routes.map((r) => [JSON.stringify([r.service, r.route]), r]));
  const buckets = new Map<string, Map<number, Bucket>>();
  let last = -1;
  function prune() {
    const now = Math.floor(clock() / 60000);
    if (!Number.isSafeInteger(now) || now < last) throw Error('Harbor metrics clock changed');
    last = now;
    for (const [key, rows] of buckets) {
      for (const minute of rows.keys()) if (minute < now - 59) rows.delete(minute);
      if (!rows.size) buckets.delete(key);
    }
    return now;
  }
  return {
    record(event: Record<string, unknown>) {
      if (
        event.type !== 'gateway.request' ||
        !slug(event.service) ||
        !slug(event.route) ||
        typeof event.status !== 'number' ||
        !Number.isInteger(event.status) ||
        event.status < 100 ||
        event.status > 599 ||
        typeof event.latencyMs !== 'number' ||
        !Number.isSafeInteger(event.latencyMs) ||
        event.latencyMs < 0 ||
        event.latencyMs > 600000
      )
        return;
      const key = JSON.stringify([event.service, event.route]);
      if (!allowed.has(key)) return;
      const minute = prune(),
        rows = buckets.get(key) ?? new Map<number, Bucket>(),
        old = rows.get(minute) ?? { requests: 0, errors: 0, latencyTotalMs: 0 };
      if (old.requests >= 1000000) return;
      rows.set(minute, {
        requests: old.requests + 1,
        errors: old.errors + (event.status >= 400 ? 1 : 0),
        latencyTotalMs: old.latencyTotalMs + event.latencyMs,
      });
      buckets.set(key, rows);
    },
    snapshot() {
      prune();
      return {
        mode: 'live' as const,
        configDigest: digest,
        instance,
        windowMinutes: 60,
        observedAt: clock(),
        routes: routes.map((r) => {
          const total = { requests: 0, errors: 0, latencyTotalMs: 0 };
          for (const b of buckets.get(JSON.stringify([r.service, r.route]))?.values() ?? []) {
            total.requests += b.requests;
            total.errors += b.errors;
            total.latencyTotalMs += b.latencyTotalMs;
          }
          return { ...r, ...total };
        }),
      };
    },
  };
}
