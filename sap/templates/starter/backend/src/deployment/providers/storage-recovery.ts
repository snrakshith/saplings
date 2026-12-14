import type { Store, ActorContext } from '@saplings/sdk';
import type { createGovernedStorage } from '@saplings/sdk/storage';

type Service = ReturnType<typeof createGovernedStorage>;
type Cursor = { id: string; revision: number; after?: string };
type Pending = { id: string; status: string };
const cursorCollection = 'storage-governed-recovery';
const lanes = [
  {
    id: 'pending-uploads',
    kind: 'uploads',
    collection: 'storage-governed-pending-uploads',
    pending: ['reserved'],
  },
  {
    id: 'pending-deletes',
    kind: 'deletes',
    collection: 'storage-governed-pending-deletes',
    pending: ['executing', 'reconciling'],
  },
  // Historical lanes lazily backfill pre-index work through the authoritative service.
  { id: 'uploads', kind: 'uploads', collection: 'storage-governed-uploads', pending: ['reserved'] },
  {
    id: 'deletes',
    kind: 'deletes',
    collection: 'storage-governed-deletes',
    pending: ['executing', 'reconciling'],
  },
] as const;
const operationId = /^[A-Za-z0-9_-]{1,128}$/;

/** Background reconciliation only: never issues upload grants or dispatches deletes.
 * Each provider observation is fenced by the SDK's tenant transaction. Concurrent
 * worker replicas may repeat read-only observations, but cannot double-settle usage.
 * The durable cursor is advanced by CAS and wraps to retry transient failures.
 */
export function storageRecovery(store: Store, service: Service, tenantId: string, limit = 3) {
  if (!store.page || !store.transaction || !Number.isSafeInteger(limit) || limit < 1 || limit > 25)
    throw Error('Invalid storage recovery configuration');
  const actor: ActorContext = {
    tenantId,
    actorId: 'starter-storage-recovery',
    permissions: ['storage:write', 'storage:recover', 'storage:delete:execute'],
  };
  let active = false;
  return async (signal?: AbortSignal) => {
    const summary = { examined: 0, settled: 0, pending: 0, failed: 0, skipped: false };
    if (active || signal?.aborted) return { ...summary, skipped: true };
    active = true;
    try {
      const attempted = new Set<string>();
      for (const lane of lanes) {
        if (signal?.aborted) break;
        const old = await store.get<Cursor>(tenantId, cursorCollection, lane.id);
        if (
          old &&
          (!Number.isSafeInteger(old.revision) ||
            old.revision < 1 ||
            old.revision === Number.MAX_SAFE_INTEGER ||
            (old.after !== undefined && !operationId.test(old.after)))
        )
          throw Error('Invalid storage recovery cursor');
        const page = await store.page!<Pending>(tenantId, lane.collection, limit, old?.after);
        if (!Array.isArray(page.items) || page.items.length > limit)
          throw Error('Invalid storage recovery page');
        let previous = old?.after;
        const seen = new Set<string>(old?.after ? [old.after] : []);
        for (const row of page.items) {
          if (!row || typeof row.id !== 'string' || !operationId.test(row.id) || seen.has(row.id))
            throw Error('Invalid or repeated storage recovery row');
          seen.add(row.id);
          previous = row.id;
        }
        if (page.next !== undefined && (page.items.length !== limit || page.next !== previous))
          throw Error('Invalid storage recovery continuation');
        for (const row of page.items) {
          if (signal?.aborted) break;
          summary.examined++;
          if (!(lane.pending as readonly string[]).includes(row.status)) continue;
          const operation = lane.kind + ':' + row.id;
          if (attempted.has(operation)) continue;
          attempted.add(operation);
          try {
            const result =
              lane.kind === 'uploads'
                ? await service.recoverUpload(actor, row.id)
                : await service.reconcileDelete(actor, row.id);
            if (result.status === 'complete' || result.status === 'failed') summary.settled++;
            else summary.pending++;
          } catch {
            summary.failed++;
          }
        }
        // Do not advance beyond unprocessed rows on shutdown. Failed observations
        // remain pending and are revisited after the bounded scan wraps.
        if (signal?.aborted) break;
        await store.transaction!(tenantId, async (tx) => {
          const current = await tx.get<Cursor>(tenantId, cursorCollection, lane.id);
          if ((current?.revision ?? 0) !== (old?.revision ?? 0)) return;
          await tx.put(tenantId, cursorCollection, {
            id: lane.id,
            revision: (old?.revision ?? 0) + 1,
            ...(page.next !== undefined && { after: page.next }),
          });
        });
      }
      return summary;
    } finally {
      active = false;
    }
  };
}
