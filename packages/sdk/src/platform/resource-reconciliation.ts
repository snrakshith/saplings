import type { ActorContext, Store, JsonRecord } from '../types.js';
import {
  atomic,
  fail,
  hash,
  integer,
  requireActiveTenant,
  scope,
  text,
} from '../runtime/primitives.js';
import { ProviderOperations } from './provider-operations.js';
export { ProviderOperations } from './provider-operations.js';
export type ResourceState =
  'requested' | 'provisioning' | 'ready' | 'failed' | 'deleting' | 'deleted';
export interface ManagedResource {
  id: string;
  tenantId: string;
  region: string;
  owner: string;
  desiredState: 'ready' | 'deleted';
  observedState: ResourceState;
  version: number;
  kind: string;
  operationId?: string;
}
const collection = 'managed-resource-reconciliation';
/** Desired-state metadata backed by SDK Store; provider effects use existing idempotent ProviderOperations. */
export class ControlPlane {
  constructor(
    private readonly store: Store,
    private readonly operations: ProviderOperations,
    private readonly authorize: (ctx: ActorContext, permission: string) => Promise<void>,
  ) {}
  async request(
    ctx: ActorContext,
    input: { id: string; region: string; desiredState: 'ready' | 'deleted'; kind: string },
    expectedVersion = 0,
  ) {
    scope(ctx);
    await this.authorize(ctx, 'platform:write');
    text(input.id, 'resource', 200);
    text(input.region, 'region', 100);
    integer(expectedVersion, 'version');
    text(input.kind, 'provider kind', 100);
    if (!['ready', 'deleted'].includes(input.desiredState)) return fail('Invalid desired state');
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      const old = await tx.get<ManagedResource>(ctx.tenantId, collection, input.id);
      if ((old?.version ?? 0) !== expectedVersion || (old && old.owner !== ctx.actorId))
        return fail('Resource revision conflict', 'CONFLICT', 409);
      if (old && (old.kind !== input.kind || old.region !== input.region))
        return fail('Provider kind cannot change', 'CONFLICT', 409);
      if (old && old.observedState !== old.desiredState && old.observedState !== 'failed')
        return fail('Resolve current operation first', 'CONFLICT', 409);
      const row: ManagedResource = {
        id: input.id,
        tenantId: ctx.tenantId,
        owner: ctx.actorId,
        region: input.region,
        desiredState: input.desiredState,
        observedState:
          old?.observedState === 'failed' ? 'requested' : (old?.observedState ?? 'requested'),
        kind: input.kind,
        version: integer(expectedVersion + 1, 'version', 1),
      };
      await tx.put(ctx.tenantId, collection, row);
      return row;
    });
  }
  async get(ctx: ActorContext, id: string) {
    scope(ctx);
    await this.authorize(ctx, 'platform:read');
    const r = await this.store.get<ManagedResource>(
      ctx.tenantId,
      collection,
      text(id, 'resource', 200),
    );
    return r?.owner === ctx.actorId ? r : undefined;
  }
  async reconcile(ctx: ActorContext, id: string) {
    scope(ctx);
    await this.authorize(ctx, 'platform:write');
    await requireActiveTenant(this.store, ctx.tenantId);
    const row = await this.get(ctx, id);
    if (!row) return fail('Resource not found', 'NOT_FOUND', 404);
    if (row.observedState === row.desiredState) return row;
    const input: JsonRecord = {
      resourceId: row.id,
      region: row.region,
      desiredState: row.desiredState,
      version: row.version,
    };
    const op = row.operationId
      ? await this.operations.reconcile(ctx, row.operationId)
      : await this.operations.submit(
          ctx,
          row.kind,
          hash(JSON.stringify([row.id, row.version])),
          input,
        );
    return atomic(this.store, ctx.tenantId, async (tx) => {
      const current = await tx.get<ManagedResource>(ctx.tenantId, collection, id);
      if (
        !current ||
        current.owner !== ctx.actorId ||
        current.version !== row.version ||
        (current.operationId && current.operationId !== op.id)
      )
        return fail('Resource changed', 'CONFLICT', 409);
      if (current.observedState === current.desiredState || current.observedState === 'failed')
        return current;
      const observedState: ResourceState =
        op.state === 'succeeded'
          ? current.desiredState
          : op.state === 'failed'
            ? 'failed'
            : current.desiredState === 'deleted'
              ? 'deleting'
              : 'provisioning';
      const next = { ...current, operationId: op.id, observedState };
      await tx.put(ctx.tenantId, collection, next);
      return next;
    });
  }
  async drift(ctx: ActorContext, limit = 100, after?: string) {
    scope(ctx);
    await this.authorize(ctx, 'platform:read');
    integer(limit, 'limit', 1, 500);
    if (!this.store.page) throw Error('Cursor pagination required');
    const batch = await this.store.page<ManagedResource>(ctx.tenantId, collection, limit, after);
    return {
      ...batch,
      items: batch.items.filter(
        (r) => r.owner === ctx.actorId && r.observedState !== r.desiredState,
      ),
    };
  }
}
