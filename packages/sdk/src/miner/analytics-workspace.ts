import { createHash } from 'node:crypto';
import type { Actor, MinerStore, Records, SavedReport, Scope, Window } from './types.js';
import { collection, day, key, permission, reject, window } from './validation.js';
import { boundedReport, reportBudget } from './report-policy.js';

type Widget = { title?: string; span?: 1 | 2; chart?: 'line' | 'bar' | 'table' };
type Board = {
  id: string;
  name: string;
  owner: string;
  revision: number;
  visibility: 'private' | 'workspace';
  reports: string[];
  columns: 1 | 2;
  widgets?: Record<string, Widget>;
};
type Rule = {
  id: string;
  owner: string;
  revision: number;
  reportId: string;
  kind: 'subscription' | 'alert';
  days: number;
  everyHours: number;
  threshold?: number;
  direction?: 'above' | 'below';
  nextAt: number;
  last?: {
    at: number;
    status: 'ready' | 'triggered' | 'not-triggered' | 'unavailable';
    value?: number;
    from?: number;
    to?: number;
    snapshotId?: string;
  };
};
type Snapshot = {
  id: string;
  ruleId: string;
  owner: string;
  reportId: string;
  range: Window;
  scheduledAt: number;
  generatedAt: number;
  data: unknown;
  privacyToken: string | null;
};
export type AnalyticsNotice = {
  id: string;
  owner: string;
  status: 'ready' | 'triggered';
  ruleId: string;
  at: number;
};
type NoticeWriter = (tx: Records, scope: Scope, notice: AnalyticsNotice) => Promise<void>;
type Run = (
  actor: Actor,
  range: Window,
  report: SavedReport,
  signal?: AbortSignal,
) => Promise<unknown>;
const record = (input: unknown) => {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return reject('Expected analytics workspace object.');
  return input as Record<string, unknown>;
};
const integer = (input: unknown, min: number, max: number) => {
  if (typeof input !== 'number' || !Number.isSafeInteger(input) || input < min || input > max)
    return reject('Invalid analytics workspace number.');
  return input;
};
const name = (input: unknown) => {
  if (typeof input !== 'string' || !input.trim() || input.length > 100)
    return reject('Invalid board name.');
  return input.trim();
};
const owned = (actor: Actor, row: { owner: string } | undefined) => {
  if (!row || row.owner !== actor.subject)
    return reject('Analytics workspace item not found.', 404);
};
const revision = (old: { revision: number } | undefined, expected: unknown) => {
  if (integer(expected, 0, Number.MAX_SAFE_INTEGER - 1) !== (old?.revision ?? 0))
    return reject('Analytics workspace revision conflict.', 409);
  return (old?.revision ?? 0) + 1;
};
export function createAnalyticsWorkspace(
  store: MinerStore,
  run: Run,
  now: () => number,
  retentionDays: number,
) {
  const section = (scope: Scope, kind: 'board' | 'rule') => collection(scope, 'workspace-' + kind);
  const reportSection = (scope: Scope) => collection(scope, 'reports');
  const report = async (actor: Actor, id: string) => {
    const result = await store.get<SavedReport>(actor.tenantId, reportSection(actor), key(id));
    if (!result) return reject('Saved report not found.', 404);
    return result;
  };
  // Bounded collections: writes use a transactional cap; reads never emit other owners' private items.
  async function list(actor: Actor) {
    permission(actor, 'miner:read');
    const [boards, rules] = await Promise.all([
      store.list<Board>(actor.tenantId, section(actor, 'board')),
      store.list<Rule>(actor.tenantId, section(actor, 'rule')),
    ]);
    return {
      boards: boards
        .filter((item) => item.owner === actor.subject || item.visibility === 'workspace')
        .map(({ owner, ...item }) => ({ ...item, editable: owner === actor.subject })),
      rules: rules
        .filter((item) => item.owner === actor.subject)
        .map(({ owner: _owner, ...item }) => item),
    };
  }
  async function saveBoard(actor: Actor, input: unknown, expected: unknown) {
    permission(actor, 'miner:admin');
    const data = record(input);
    const id = key(data.id);
    if (
      !Array.isArray(data.reports) ||
      !data.reports.length ||
      data.reports.length > 6 ||
      new Set(data.reports).size !== data.reports.length
    )
      return reject('Choose one to six distinct saved reports.');
    const reports = data.reports.map(key);
    if (data.visibility !== 'private' && data.visibility !== 'workspace')
      return reject('Invalid board visibility.');
    const visibility = data.visibility;
    const columns = integer(data.columns, 1, 2) as 1 | 2;
    const title = name(data.name);
    const widgets: Record<string, Widget> = Object.create(null);
    if (data.widgets !== undefined)
      for (const [id, raw] of Object.entries(record(data.widgets))) {
        if (!reports.includes(id)) return reject('Widget must reference a selected report.');
        const item = record(raw);
        if (item.chart !== undefined && !['line', 'bar', 'table'].includes(String(item.chart)))
          return reject('Invalid widget chart.');
        widgets[id] = {
          ...(item.title ? { title: name(item.title) } : {}),
          ...(item.span !== undefined ? { span: integer(item.span, 1, columns) as 1 | 2 } : {}),
          ...(item.chart !== undefined ? { chart: item.chart as Widget['chart'] } : {}),
        };
      }
    await store.transaction(actor.tenantId, async (tx) => {
      const location = section(actor, 'board');
      const old = await tx.get<Board>(actor.tenantId, location, id);
      if (old) owned(actor, old);
      if (!old && (await tx.list(actor.tenantId, location)).length >= 100)
        return reject('Board capacity reached.', 409);
      for (const reportId of reports)
        if (!(await tx.get(actor.tenantId, reportSection(actor), reportId)))
          return reject('Saved report not found.', 404);
      await tx.put(actor.tenantId, location, {
        id,
        name: title,
        reports,
        columns,
        widgets,
        visibility,
        owner: actor.subject,
        revision: revision(old, expected),
      });
    });
    return list(actor);
  }
  async function saveRule(actor: Actor, input: unknown, expected: unknown) {
    permission(actor, 'miner:admin');
    const data = record(input);
    const id = key(data.id),
      reportId = key(data.reportId);
    const days = integer(data.days, 1, retentionDays),
      everyHours = integer(data.everyHours, 1, 168);
    if (data.kind !== 'alert' && data.kind !== 'subscription') return reject('Invalid rule kind.');
    const kind = data.kind;
    const threshold = data.threshold;
    const direction = data.direction;
    if (
      kind === 'alert' &&
      (typeof threshold !== 'number' ||
        !Number.isFinite(threshold) ||
        threshold < 0 ||
        !['above', 'below'].includes(String(direction)))
    )
      return reject('Invalid alert threshold.');
    await store.transaction(actor.tenantId, async (tx) => {
      const location = section(actor, 'rule');
      const old = await tx.get<Rule>(actor.tenantId, location, id);
      if (old) owned(actor, old);
      if (!old && (await tx.list(actor.tenantId, location)).length >= 100)
        return reject('Rule capacity reached.', 409);
      const definition = await tx.get<SavedReport>(actor.tenantId, reportSection(actor), reportId);
      if (!definition) return reject('Saved report not found.', 404);
      // Only the privacy-enforced advanced trends projection may feed a numeric alert.
      if (kind === 'alert' && definition.type !== 'multi-trend')
        return reject('Alerts require a multi-event trend report.');
      await tx.put(actor.tenantId, location, {
        id,
        owner: actor.subject,
        reportId,
        kind,
        days,
        everyHours,
        nextAt: now(),
        revision: revision(old, expected),
        ...(kind === 'alert' ? { threshold, direction } : {}),
      });
    });
    return list(actor);
  }
  async function remove(actor: Actor, kind: 'board' | 'rule', id: unknown, expected: unknown) {
    permission(actor, 'miner:admin');
    await store.transaction(actor.tenantId, async (tx) => {
      const location = section(actor, kind);
      const old = await tx.get<Board | Rule>(actor.tenantId, location, key(id));
      owned(actor, old);
      revision(old, expected);
      await tx.delete(actor.tenantId, location, key(id));
      if (kind === 'rule')
        for (const snapshot of await tx.list<Snapshot>(
          actor.tenantId,
          collection(actor, 'workspace-snapshots'),
        ))
          if (snapshot.ruleId === id)
            await tx.delete(actor.tenantId, collection(actor, 'workspace-snapshots'), snapshot.id);
    });
    return list(actor);
  }
  async function runBoard(actor: Actor, id: unknown, range: Window, signal?: AbortSignal) {
    permission(actor, 'miner:read');
    window(range, retentionDays);
    const board = await store.get<Board>(actor.tenantId, section(actor, 'board'), key(id));
    if (!board || (board.visibility !== 'workspace' && board.owner !== actor.subject))
      return reject('Analytics workspace item not found.', 404);
    const budget = reportBudget(signal);
    return boundedReport(budget, async () => {
      const cards = [];
      // Sequential bounded execution prevents fan-out. Errors never include raw storage details.
      for (const id of board.reports) {
        const definition = await report(actor, id);
        const data = await run(actor, range, definition, budget);
        cards.push({
          id,
          kind: definition.type === 'trend' ? 'trends' : definition.type,
          data,
          widget: board.widgets && Object.hasOwn(board.widgets, id) ? board.widgets[id] : undefined,
        });
      }
      return { id: board.id, name: board.name, columns: board.columns, range, cards };
    });
  }
  async function evaluate(
    actor: Actor,
    rule: Rule,
    signal?: AbortSignal,
    capture?: (snapshot: Snapshot) => void,
  ): Promise<NonNullable<Rule['last']>> {
    const at = now();
    try {
      const to = Math.floor(at / day) * day;
      const range = { from: to - rule.days * day, to };
      const privacyToken =
        (
          await store.get<{ token: string }>(
            actor.tenantId,
            collection(actor, 'snapshot-privacy'),
            'current',
          )
        )?.token ?? null;
      const definition = await report(actor, rule.reportId);
      const data = await run(actor, range, definition, signal);
      if (rule.kind === 'subscription') {
        if (capture) {
          if (Buffer.byteLength(JSON.stringify(data)) > 128 * 1024)
            return { at, status: 'unavailable' };
          const id = createHash('sha256')
            .update(JSON.stringify([rule.id, rule.revision, rule.nextAt]))
            .digest('hex');
          capture({
            id,
            ruleId: rule.id,
            owner: actor.subject,
            reportId: rule.reportId,
            range,
            scheduledAt: rule.nextAt,
            generatedAt: at,
            data,
            privacyToken,
          });
          return { at, status: 'ready', from: range.from, to, snapshotId: id };
        }
        return { at, status: 'ready', from: range.from, to };
      }
      if (definition.type !== 'multi-trend') return { at, status: 'unavailable' };
      const points = (data as { points?: { values: number[] }[] }).points;
      const value = points?.at(-1)?.values[0];
      if (typeof value !== 'number' || !Number.isFinite(value))
        return { at, status: 'unavailable' };
      return {
        at,
        value,
        status: (rule.direction === 'above' ? value > rule.threshold! : value < rule.threshold!)
          ? 'triggered'
          : 'not-triggered',
      };
    } catch {
      return { at, status: 'unavailable' };
    }
  }
  async function checkRule(actor: Actor, id: unknown, signal?: AbortSignal) {
    permission(actor, 'miner:admin');
    const location = section(actor, 'rule');
    const rule = await store.get<Rule>(actor.tenantId, location, key(id));
    if (!rule || rule.owner !== actor.subject)
      return reject('Analytics workspace item not found.', 404);
    // Manual evaluation returns an ephemeral status; do not change the scheduled cadence.
    return evaluate(actor, rule, signal);
  }
  async function tick(
    scope: Scope,
    authorize: (owner: string) => Promise<Actor | undefined>,
    signal?: AbortSignal,
    notify?: NoticeWriter,
  ) {
    const location = section(scope, 'rule');
    const rows = (await store.list<Rule>(scope.tenantId, location))
      .filter((rule) => rule.nextAt <= now())
      .sort((a, b) => a.nextAt - b.nextAt || a.id.localeCompare(b.id))
      .slice(0, 4);
    for (const rule of rows) {
      if (signal?.aborted) break;
      // Authorize every scheduled run against current host grants. Never use a stored token.
      const actor = await authorize(rule.owner);
      const valid =
        actor &&
        actor.subject === rule.owner &&
        actor.tenantId === scope.tenantId &&
        actor.projectId === scope.projectId &&
        actor.environment === scope.environment &&
        actor.permissions?.includes('miner:read') &&
        actor.permissions?.includes('miner:admin');
      let snapshot: Snapshot | undefined;
      const last = valid
        ? await evaluate(actor, rule, signal, (value) => {
            snapshot = value;
          })
        : { at: now(), status: 'unavailable' as const };
      if (signal?.aborted) break;
      await store.transaction(scope.tenantId, async (tx) => {
        const current = await tx.get<Rule>(scope.tenantId, location, rule.id);
        if (!current || current.revision !== rule.revision || current.nextAt !== rule.nextAt)
          return;
        // Only one competing worker can publish this scheduled occurrence.
        const { value: _value, ...initialReceipt } = last;
        let receipt: NonNullable<Rule['last']> = initialReceipt;
        if (snapshot) {
          const token =
            (
              await tx.get<{ token: string }>(
                scope.tenantId,
                collection(scope, 'snapshot-privacy'),
                'current',
              )
            )?.token ?? null;
          if (token !== snapshot.privacyToken) receipt = { at: last.at, status: 'unavailable' };
          else {
            const location = collection(scope, 'workspace-snapshots');
            const previous = (await tx.list<Snapshot>(scope.tenantId, location))
              .filter((item) => item.ruleId === rule.id)
              .sort((a, b) => b.generatedAt - a.generatedAt);
            for (const item of previous.filter(
              (item, index) => index >= 9 || item.range.from < now() - retentionDays * day,
            ))
              await tx.delete(scope.tenantId, location, item.id);
            await tx.put(scope.tenantId, location, snapshot);
          }
        }
        if (notify && (receipt.status === 'ready' || receipt.status === 'triggered')) {
          const id = createHash('sha256')
            .update(
              JSON.stringify([
                scope.tenantId,
                scope.projectId,
                scope.environment,
                rule.id,
                rule.revision,
                rule.nextAt,
              ]),
            )
            .digest('hex');
          await notify(tx, scope, {
            id,
            owner: rule.owner,
            ruleId: rule.id,
            status: receipt.status,
            at: receipt.at,
          });
        }
        await tx.put(scope.tenantId, location, {
          ...current,
          last: receipt,
          nextAt: Math.max(now(), current.nextAt) + current.everyHours * 3600000,
        });
      });
    }
  }
  async function readSubscription(
    actor: Actor,
    id: unknown,
    signal?: AbortSignal,
    snapshotId?: unknown,
  ) {
    permission(actor, 'miner:read');
    if (signal?.aborted) return reject('Report cancelled.', 504);
    const rule = await store.get<Rule>(actor.tenantId, section(actor, 'rule'), key(id));
    if (!rule || rule.owner !== actor.subject || rule.kind !== 'subscription')
      return reject('Scheduled report is not available.', 404);
    const selected = snapshotId === undefined ? rule.last?.snapshotId : key(snapshotId);
    if (!selected) return reject('Scheduled report is not available.', 404);
    return store.transaction(actor.tenantId, async (tx) => {
      const snapshot = await tx.get<Snapshot>(
        actor.tenantId,
        collection(actor, 'workspace-snapshots'),
        selected,
      );
      const current = await tx.get<Rule>(actor.tenantId, section(actor, 'rule'), rule.id);
      if (
        !snapshot ||
        snapshot.owner !== actor.subject ||
        snapshot.ruleId !== rule.id ||
        current?.owner !== actor.subject ||
        current.kind !== 'subscription'
      )
        return reject('Scheduled report is not available.', 404);
      const token =
        (
          await tx.get<{ token: string }>(
            actor.tenantId,
            collection(actor, 'snapshot-privacy'),
            'current',
          )
        )?.token ?? null;
      if (snapshot.privacyToken !== token || snapshot.range.from < now() - retentionDays * day)
        return reject('Scheduled report expired or revoked.', 410);
      const { owner: _owner, privacyToken: _token, ...data } = snapshot;
      return data;
    });
  }
  async function listSnapshots(actor: Actor, id: unknown) {
    permission(actor, 'miner:read');
    const rule = await store.get<Rule>(actor.tenantId, section(actor, 'rule'), key(id));
    if (!rule || rule.owner !== actor.subject || rule.kind !== 'subscription')
      return reject('Scheduled report is not available.', 404);
    const token =
      (
        await store.get<{ token: string }>(
          actor.tenantId,
          collection(actor, 'snapshot-privacy'),
          'current',
        )
      )?.token ?? null;
    return (await store.list<Snapshot>(actor.tenantId, collection(actor, 'workspace-snapshots')))
      .filter(
        (item) =>
          item.ruleId === rule.id &&
          item.owner === actor.subject &&
          item.privacyToken === token &&
          item.range.from >= now() - retentionDays * day,
      )
      .sort((a, b) => b.generatedAt - a.generatedAt)
      .map(({ id, reportId, range, generatedAt }) => ({ id, reportId, range, generatedAt }));
  }
  return {
    list,
    saveBoard,
    saveRule,
    remove,
    runBoard,
    checkRule,
    tick,
    readSubscription,
    listSnapshots,
  };
}
