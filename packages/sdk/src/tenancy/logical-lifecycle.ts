import type { SaplingSDK } from '../index.js';
import type { ActorContext } from '../types.js';
import { atomic, fail, now, scope, text, type Row } from '../runtime/primitives.js';

const collection = 'tenant-profile';
function projection(row: Row) {
  return {
    name: String(row.name),
    region: String(row.region),
    status: String(row.status),
    revision: typeof row.revision === 'number' ? row.revision : 1,
  };
}

/** Logical tenant records only; application hosts still enforce ingress and external-provider fencing. */
export function createLogicalTenantLifecycle(sdk: SaplingSDK) {
  async function status(ctx: ActorContext) {
    scope(ctx);
    await sdk.access.require(ctx, 'tenant:lifecycle:read');
    const row = await sdk.store.get<Row>(ctx.tenantId, collection, 'profile');
    return row ? projection(row) : null;
  }
  async function provision(ctx: ActorContext, name: string, region = 'default') {
    scope(ctx);
    await sdk.access.require(ctx, 'tenant:lifecycle:write');
    const input = { name: text(name, 'name', 100), region: text(region, 'region', 100) };
    // Use the existing transactional SAAS-019 logical provisioning implementation.
    const existing = await status(ctx);
    if (existing) {
      if (existing.name !== input.name || existing.region !== input.region)
        return fail('Tenant already exists with different settings', 'CONFLICT', 409);
      return existing;
    }
    try {
      await sdk.invokeCapability(ctx, 'SAAS-019', 'provision', input);
    } catch (error) {
      const current = await status(ctx);
      if (!current || current.name !== input.name || current.region !== input.region) throw error;
      return current;
    }
    return (await status(ctx)) ?? fail('Provisioning evidence unavailable', 'CONFLICT', 409);
  }
  async function transition(ctx: ActorContext, revision: number, action: 'suspend' | 'activate') {
    scope(ctx);
    await sdk.access.require(ctx, 'tenant:lifecycle:write');
    if (
      !Number.isSafeInteger(revision) ||
      revision < 1 ||
      !['suspend', 'activate'].includes(action)
    )
      return fail('Invalid lifecycle transition');
    return atomic(sdk.store, ctx.tenantId, async (tx) => {
      const row = await tx.get<Row>(ctx.tenantId, collection, 'profile');
      if (!row) return fail('Tenant not provisioned', 'NOT_FOUND', 404);
      if (
        row.managedLifecycle === true ||
        (await tx.get(ctx.tenantId, 'tenant-lifecycle-history', '0000000000000001'))
      )
        return fail('Managed lifecycle policy required', 'CONFLICT', 409);
      const current = projection(row);
      if (current.revision !== revision) return fail('Tenant revision changed', 'CONFLICT', 409);
      if (
        (action === 'suspend' && current.status !== 'active') ||
        (action === 'activate' && current.status !== 'suspended')
      )
        return fail('Invalid tenant status transition', 'CONFLICT', 409);
      const updated = {
        ...row,
        status: action === 'suspend' ? 'suspended' : 'active',
        revision: revision + 1,
        updatedAt: now(),
      };
      await tx.put(ctx.tenantId, collection, updated);
      await sdk.audit.record(
        ctx,
        'tenant.lifecycle.changed',
        collection,
        'profile',
        {
          from: current.status,
          to: updated.status,
          revision: updated.revision,
        },
        tx,
      );
      return projection(updated);
    });
  }
  return { status, provision, transition };
}

export { createManagedTenantLifecycle, type TenantLifecyclePolicy } from './managed-lifecycle.js';

export type { TenantSetupDefaults } from './tenant-setup.js';
