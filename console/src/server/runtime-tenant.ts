import { createHash, randomBytes } from 'node:crypto';
import { createSapling, createLogicalTenantLifecycle, createManagedTenantLifecycle } from '@saplings/sdk';
import type { ActorContext, Store, TenantLifecyclePolicy } from '@saplings/sdk';
import { type Environment } from '../environments.js';
import { InputError } from './input.js';

export type TenantRuntimeTarget = { projectId: string; tenantId: string; environment: Environment };
export type TenantRuntimeStatus = {
  name: string;
  region: string;
  status: string;
  revision: number;
};
export type LifecycleOptions = { operationKey: string; reason: string; region?: string };
export interface TenantRuntimeProvider {
  readonly mode: 'mock' | 'live';
  configured?(target: TenantRuntimeTarget): boolean;
  status(target: TenantRuntimeTarget, actor: string): Promise<TenantRuntimeStatus | null>;
  provision(target: TenantRuntimeTarget, actor: string, name: string, options?: LifecycleOptions): Promise<TenantRuntimeStatus>;
  transition(
    target: TenantRuntimeTarget,
    actor: string,
    revision: number,
    action: 'suspend' | 'activate',
    options?: LifecycleOptions,
  ): Promise<TenantRuntimeStatus>;
  history?(target: TenantRuntimeTarget, actor: string, after?: string): Promise<{ items: Record<string, unknown>[]; next?: string }>;
  regions?: readonly string[];
}

/** Explicit test/development fixture. No external calls, no real tenant or infrastructure. */
export const fixtureTenantSetup: NonNullable<TenantLifecyclePolicy['setup']> = async ctx => ({
  quotas: [{ metric: 'api', period: 'monthly', limit: 1000 }],
  entitlements: { workspace: true },
  ownerEmail: 'owner-' + ctx.tenantId.slice(-24) + '@example.invalid',
  ownerPermissions: ['projects:read', 'projects:write'],
  invitationSecret: randomBytes(32).toString('base64url'),
});

export function createMockTenantRuntime(store?: Store, policy: TenantLifecyclePolicy = {
  regions: ['default', 'us-east-1', 'ap-south-1'],
  readiness: async () => ({ identity: true, entitlement: true, runtime: true }),
  setup: fixtureTenantSetup,
}) {
  const sdk = createSapling({
    app: { id: 'console-tenant-fixture', environment: 'test' },
    ...(store && { providers: { store } }),
  });
  const lifecycle = createLogicalTenantLifecycle(sdk);
  const managed = createManagedTenantLifecycle(sdk, policy);
  function context(target: TenantRuntimeTarget, actorId: string): ActorContext {
    if (!['development', 'test'].includes(target.environment))
      throw Error('Mock runtime only supports development and test');
    return {
      tenantId:
        'fixture-' +
        createHash('sha256')
          .update(JSON.stringify([target.projectId, target.tenantId, target.environment]))
          .digest('hex'),
      actorId,
      permissions: [
        'tenant:lifecycle:read',
        'tenant:lifecycle:write',
        'capabilities:SAAS-019:provision',
        'tenant:setup:write',
      ],
    };
  }
  const provider: TenantRuntimeProvider = {
    mode: 'mock',
    status: (target, actor) => lifecycle.status(context(target, actor)),
    regions: [...policy.regions],
    async provision(target, actor, name, options) {
      const ctx = context(target, actor);
      if (!options) {
        const current = await lifecycle.status(ctx);
        if (current) {
          if (current.name !== name) throw new InputError('Runtime tenant settings conflict.', 409);
          return current;
        }
      }
      return managed.provision(ctx, { name, region: options?.region ?? policy.regions[0],
        operationKey: options?.operationKey ?? 'legacy-provision', reason: options?.reason ?? 'Legacy logical provisioning' });
    },
    transition: (target, actor, revision, action, options) =>
      managed.transition(context(target, actor), { revision, action,
        operationKey: options?.operationKey ?? 'legacy-' + revision, reason: options?.reason ?? 'Legacy logical transition' }),
    history: (target, actor, after) => managed.history(context(target, actor), after),
  };
  return { provider, close: () => sdk.lifecycle.close() };
}

export { createBoundTenantRuntime, checkedTarget, projectRuntimeStatus } from './runtime-tenant-bound.js';
export type { RuntimeRequest, TenantRuntimeTransport } from './runtime-tenant-bound.js';
