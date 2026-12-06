import { boundedReport, enforceSmallGroups, reportBudget } from './report-policy.js';
import { campaignReport } from './campaigns.js';
import type { Actor, Event, EventInput, MinerStore, Schema, Window } from './types.js';
import { retention } from './reports.js';
import { collection, day, key, permission, reject, window } from './validation.js';

/** Versioned, deliberately low-cardinality product taxonomy. No user free text. */
export const productSchemas = Object.freeze({
  'product.signup.v1': Object.freeze({ channel: 'string' } as const),
  'product.active.v1': Object.freeze({ channel: 'string' } as const),
  'product.activated.v1': Object.freeze({ channel: 'string' } as const),
});
const channels = ['web', 'mobile', 'api', 'unknown'];
const names = Object.keys(productSchemas);
export function registerProductSchemas(schemas: Readonly<Record<string, Schema>>) {
  for (const name of names)
    if (Object.hasOwn(schemas, name)) {
      const schema = schemas[name];
      if (Object.keys(schema).length !== 1 || schema.channel !== 'string')
        reject('Incompatible product event schema: ' + name);
    }
  return { ...schemas, ...productSchemas };
}

/** Retain allowlisted enum values only, dropping unapproved fields rather than logging them. */
export function cleanProductEvent(input: unknown): EventInput {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return reject('Invalid product event.');
  const data = input as Record<string, unknown>;
  if (Object.keys(data).some((k) => !['id', 'name', 'at', 'properties'].includes(k)))
    return reject('Unknown event field.');
  const id = key(data.id),
    name = key(data.name);
  if (!names.includes(name)) return reject('Unregistered product event.');
  if (
    typeof data.at !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(data.at) ||
    !Number.isFinite(Date.parse(data.at)) ||
    new Date(data.at).toISOString() !== data.at
  )
    return reject('A canonical UTC event timestamp is required.');
  const props = data.properties ?? {};
  if (!props || typeof props !== 'object' || Array.isArray(props))
    return reject('Invalid event properties.');
  if (Object.keys(props).length > 32 || Buffer.byteLength(JSON.stringify(props)) > 4096)
    return reject('Event properties exceed budget.', 413);
  const channel = Object.hasOwn(props, 'channel')
    ? (props as Record<string, unknown>).channel
    : 'unknown';
  if (typeof channel !== 'string' || !channels.includes(channel))
    return reject('Invalid product channel.');
  return { id, name, at: data.at, properties: { channel } };
}

type Engine = {
  track(actor: Actor, input: EventInput): Promise<{ duplicate: boolean }>;
  events(actor: Actor, range: Window, signal?: AbortSignal): Promise<Event[]>;
};
const widgets = ['dau', 'wau', 'mau', 'activation', 'volume'] as const;
type Widget = (typeof widgets)[number];
type Dashboard = { id: string; owner: string; name: string; widgets: Widget[]; revision: number };
function dashboardInput(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return reject('Invalid dashboard.');
  const data = input as Record<string, unknown>;
  if (
    Object.keys(data).length !== 3 ||
    typeof data.name !== 'string' ||
    !data.name.trim() ||
    data.name.length > 100 ||
    /[\x00-\x1f\x7f]/.test(data.name) ||
    !Array.isArray(data.widgets) ||
    !data.widgets.length ||
    data.widgets.length > widgets.length ||
    data.widgets.some((w) => !widgets.includes(w)) ||
    new Set(data.widgets).size !== data.widgets.length
  )
    return reject('Invalid dashboard metadata.');
  return { id: key(data.id), name: data.name.trim(), widgets: [...data.widgets] as Widget[] };
}
function expectedRevision(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1)
    return reject('Invalid dashboard revision.');
  return value;
}
export function productMetrics(events: Event[], range: Window) {
  window(range, 90);
  if (range.to > 8.64e15) return reject('Invalid report timestamp.');
  const active = events.filter(
    (e) => e.time >= range.from && e.time < range.to && e.name === 'product.active.v1',
  );
  const end = range.to;
  const distinct = (days: number) =>
    new Set(
      active.filter((e) => e.time >= Math.max(range.from, end - days * day)).map((e) => e.subject),
    ).size;
  const buckets = new Map<string, { events: number; subjects: Set<string> }>();
  for (let t = Math.floor(range.from / day) * day; t < end; t += day)
    buckets.set(new Date(t).toISOString().slice(0, 10), { events: 0, subjects: new Set() });
  for (const e of events)
    if (e.time >= range.from && e.time < end && names.includes(e.name)) {
      const b = buckets.get(new Date(e.time).toISOString().slice(0, 10))!;
      b.events++;
      if (e.name === 'product.active.v1') b.subjects.add(e.subject);
    }
  const signups = new Set<string>(),
    activated = new Set<string>();
  for (const e of events
    .filter((e) => e.time >= range.from && e.time < end)
    .sort(
      (a, b) => a.time - b.time || (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id),
    )) {
    if (e.name === 'product.signup.v1') signups.add(e.subject);
    if (e.name === 'product.activated.v1' && signups.has(e.subject)) activated.add(e.subject);
  }
  return {
    dau: distinct(1),
    wau: distinct(7),
    mau: distinct(30),
    completeWindows: {
      dau: end - range.from >= day,
      wau: end - range.from >= 7 * day,
      mau: end - range.from >= 30 * day,
    },
    activation: {
      signups: signups.size,
      activated: activated.size,
      rate: signups.size ? activated.size / signups.size : null,
    },
    daily: [...buckets].map(([date, b]) => ({ date, volume: b.events, active: b.subjects.size })),
  };
}

