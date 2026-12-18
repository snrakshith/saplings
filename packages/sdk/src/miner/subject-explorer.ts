import { createHash, randomUUID } from 'node:crypto';
import type { Actor, Event, MinerStore, Window } from './types.js';
import { boundedReport, reportBudget } from './report-policy.js';
import { collection, day, key, permission, reject, window } from './validation.js';

type EventReader = (actor: Actor, range: Window, signal?: AbortSignal) => Promise<Event[]>;
/** Targeted privacy/support investigation, never a browsable people directory. */
export function createSubjectExplorer(
  store: MinerStore,
  events: EventReader,
  dimensions: ReadonlyMap<string, ReadonlySet<string>>,
  now: () => number,
  retentionDays: number,
) {
  return async (
    actor: Actor,
    range: Window,
    input: unknown,
    reason: unknown,
    offset: unknown = 0,
    signal?: AbortSignal,
  ) => {
    permission(actor, 'miner:read');
    permission(actor, 'miner:privacy');
    const subject = key(input);
    if (
      !/^[ua]:/.test(subject) ||
      typeof reason !== 'string' ||
      !/^[A-Za-z0-9][A-Za-z0-9_.:-]{2,79}$/.test(reason)
    )
      return reject('Exact subject and support/privacy case reference required.');
    if (
      range.cohort ||
      !Number.isSafeInteger(offset) ||
      (offset as number) < 0 ||
      (offset as number) >= 5000
    )
      return reject('Invalid inspection page.');
    window(range, Math.min(retentionDays, 7));
    if (range.from < now() - retentionDays * day || range.to > now() + day)
      return reject('Inspection outside retained time range.');
    const budget = reportBudget(signal);
    return boundedReport(budget, async () => {
      // Audit before any result, including an empty one. Hash subject; never log properties.
      await store.transaction(actor.tenantId, async (tx) => {
        const section = collection(actor, 'subject-inspection-audit');
        const rows = await tx.list<{ id: string; at: number }>(actor.tenantId, section);
        for (const row of rows.filter((row) => row.at < now() - retentionDays * day))
          await tx.delete(actor.tenantId, section, row.id);
        if (rows.filter((row) => row.at >= now() - retentionDays * day).length >= 10000)
          return reject('Inspection audit capacity reached.', 429);
        await tx.put(actor.tenantId, section, {
          id: randomUUID(),
          at: now(),
          actor: actor.subject,
          caseReference: reason,
          subjectDigest: createHash('sha256')
            .update(JSON.stringify([actor.tenantId, actor.projectId, actor.environment, subject]))
            .digest('hex'),
          from: range.from,
          to: range.to,
        });
      });
      const privacyBefore =
        (
          await store.get<{ token: string }>(
            actor.tenantId,
            collection(actor, 'snapshot-privacy'),
            'current',
          )
        )?.token ?? null;
      const canonical =
        (
          await store.get<{ canonical: string }>(
            actor.tenantId,
            collection(actor, 'aliases'),
            subject,
          )
        )?.canonical ?? subject;
      const rows = (await events(actor, range, budget)).filter((row) => row.subject === canonical);
      const privacyAfter =
        (
          await store.get<{ token: string }>(
            actor.tenantId,
            collection(actor, 'snapshot-privacy'),
            'current',
          )
        )?.token ?? null;
      if (privacyAfter !== privacyBefore)
        return reject('Subject data changed during inspection; retry.', 409);
      const start = offset as number;
      const page = rows.slice(start, start + 50);
      return {
        found: rows.length > 0,
        total: rows.length,
        firstSeen: rows[0]?.time ?? null,
        lastSeen: rows.at(-1)?.time ?? null,
        events: page.map((row) => ({
          event: row.name,
          at: row.time,
          properties: Object.fromEntries(
            Object.entries(row.properties).filter(
              ([property, value]) =>
                typeof value === 'string' &&
                dimensions.get(JSON.stringify([row.name, property]))?.has(value),
            ),
          ),
        })),
        next: start + 50 < Math.min(rows.length, 5000) ? start + 50 : null,
        truncated: rows.length > 5000,
      };
    });
  };
}
