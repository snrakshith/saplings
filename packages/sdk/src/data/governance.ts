import type { ActorContext, Store, JsonRecord } from '../types.js';
import { atomic, fail, integer, scope, text, hash, now, object } from '../runtime/primitives.js';
import type { Row } from '../runtime/primitives.js';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.js';
/** Durable hold ledger. All governed deletions and hold mutations use the same tenant transaction. External systems need their own fencing. */
export class GovernanceService {
  constructor(
    private store: Store,
    private authorize: (ctx: ActorContext, permission: string) => Promise<void>,
    private policies: Readonly<
      Record<string, { days: number; terminalStatuses?: readonly string[] }>
    > = {},
  ) {}
  async setHold(ctx: ActorContext, reason: string) {
    scope(ctx);
    await this.authorize(ctx, 'governance:hold');
    return atomic(this.store, ctx.tenantId, async (tx) => {
      const id = 'current';
      const old = await tx.get<Row>(ctx.tenantId, 'legal-holds', id);
      if (old?.active === true) return old;
      const row = {
        id,
        active: true,
        reason: text(reason, 'reason', 500),
        setBy: ctx.actorId,
        setAt: now(),
        revision: integer(Number(old?.revision ?? 0) + 1, 'revision'),
      };
      await tx.put(ctx.tenantId, 'legal-holds', row);
      await new AuditService(tx, true).record(ctx, 'governance.hold.set', 'legal-holds', id, {
        revision: row.revision,
      });
      return row;
    });
  }
  async releaseHold(ctx: ActorContext, revision: number) {
    scope(ctx);
    await this.authorize(ctx, 'governance:release');
    return atomic(this.store, ctx.tenantId, async (tx) => {
      const old = await tx.get<Row>(ctx.tenantId, 'legal-holds', 'current');
      if (!old || old.active !== true || old.revision !== revision || old.setBy === ctx.actorId)
        return fail('Independent hold release and current revision required', 'CONFLICT', 409);
      const row = { ...old, active: false, releasedBy: ctx.actorId, releasedAt: now() };
      await tx.put(ctx.tenantId, 'legal-holds', row);
      await new AuditService(tx, true).record(
        ctx,
        'governance.hold.released',
        'legal-holds',
        'current',
        { revision },
      );
      return row;
    });
  }
  async held(ctx: ActorContext) {
    return (await this.store.get<Row>(ctx.tenantId, 'legal-holds', 'current'))?.active === true;
  }
  private retentionRule(collection: string) {
    const reserved =
      /^(audit|data-assets|workflow-snapshots|managed-resource-reconciliation|developer-services|developer-decisions|quality-gates|quality-observations|api-contracts|legal-holds|tenant-|billing-|invoices|subscriptions|wallet|payment|provider-|stripe-|outbox|durable-jobs|worker-|transactional-http|http-idempotency|idempotency(?:$|[-:])|realtime-consumer|retention-|console-domain-export-checkpoints|customer-runtime-cursors|customer-subscription-change-requests|customer-membership-effects|tenant-membership-revocations|console-ai-|subscription-requests)/;
    if (reserved.test(collection) || !Object.hasOwn(this.policies, collection))
      return fail('Retention collection not permitted', 'FORBIDDEN', 403);
    return this.policies[collection];
  }

  private eligible(row: Row, rule: { days: number; terminalStatuses?: readonly string[] }) {
    const at = Date.parse(String(row.createdAt));
    const cutoff = Date.now() - integer(rule.days, 'days', 1, 36500) * 86400000;
    return (
      Number.isFinite(at) &&
      at < cutoff &&
      (!rule.terminalStatuses || rule.terminalStatuses.includes(String(row.status)))
    );
  }

  private async retentionSnapshot(
    ctx: ActorContext,
    tx: Store,
    collection: string,
    after?: string,
  ) {
    const rule = this.retentionRule(collection);
    if ((await tx.get<Row>(ctx.tenantId, 'legal-holds', 'current'))?.active === true)
      return fail('Legal hold active', 'LEGAL_HOLD', 409);
    if (!tx.page) return fail('Cursor pagination required', 'CONFIG_REQUIRED', 503);
    const page = await tx.page<Row>(ctx.tenantId, collection, 50, after);
    const records = page.items
      .filter((row) => this.eligible(row, rule))
      .map((row) => ({ id: row.id, fingerprint: hash(JSON.stringify(row)) }));
    const snapshotHash = hash(
      JSON.stringify([
        ctx.tenantId,
        ctx.actorId,
        collection,
        after ?? null,
        hash(JSON.stringify(rule)),
        records,
        page.next ?? null,
      ]),
    );
    return { records, snapshotHash, next: page.next };
  }

