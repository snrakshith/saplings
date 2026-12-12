import type { ActorContext, Store } from '../types.js';
import { atomic, fail, integer, requireActiveTenant, scope, text } from '../runtime/primitives.js';
import { AuditService } from '../audit/audit.js';
export { GovernanceService } from './governance.js';
export interface DataAsset {
  id: string;
  owner: string;
  classification: 'public' | 'internal' | 'confidential' | 'restricted';
  retentionDays: number;
  legalHold: boolean;
  createdAt: number;
  deletedAt?: number;
}
const collection = 'data-assets';
/** Asset metadata lifecycle. Tenant legal holds and asset hold checks share the SDK transaction. Physical erasure uses GovernanceService approval/sweep. */
export class DataLifecycle {
  constructor(
    private readonly store: Store,
    private readonly authorize: (ctx: ActorContext, permission: string) => Promise<void>,
  ) {}
  async register(ctx: ActorContext, asset: Omit<DataAsset, 'deletedAt'>) {
    scope(ctx);
    await this.authorize(ctx, 'governance:write');
    text(asset.id, 'asset id', 200);
    text(asset.owner, 'owner', 200);
    integer(asset.retentionDays, 'retention days', 0, 36500);
    integer(asset.createdAt, 'created at', 0, Date.now());
    if (
      !['public', 'internal', 'confidential', 'restricted'].includes(asset.classification) ||
      typeof asset.legalHold !== 'boolean'
    )
      return fail('Invalid asset');
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      if (await tx.get(ctx.tenantId, collection, asset.id))
        return fail('Asset already registered', 'CONFLICT', 409);
      const row: DataAsset = {
        id: asset.id,
        owner: asset.owner,
        classification: asset.classification,
        retentionDays: asset.retentionDays,
        legalHold: asset.legalHold,
        createdAt: asset.createdAt,
      };
      await tx.put(ctx.tenantId, collection, row);
      return row;
    });
  }
  private async eligible(tx: Store, ctx: ActorContext, id: string, at: number) {
    const hold = await tx.get<{ active: boolean }>(ctx.tenantId, 'legal-holds', 'current');
    const a = await tx.get<DataAsset>(ctx.tenantId, collection, id);
    return !hold?.active &&
      a &&
      !a.legalHold &&
      a.deletedAt === undefined &&
      at - a.createdAt >= a.retentionDays * 86400000
      ? a
      : undefined;
  }
  async eligibleForDeletion(ctx: ActorContext, id: string) {
    scope(ctx);
    await this.authorize(ctx, 'governance:retention');
    return atomic(
      this.store,
      ctx.tenantId,
      async (tx) => !!(await this.eligible(tx, ctx, text(id, 'asset id', 200), Date.now())),
    );
  }
  async softDelete(ctx: ActorContext, id: string) {
    scope(ctx);
    await this.authorize(ctx, 'governance:retention');
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      const at = Date.now(),
        asset = await this.eligible(tx, ctx, text(id, 'asset id', 200), at);
      if (!asset)
        return fail('Asset unavailable, held or retention period incomplete', 'CONFLICT', 409);
      const next = { ...asset, deletedAt: at };
      await tx.put(ctx.tenantId, collection, next);
      await new AuditService(tx, true).record(ctx, 'asset.soft-deleted', collection, id);
      return next;
    });
  }
  async list(ctx: ActorContext, limit = 100, after?: string) {
    scope(ctx);
    await this.authorize(ctx, 'governance:read');
    integer(limit, 'limit', 1, 500);
    if (!this.store.page) throw Error('Cursor pagination required');
    return this.store.page<DataAsset>(ctx.tenantId, collection, limit, after);
  }
}