/** One UTC signup-day cohort; later signup days are excluded, incomplete follow-up is null. */
export function productRetention(events: Event[], range: Window) {
  window(range, 90);
  if (range.from % day !== 0 || range.to % day !== 0)
    return reject('Retention requires completed UTC days.');
  const cohortEnd = range.from + day;
  const rows = events
    .filter(
      (e) =>
        e.time >= range.from &&
        e.time < range.to &&
        (e.name === 'product.active.v1' || (e.name === 'product.signup.v1' && e.time < cohortEnd)),
    )
    .sort((a, b) => a.time - b.time || (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id));
  const result = retention(rows, 'product.signup.v1', 'product.active.v1', 30);
  return {
    cohort: result.cohort,
    cohortStart: range.from,
    cohortEnd,
    observedThrough: range.to,
    days: result.days.map((point) => ({
      day: point.day,
      users: range.from + (point.day + 1) * day <= range.to ? point.users : null,
      rate: range.from + (point.day + 1) * day <= range.to ? point.rate : null,
    })),
  };
}

export function createProductAnalytics(
  store: MinerStore,
  engine: Engine,
  clock = Date.now,
  retentionDays = 90,
  minimum = 1,
) {
  function projectedMetrics(events: Event[], range: Window) {
    const metrics = productMetrics(events, range);
    if (range.cohort) {
      const daily = new Map<string, Set<string>>();
      for (const event of events)
        if (names.includes(event.name)) {
          const date = new Date(event.time).toISOString().slice(0, 10);
          const people = daily.get(date) ?? new Set<string>();
          people.add(event.subject);
          daily.set(date, people);
        }
      enforceSmallGroups(
        [
          metrics.dau,
          metrics.wau,
          metrics.mau,
          metrics.activation.signups,
          metrics.activation.activated,
          metrics.activation.signups - metrics.activation.activated,
          ...metrics.daily.map((row) => row.active),
          ...[...daily.values()].map((people) => people.size),
        ],
        minimum,
      );
    }
    return metrics;
  }
  const section = (actor: Actor) => collection(actor, 'product-dashboards');
  const owned = async (actor: Actor, id: string, tx: Pick<MinerStore, 'get'> = store) => {
    permission(actor, 'miner:read');
    const row = await tx.get<Dashboard>(actor.tenantId, section(actor), key(id));
    if (!row || row.owner !== actor.subject) return reject('Dashboard not found.', 404);
    return row;
  };
  return {
    async ingest(actor: Actor, inputs: unknown) {
      if (!actor.consent) return reject('Analytics consent required.', 403);
      if (
        !Array.isArray(inputs) ||
        !inputs.length ||
        inputs.length > 100 ||
        Buffer.byteLength(JSON.stringify(inputs)) > 65536
      )
        return reject('Event batch exceeds budget.', 413);
      let accepted = 0,
        duplicates = 0;
      const rejected: { index: number; status: number; retryable: boolean }[] = [];
      for (let i = 0; i < inputs.length; i++) {
        try {
          const result = await engine.track(actor, cleanProductEvent(inputs[i]));
          if (result.duplicate) duplicates++;
          else accepted++;
        } catch (error) {
          const status =
            typeof (error as { status?: unknown })?.status === 'number'
              ? (error as { status: number }).status
              : 503;
          const safe = [400, 403, 409, 413, 429, 503].includes(status) ? status : 503;
          rejected.push({ index: i, status: safe, retryable: safe === 429 || safe === 503 });
        }
      }
      return { accepted, duplicates, rejected };
    },
    async exportDashboard(actor: Actor, id: string, range: Window, signal?: AbortSignal) {
      const budget = reportBudget(signal);
      return boundedReport(budget, async () => {
        const dashboard = await owned(actor, id);
        window(range, retentionDays);
        const now = clock();
        if (range.to > now + 1 || range.from < now - retentionDays * day)
          return reject('Report window outside retained history.');
        const metrics = projectedMetrics(await engine.events(actor, range, budget), range);
        const values = Object.fromEntries(
          dashboard.widgets.map((widget) => [
            widget,
            widget === 'volume'
              ? metrics.daily.map(({ date, volume }) => ({ date, volume }))
              : widget === 'activation'
                ? metrics.activation
                : { count: metrics[widget], completeWindow: metrics.completeWindows[widget] },
          ]),
        );
        return {
          dashboard: { id: dashboard.id, name: dashboard.name, revision: dashboard.revision },
          window: { from: range.from, to: range.to, cohort: range.cohort ?? null },
          capturedAt: new Date(clock()).toISOString(),
          values,
        };
      });
    },
    async metrics(actor: Actor, range: Window, signal?: AbortSignal) {
      const budget = reportBudget(signal);
      return boundedReport(budget, async () => {
        permission(actor, 'miner:read');
        window(range, retentionDays);
        const now = clock();
        if (range.to > now + 1 || range.from < now - retentionDays * day)
          return reject('Report window outside retained history.');
        return projectedMetrics(await engine.events(actor, range, budget), range);
      });
    },
    async health(actor: Actor) {
      permission(actor, 'miner:read');
      const now = clock();
      const row = await store.get<{ acceptedAt: number }>(
        actor.tenantId,
        collection(actor, 'product-health'),
        'latest',
      );
      const lastAcceptedAt =
        row &&
        Number.isSafeInteger(row.acceptedAt) &&
        row.acceptedAt <= now &&
        row.acceptedAt >= now - retentionDays * day
          ? row.acceptedAt
          : null;
      return {
        observedAt: now,
        lastAcceptedAt,
        freshness:
          lastAcceptedAt === null
            ? 'unknown'
            : now - lastAcceptedAt <= 3600000
              ? 'recent'
              : 'stale',
      };
    },
    async retention(actor: Actor, range: Window) {
      permission(actor, 'miner:read');
      window(range, retentionDays);
      const now = clock();
      if (range.to > now || range.from < now - retentionDays * day || range.cohort !== undefined)
        return reject('Retention window outside retained history or unsupported cohort filter.');
      return productRetention(await engine.events(actor, range), range);
    },
    async campaigns(actor: Actor, range: Window, attributionDays: unknown) {
      permission(actor, 'miner:read');
      window(range, retentionDays);
      const now = clock();
      if (
        range.to > now + 1 ||
        range.from < now - retentionDays * day ||
        range.cohort !== undefined
      )
        return reject('Report window outside retained history or unsupported cohort filter.');
      return campaignReport(await engine.events(actor, range), range, attributionDays);
    },
    async createDashboard(actor: Actor, input: unknown) {
      permission(actor, 'miner:admin');
      permission(actor, 'miner:read');
      const data = dashboardInput(input),
        name = section(actor);
      return store.transaction(actor.tenantId, async (tx) => {
        if (await tx.get(actor.tenantId, name, data.id))
          return reject('Dashboard already exists.', 409);
        if ((await tx.list<Dashboard>(actor.tenantId, name)).length >= 1000)
          return reject('Dashboard limit reached.', 429);
        const row = { ...data, owner: actor.subject, revision: 1 };
        await tx.put(actor.tenantId, name, row);
        return row;
      });
    },
    async listDashboards(actor: Actor, after?: string) {
      permission(actor, 'miner:read');
      if (after !== undefined) key(after);
      const rows = (await store.list<Dashboard>(actor.tenantId, section(actor)))
        .filter((row) => row.owner === actor.subject && row.id > (after ?? ''))
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      return { items: rows.slice(0, 50), next: rows.length > 50 ? rows[49].id : null };
    },
    getDashboard: (actor: Actor, id: string) => owned(actor, id),
    async updateDashboard(actor: Actor, input: unknown, revision: unknown) {
      permission(actor, 'miner:admin');
      const data = dashboardInput(input),
        expected = expectedRevision(revision);
      return store.transaction(actor.tenantId, async (tx) => {
        const old = await owned(actor, data.id, tx);
        if (old.revision !== expected) return reject('Dashboard changed.', 409);
        const row = { ...data, owner: old.owner, revision: old.revision + 1 };
        await tx.put(actor.tenantId, section(actor), row);
        return row;
      });
    },
    async deleteDashboard(actor: Actor, id: string, revision: unknown) {
      permission(actor, 'miner:admin');
      const expected = expectedRevision(revision);
      return store.transaction(actor.tenantId, async (tx) => {
        const old = await owned(actor, id, tx);
        if (old.revision !== expected) return reject('Dashboard changed.', 409);
        await tx.delete(actor.tenantId, section(actor), id);
        return { id, deleted: true };
      });
    },
  };
}