  /** Read-only, bounded, actor-scoped preview of the exact records eligible for review. */
  async previewRetention(ctx: ActorContext, collection: string, after?: string) {
    scope(ctx);
    await this.authorize(ctx, 'governance:retention');
    return atomic(this.store, ctx.tenantId, async (tx) => {
      const snapshot = await this.retentionSnapshot(ctx, tx, collection, after);
      return {
        collection,
        after: after ?? null,
        next: snapshot.next ?? null,
        eligible: snapshot.records.length,
        deleted: 0,
        recordIds: snapshot.records.map((record) => record.id),
        snapshotHash: snapshot.snapshotHash,
      };
    });
  }

  /** Freeze an exact bounded record set, never a mutable query, for independent approval. */
  async requestRetention(
    ctx: ActorContext,
    collection: string,
    after?: string,
    expectedSnapshot?: string,
  ) {
    scope(ctx);
    await this.authorize(ctx, 'governance:retention');
    const rule = this.retentionRule(collection);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      const { records, snapshotHash, next } = await this.retentionSnapshot(
        ctx,
        tx,
        collection,
        after,
      );
      if (expectedSnapshot !== undefined && expectedSnapshot !== snapshotHash)
        return fail('Retention preview changed; preview again', 'CONFLICT', 409);
      if (!records.length) return fail('No eligible records on this page');
      const id = randomUUID();
      const createdAt = now();
      await tx.put(ctx.tenantId, 'retention-requests', {
        id,
        collection,
        records,
        requestedBy: ctx.actorId,
        status: 'pending',
        createdAt,
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        policyHash: hash(JSON.stringify(rule)),
        count: records.length,
      });
      return { id, count: records.length, next, status: 'pending', snapshotHash };
    });
  }

  /** Independent reviewer approves and executes the exact snapshot atomically. */
  async decideRetention(ctx: ActorContext, id: string, decision: 'approved' | 'rejected') {
    scope(ctx);
    await this.authorize(ctx, 'governance:retention:review');
    text(id, 'request id', 200);
    if (decision !== 'approved' && decision !== 'rejected') return fail('Invalid decision');
    return atomic(this.store, ctx.tenantId, async (tx) => {
      const request = await tx.get<Row>(ctx.tenantId, 'retention-requests', id);
      if (!request) return fail('Retention request not found', 'NOT_FOUND', 404);
      if (request.requestedBy === ctx.actorId)
        return fail('Independent reviewer required', 'FORBIDDEN', 403);
      if (request.status === decision) return { id, status: decision, deleted: request.deleted };
      if (request.status !== 'pending' || Date.parse(String(request.expiresAt)) <= Date.now())
        return fail('Retention request is no longer pending', 'CONFLICT', 409);
      let deleted = 0;
      if (decision === 'approved') {
        if ((await tx.get<Row>(ctx.tenantId, 'legal-holds', 'current'))?.active === true)
          return fail('Legal hold active', 'LEGAL_HOLD', 409);
        const collection = text(request.collection);
        const rule = this.retentionRule(collection);
        if (request.policyHash !== hash(JSON.stringify(rule)))
          return fail('Retention policy changed', 'CONFLICT', 409);
        const records = request.records as { id: string; fingerprint: string }[];
        if (!Array.isArray(records) || records.length < 1 || records.length > 50)
          return fail('Invalid retention snapshot', 'CONFLICT', 409);
        for (const record of records) {
          const row = await tx.get<Row>(ctx.tenantId, collection, record.id);
          if (!row || !this.eligible(row, rule) || hash(JSON.stringify(row)) !== record.fingerprint)
            return fail('Retention snapshot changed; request a new review', 'CONFLICT', 409);
        }
        for (const record of records) {
          if (!(await tx.delete(ctx.tenantId, collection, record.id)))
            return fail('Retention snapshot changed', 'CONFLICT', 409);
          await tx.put(ctx.tenantId, 'retention-evidence', {
            id: hash(JSON.stringify([id, record.id])),
            collection,
            recordHash: hash(record.id),
            deletedAt: now(),
            actorId: ctx.actorId,
            requestId: id,
          });
          deleted++;
        }
      }
      await tx.put(ctx.tenantId, 'retention-requests', {
        ...request,
        status: decision,
        decidedBy: ctx.actorId,
        decidedAt: now(),
        deleted,
      });
      return { id, status: decision, deleted };
    });
  }

  /** Explicitly configured domain collections only; never removes audit, replay or financial records by default. */
  async sweep(
    ctx: ActorContext,
    collection: string,
    opts: { after?: string; limit?: number; confirm?: boolean } = {},
  ) {
    scope(ctx);
    await this.authorize(ctx, 'governance:retention');
    const reserved =
      /^(audit|data-assets|workflow-snapshots|managed-resource-reconciliation|developer-services|developer-decisions|quality-gates|quality-observations|api-contracts|legal-holds|tenant-|billing-|invoices|subscriptions|wallet|payment|provider-|stripe-|outbox|durable-jobs|worker-|transactional-http|http-idempotency|idempotency(?:$|[-:])|realtime-consumer|retention-|console-domain-export-checkpoints|customer-runtime-cursors|customer-subscription-change-requests|customer-membership-effects|tenant-membership-revocations|console-ai-|subscription-requests)/;
    if (reserved.test(collection) || !Object.hasOwn(this.policies, collection))
      return fail('Retention collection not permitted', 'FORBIDDEN', 403);
    const rule = this.policies[collection],
      cutoff = Date.now() - integer(rule.days, 'days', 1, 36500) * 86400000,
      limit = integer(opts.limit ?? 100, 'limit', 1, 500);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      if ((await tx.get<Row>(ctx.tenantId, 'legal-holds', 'current'))?.active === true)
        return fail('Legal hold active', 'LEGAL_HOLD', 409);
      if (!tx.page) return fail('Cursor pagination required', 'CONFIG_REQUIRED', 503);
      const page = await tx.page<Row>(ctx.tenantId, collection, limit, opts.after);
      let eligible = 0,
        deleted = 0;
      for (const r of page.items) {
        const at = Date.parse(String(r.createdAt));
        if (
          !Number.isFinite(at) ||
          at >= cutoff ||
          (rule.terminalStatuses && !rule.terminalStatuses.includes(String(r.status)))
        )
          continue;
        eligible++;
        if (opts.confirm === true && (await tx.delete(ctx.tenantId, collection, r.id))) {
          deleted++;
          await tx.put(ctx.tenantId, 'retention-evidence', {
            id: hash(JSON.stringify([collection, r.id, r.createdAt])),
            collection,
            recordHash: hash(r.id),
            deletedAt: now(),
            actorId: ctx.actorId,
          });
        }
      }
      return { eligible, deleted, next: page.next };
    });
  }
  /** Reconcile old outbox rows without redispatching ambiguous/terminal deliveries. */
  async reconcileOutbox(ctx: ActorContext, after?: string, limit = 100) {
    scope(ctx);
    await this.authorize(ctx, 'governance:outbox');
    integer(limit, 'limit', 1, 500);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      if (!tx.page) return fail('Cursor pagination required', 'CONFIG_REQUIRED', 503);
      const p = await tx.page<Row>(ctx.tenantId, 'outbox', limit, after);
      let repaired = 0;
      const review: string[] = [];
      for (const row of p.items) {
        const id = `outbox:${row.id}`,
          job = await tx.get<Row>(ctx.tenantId, 'durable-jobs', id);
        if (!job) {
          if (row.status !== 'pending') review.push(row.id);
          continue;
        }
        if (
          job.outboxId !== row.id ||
          job.type !== 'event.dispatch' ||
          (row.jobId && row.jobId !== id)
        ) {
          review.push(row.id);
          continue;
        }
        const status =
          job.status === 'completed'
            ? 'delivered'
            : job.status === 'dead'
              ? 'dead'
              : ['queued', 'running'].includes(String(job.status))
                ? 'relayed'
                : undefined;
        if (
          !status ||
          (['delivered', 'dead'].includes(String(row.status)) && row.status !== status)
        ) {
          review.push(row.id);
          continue;
        }
        if (row.status !== status || row.jobId !== id) {
          await tx.put(ctx.tenantId, 'outbox', { ...row, status, jobId: id, updatedAt: now() });
          repaired++;
        }
      }
      return { repaired, review, next: p.next };
    });
  }
}
