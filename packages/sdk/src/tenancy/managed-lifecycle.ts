import { createHash } from 'node:crypto';
import type { SaplingSDK } from '../index.js';
import type { ActorContext, Store } from '../types.js';
import { atomic, fail, insert, now, scope, text, type Row } from '../runtime/primitives.js';

import {
  initializeTenantSetup,
  requireTenantSetup,
  type TenantSetupDefaults,
} from './tenant-setup.js';
import { timeout } from '../runtime/reliability.js';

const profiles = 'tenant-profile';
const requests = 'tenant-provision-requests';
const history = 'tenant-lifecycle-history';
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const key = (value: unknown) => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value))
    return fail('Invalid lifecycle key');
  return value;
};
const project = (row: Row) => ({
  name: String(row.name),
  region: String(row.region),
  status: String(row.status),
  revision: Number(row.revision ?? 1),
});

/** Shared transactional SAAS-019 profile creation. No physical resources are created. */
export async function createTenantProfile(
  tx: Store,
  ctx: ActorContext,
  name: string,
  region: string,
) {
  if (await tx.get(ctx.tenantId, profiles, 'profile'))
    return fail('Tenant exists', 'CONFLICT', 409);
  return insert(
    tx,
    ctx,
    profiles,
    {
      name: text(name, 'name', 100),
      region: text(region, 'region', 100),
      status: 'active',
      revision: 1,
    },
    'profile',
  );
}

export interface TenantLifecyclePolicy {
  regions: readonly string[];
  /** Trusted host checks, not caller assertions; run before committing activation. */
  readiness: (
    ctx: ActorContext,
    region: string,
    signal: AbortSignal,
  ) => Promise<{ identity: boolean; entitlement: boolean; runtime: boolean }>;
  readinessTimeoutMs?: number;
  /** Read-only host policy; resolve configured defaults before the transaction. No provider mutations. */
  setup?: (ctx: ActorContext, region: string, signal: AbortSignal) => Promise<TenantSetupDefaults>;
}

