import type { ActorContext, Store } from '../types.js';
import { atomic, hash, integer, scope, text } from '../runtime/primitives.js';
import { AuditService } from './audit.js';
export { AuditService } from './audit.js';
export interface AuditInput {
  action: string;
  target: string;
  outcome: 'success' | 'denied' | 'failure';
  occurredAt: string;
}
export interface AuditRecord extends AuditInput {
  id: string;
  tenantId: string;
  actorId: string;
  sequence: number;
  previousHash: string;
  hash: string;
}
const collection = 'audit-evidence';
const fingerprint = (r: Omit<AuditRecord, 'hash'>) =>
  hash(
    JSON.stringify([
      r.id,
      r.tenantId,
      r.actorId,
      r.sequence,
      r.previousHash,
      r.action,
      r.target,
      r.outcome,
      r.occurredAt,
    ]),
  );
/** Tenant-scoped hash chain using SDK transactions and audit service. External anchoring and DB append-only enforcement are deployment requirements. */
export class AppendOnlyAuditLog {
  constructor(
    private readonly store: Store,
    private readonly authorize: (ctx: ActorContext, permission: string) => Promise<void>,
  ) {}
  async append(ctx: ActorContext, input: AuditInput) {
    scope(ctx);
    await this.authorize(ctx, 'audit:write');
    text(input.action, 'action', 200);
    text(input.target, 'target', 200);
    if (
      !['success', 'denied', 'failure'].includes(input.outcome) ||
      !Number.isFinite(Date.parse(input.occurredAt))
    )
      throw Error('Invalid evidence');
    return atomic(this.store, ctx.tenantId, async (tx) => {
      const head = await tx.get<{ sequence: number; hash: string }>(
        ctx.tenantId,
        'audit-evidence-head',
        'head',
      );
      const sequence = integer((head?.sequence ?? 0) + 1, 'sequence', 1);
      const row = {
        id: String(sequence).padStart(16, '0'),
        tenantId: ctx.tenantId,
        actorId: ctx.actorId,
        sequence,
        previousHash: head?.hash ?? 'GENESIS',
        action: input.action,
        target: input.target,
        outcome: input.outcome,
        occurredAt: input.occurredAt,
      };
      if (await tx.get(ctx.tenantId, collection, row.id)) throw Error('Evidence sequence conflict');
      const record = { ...row, hash: fingerprint(row) };
      await tx.put(ctx.tenantId, collection, record);
      await tx.put(ctx.tenantId, 'audit-evidence-head', {
        id: 'head',
        sequence,
        hash: record.hash,
      });
      await new AuditService(tx, true).record(ctx, 'evidence.appended', collection, row.id, {
        sequence,
      });
      return record;
    });
  }
  async list(ctx: ActorContext, limit = 100, after?: string) {
    scope(ctx);
    await this.authorize(ctx, 'audit:read');
    integer(limit, 'limit', 1, 500);
    if (!this.store.page) throw Error('Cursor pagination required');
    return this.store.page<AuditRecord>(ctx.tenantId, collection, limit, after);
  }
  async verifyChain(ctx: ActorContext) {
    scope(ctx);
    await this.authorize(ctx, 'audit:read');
    return atomic(this.store, ctx.tenantId, async (tx) => {
      if (!tx.page) throw Error('Cursor pagination required');
      let prior = 'GENESIS',
        sequence = 0,
        after: string | undefined;
      do {
        const batch = await tx.page<AuditRecord>(ctx.tenantId, collection, 500, after);
        for (const record of batch.items) {
          const { hash: actual, ...row } = record;
          if (
            row.tenantId !== ctx.tenantId ||
            row.sequence !== ++sequence ||
            row.previousHash !== prior ||
            fingerprint(row) !== actual
          )
            return false;
          prior = actual;
        }
        after = batch.next;
      } while (after);
      const head = await tx.get<{ sequence: number; hash: string }>(
        ctx.tenantId,
        'audit-evidence-head',
        'head',
      );
      return (head?.sequence ?? 0) === sequence && (head?.hash ?? 'GENESIS') === prior;
    });
  }
}
