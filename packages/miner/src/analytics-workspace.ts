import type { Actor, MinerStore, SavedReport, Scope, Window } from './types.js';
import { collection, day, key, permission, reject, window } from './validation.js';
import { boundedReport, reportBudget } from './report-policy.js';

type Board = { id: string; name: string; owner: string; revision: number; visibility: 'private' | 'workspace'; reports: string[]; columns: 1 | 2 };
type Rule = { id: string; owner: string; revision: number; reportId: string; kind: 'subscription' | 'alert'; days: number; everyHours: number; threshold?: number; direction?: 'above' | 'below'; nextAt: number; last?: { at: number; status: 'ready' | 'triggered' | 'not-triggered' | 'unavailable'; value?: number; from?: number; to?: number } };
type Run = (actor: Actor, range: Window, report: SavedReport, signal?: AbortSignal) => Promise<unknown>;
const record = (input: unknown) => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return reject('Expected analytics workspace object.');
  return input as Record<string, unknown>;
};
const integer = (input: unknown, min: number, max: number) => {
  if (typeof input !== 'number' || !Number.isSafeInteger(input) || input < min || input > max) return reject('Invalid analytics workspace number.');
  return input;
};
const name = (input: unknown) => {
  if (typeof input !== 'string' || !input.trim() || input.length > 100) return reject('Invalid board name.');
  return input.trim();
};
const owned = (actor: Actor, row: { owner: string } | undefined) => {
  if (!row || row.owner !== actor.subject) return reject('Analytics workspace item not found.', 404);
};
const revision = (old: { revision: number } | undefined, expected: unknown) => {
  if (integer(expected, 0, Number.MAX_SAFE_INTEGER - 1) !== (old?.revision ?? 0)) return reject('Analytics workspace revision conflict.', 409);
  return (old?.revision ?? 0) + 1;
};
export function createAnalyticsWorkspace(store: MinerStore, run: Run, now: () => number, retentionDays: number) {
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
      boards: boards.filter((item) => item.owner === actor.subject || item.visibility === 'workspace').map(({ owner, ...item }) => ({ ...item, editable: owner === actor.subject })),
      rules: rules.filter((item) => item.owner === actor.subject).map(({ owner: _owner, ...item }) => item),
    };
  }
  async function saveBoard(actor: Actor, input: unknown, expected: unknown) {
    permission(actor, 'miner:admin');
    const data = record(input);
    const id = key(data.id);
    if (!Array.isArray(data.reports) || !data.reports.length || data.reports.length > 6 || new Set(data.reports).size !== data.reports.length) return reject('Choose one to six distinct saved reports.');
    const reports = data.reports.map(key);
    if (data.visibility !== 'private' && data.visibility !== 'workspace') return reject('Invalid board visibility.');
    const visibility = data.visibility;
    const columns = integer(data.columns, 1, 2) as 1 | 2;
    const title = name(data.name);
    await store.transaction(actor.tenantId, async (tx) => {
      const location = section(actor, 'board');
      const old = await tx.get<Board>(actor.tenantId, location, id);
      if (old) owned(actor, old);
      if (!old && (await tx.list(actor.tenantId, location)).length >= 100) return reject('Board capacity reached.', 409);
      for (const reportId of reports) if (!(await tx.get(actor.tenantId, reportSection(actor), reportId))) return reject('Saved report not found.', 404);
      await tx.put(actor.tenantId, location, { id, name: title, reports, columns, visibility, owner: actor.subject, revision: revision(old, expected) });
    });
    return list(actor);
  }
  async function saveRule(actor: Actor, input: unknown, expected: unknown) {
    permission(actor, 'miner:admin');
    const data = record(input);
    const id = key(data.id), reportId = key(data.reportId);
    const days = integer(data.days, 1, retentionDays), everyHours = integer(data.everyHours, 1, 168);
    if (data.kind !== 'alert' && data.kind !== 'subscription') return reject('Invalid rule kind.');
    const kind = data.kind;
    const threshold = data.threshold;
    const direction = data.direction;
    if (kind === 'alert' && (typeof threshold !== 'number' || !Number.isFinite(threshold) || threshold < 0 || !['above', 'below'].includes(String(direction)))) return reject('Invalid alert threshold.');
    await store.transaction(actor.tenantId, async (tx) => {
      const location = section(actor, 'rule');
      const old = await tx.get<Rule>(actor.tenantId, location, id);
      if (old) owned(actor, old);
      if (!old && (await tx.list(actor.tenantId, location)).length >= 100) return reject('Rule capacity reached.', 409);
      const definition = await tx.get<SavedReport>(actor.tenantId, reportSection(actor), reportId);
      if (!definition) return reject('Saved report not found.', 404);
      // Only the privacy-enforced advanced trends projection may feed a numeric alert.
      if (kind === 'alert' && definition.type !== 'multi-trend') return reject('Alerts require a multi-event trend report.');
      await tx.put(actor.tenantId, location, { id, owner: actor.subject, reportId, kind, days, everyHours, nextAt: now(), revision: revision(old, expected), ...(kind === 'alert' ? { threshold, direction } : {}) });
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
    });
    return list(actor);
  }
  async function runBoard(actor: Actor, id: unknown, range: Window, signal?: AbortSignal) {
    permission(actor, 'miner:read');
    window(range, retentionDays);
    const board = await store.get<Board>(actor.tenantId, section(actor, 'board'), key(id));
    if (!board || (board.visibility !== 'workspace' && board.owner !== actor.subject)) return reject('Analytics workspace item not found.', 404);
    const budget = reportBudget(signal);
    return boundedReport(budget, async () => {
      const cards = [];
      // Sequential bounded execution prevents fan-out. Errors never include raw storage details.
      for (const id of board.reports) {
        const definition = await report(actor, id);
        const data = await run(actor, range, definition, budget);
        cards.push({ id, kind: definition.type === 'trend' ? 'trends' : definition.type, data });
      }
      return { id: board.id, name: board.name, columns: board.columns, range, cards };
    });
  }
  async function evaluate(actor: Actor, rule: Rule, signal?: AbortSignal): Promise<NonNullable<Rule['last']>> {
    const at = now();
    try {
      const to = Math.floor(at / day) * day;
      const definition = await report(actor, rule.reportId);
      const data = await run(actor, { from: to - rule.days * day, to }, definition, signal);
      if (rule.kind === 'subscription') return { at, status: 'ready', from: to - rule.days * day, to };
      if (definition.type !== 'multi-trend') return { at, status: 'unavailable' };
      const points = (data as { points?: { values: number[] }[] }).points;
      const value = points?.at(-1)?.values[0];
      if (typeof value !== 'number' || !Number.isFinite(value)) return { at, status: 'unavailable' };
      return { at, value, status: (rule.direction === 'above' ? value > rule.threshold! : value < rule.threshold!) ? 'triggered' : 'not-triggered' };
    } catch {
      return { at, status: 'unavailable' };
    }
  }
  async function checkRule(actor: Actor, id: unknown, signal?: AbortSignal) {
    permission(actor, 'miner:admin');
    const location = section(actor, 'rule');
    const rule = await store.get<Rule>(actor.tenantId, location, key(id));
    if (!rule || rule.owner !== actor.subject) return reject('Analytics workspace item not found.', 404);
    // Manual evaluation returns an ephemeral status; do not change the scheduled cadence.
    return evaluate(actor, rule, signal);
  }
  async function tick(scope: Scope, authorize: (owner: string) => Promise<Actor | undefined>, signal?: AbortSignal) {
    const location = section(scope, 'rule');
    const rows = (await store.list<Rule>(scope.tenantId, location)).filter((rule) => rule.nextAt <= now()).sort((a, b) => a.nextAt - b.nextAt || a.id.localeCompare(b.id)).slice(0, 4);
    for (const rule of rows) {
      if (signal?.aborted) break;
      // Authorize every scheduled run against current host grants. Never use a stored token.
      const actor = await authorize(rule.owner);
      const valid = actor && actor.subject === rule.owner && actor.tenantId === scope.tenantId && actor.projectId === scope.projectId && actor.environment === scope.environment && actor.permissions?.includes('miner:read') && actor.permissions?.includes('miner:admin');
      const last = valid ? await evaluate(actor, rule, signal) : { at: now(), status: 'unavailable' as const };
      if (signal?.aborted) break;
      await store.transaction(scope.tenantId, async (tx) => {
        const current = await tx.get<Rule>(scope.tenantId, location, rule.id);
        if (!current || current.revision !== rule.revision || current.nextAt !== rule.nextAt) return;
        // Only one competing worker can publish this scheduled occurrence.
        const { value: _value, ...receipt } = last;
        await tx.put(scope.tenantId, location, { ...current, last: receipt, nextAt: Math.max(now(), current.nextAt) + current.everyHours * 3600000 });
      });
    }
  }
  async function readSubscription(actor: Actor, id: unknown, signal?: AbortSignal) {
    permission(actor, 'miner:read');
    const rule = await store.get<Rule>(actor.tenantId, section(actor, 'rule'), key(id));
    if (!rule || rule.owner !== actor.subject || rule.kind !== 'subscription' || rule.last?.status !== 'ready' || rule.last.from === undefined || rule.last.to === undefined) return reject('Scheduled report is not available.', 404);
    const range = { from: rule.last.from, to: rule.last.to };
    if (range.from < now() - retentionDays * day) return reject('Scheduled report window is outside retention.', 410);
    const definition = await report(actor, rule.reportId);
    return { reportId: rule.reportId, range, scheduledAt: rule.last.at, generatedAt: now(), data: await run(actor, range, definition, signal) };
  }
  return { list, saveBoard, saveRule, remove, runBoard, checkRule, tick, readSubscription };
}