/** Managed logical lifecycle. Host checks must be read-only and honor their own deadlines. */
export function createManagedTenantLifecycle(
  sdk: Pick<SaplingSDK, 'store' | 'access' | 'audit'>,
  policy: TenantLifecyclePolicy,
) {
  if (
    !Array.isArray(policy.regions) ||
    !policy.regions.length ||
    policy.regions.length > 100 ||
    typeof policy.readiness !== 'function'
  )
    return fail('Invalid lifecycle policy');
  const deadline = policy.readinessTimeoutMs ?? 5000;
  if (
    !Number.isSafeInteger(deadline) ||
    deadline < 1 ||
    deadline > 30000 ||
    (policy.setup !== undefined && typeof policy.setup !== 'function')
  )
    return fail('Invalid lifecycle deadline or setup policy');
  const regions = new Set(policy.regions.map(key));
  if (regions.size !== policy.regions.length) return fail('Duplicate supported region');
  const require = async (ctx: ActorContext, permission: string) => {
    scope(ctx);
    if (ctx.impersonatorId) return fail('Support sessions cannot manage tenants', 'FORBIDDEN', 403);
    await sdk.access.require(ctx, permission);
  };
  const ready = async (ctx: ActorContext, region: string) => {
    if (!regions.has(region)) return fail('Region is not supported');
    const checks = await timeout((signal) => policy.readiness(ctx, region, signal), deadline);
    if (checks?.identity !== true || checks.entitlement !== true || checks.runtime !== true)
      return fail('Tenant readiness checks failed', 'NOT_READY', 409);
    return Date.now() + deadline;
  };
  async function record(
    tx: Store,
    ctx: ActorContext,
    revision: number,
    action: string,
    reason: string,
    operationKey: string,
    from: string | null,
    to: string,
  ) {
    const evidence = {
      id: String(revision).padStart(16, '0'),
      revision,
      action,
      reason,
      operationKey,
      actor: ctx.actorId,
      from,
      to,
      at: now(),
    };
    if (await tx.get(ctx.tenantId, history, evidence.id))
      return fail('Lifecycle evidence already exists', 'CONFLICT', 409);
    await tx.put(ctx.tenantId, history, evidence);
    await sdk.audit.record(ctx, 'tenant.lifecycle.' + action, profiles, 'profile', evidence, tx);
  }
  return {
    async provision(
      ctx: ActorContext,
      input: { name: string; region: string; operationKey: string; reason: string },
    ) {
      await require(ctx, 'tenant:lifecycle:write');
      await sdk.access.require(ctx, 'capabilities:SAAS-019:provision');
      const name = text(input.name, 'name', 100),
        region = key(input.region),
        operationKey = key(input.operationKey),
        reason = text(input.reason, 'reason', 500);
      if (!regions.has(region)) return fail('Region is not supported');
      const inputDigest = digest([name, region, reason]);
      const replay = (old: Row) => {
        if (old.inputDigest !== inputDigest || old.actor !== ctx.actorId)
          return fail('Provisioning key conflict', 'CONFLICT', 409);
        return project(old.result as Row);
      };
      const previous = await sdk.store.get<Row>(ctx.tenantId, requests, operationKey);
      if (previous) return replay(previous);
      const defaults = policy.setup
        ? await (async () => {
            await require(ctx, 'tenant:setup:write');
            return timeout((signal) => policy.setup!(ctx, region, signal), deadline);
          })()
        : undefined;
      if (policy.setup && !defaults)
        return fail('Tenant setup policy unavailable', 'NOT_READY', 409);
      const validUntil = await ready(ctx, region);
      return atomic(sdk.store, ctx.tenantId, async (tx) => {
        const existing = await tx.get<Row>(ctx.tenantId, requests, operationKey);
        if (existing) return replay(existing);
        if (Date.now() >= validUntil) return fail('Tenant readiness expired', 'NOT_READY', 409);
        const result = await createTenantProfile(tx, ctx, name, region);
        if (defaults) {
          await initializeTenantSetup(tx, ctx, defaults);
          await requireTenantSetup(tx, ctx.tenantId);
        }
        await tx.put(ctx.tenantId, profiles, {
          ...result,
          managedLifecycle: true,
          setupRequired: !!defaults,
        });
        await tx.put(ctx.tenantId, requests, {
          id: operationKey,
          inputDigest,
          actor: ctx.actorId,
          result: project(result),
          at: now(),
        });
        await record(tx, ctx, 1, 'provision', reason, operationKey, null, 'active');
        return project(result);
      });
    },
    async transition(
      ctx: ActorContext,
      input: {
        revision: number;
        action: 'suspend' | 'activate';
        reason: string;
        operationKey: string;
      },
    ) {
      await require(ctx, 'tenant:lifecycle:write');
      const { revision, action } = input,
        reason = text(input.reason, 'reason', 500),
        operationKey = key(input.operationKey);
      if (
        !Number.isSafeInteger(revision) ||
        revision < 1 ||
        revision >= Number.MAX_SAFE_INTEGER ||
        !['suspend', 'activate'].includes(action)
      )
        return fail('Invalid transition');
      const before = await sdk.store.get<Row>(ctx.tenantId, profiles, 'profile');
      if (!before) return fail('Tenant not provisioned', 'NOT_FOUND', 404);
      if (
        Number(before.revision ?? 1) !== revision ||
        before.status !== (action === 'suspend' ? 'active' : 'suspended')
      )
        return fail('Tenant revision or status changed', 'CONFLICT', 409);
      const validUntil =
        action === 'activate' ? await ready(ctx, String(before.region)) : undefined;
      return atomic(sdk.store, ctx.tenantId, async (tx) => {
        const current = await tx.get<Row>(ctx.tenantId, profiles, 'profile');
        if (
          !current ||
          Number(current.revision ?? 1) !== revision ||
          current.status !== before.status ||
          current.region !== before.region
        )
          return fail('Tenant revision or status changed', 'CONFLICT', 409);
        if (action === 'activate') {
          if (validUntil === undefined || Date.now() >= validUntil)
            return fail('Tenant readiness expired', 'NOT_READY', 409);
          if (current.setupRequired === true || policy.setup)
            await requireTenantSetup(tx, ctx.tenantId);
        }
        const status = action === 'suspend' ? 'suspended' : 'active';
        const next = {
          ...current,
          status,
          managedLifecycle: true,
          revision: revision + 1,
          updatedAt: now(),
        };
        await tx.put(ctx.tenantId, profiles, next);
        await record(
          tx,
          ctx,
          revision + 1,
          action,
          reason,
          operationKey,
          String(current.status),
          status,
        );
        return project(next);
      });
    },
    async history(ctx: ActorContext, after?: string) {
      await require(ctx, 'tenant:lifecycle:read');
      if (after !== undefined && !/^\d{16}$/.test(after)) return fail('Invalid history cursor');
      if (!sdk.store.page)
        return fail('Lifecycle cursor pagination unavailable', 'CONFIG_REQUIRED', 503);
      return sdk.store.page<Row>(ctx.tenantId, history, 50, after);
    },
  };
}
