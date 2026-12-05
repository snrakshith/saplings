import { createHash } from 'node:crypto';
import { createSapling, createLogicalTenantLifecycle } from '@saplings/sdk';
import type { ActorContext } from '@saplings/sdk';
import type { Environment } from '../environments.js';

export type TenantRuntimeTarget = { projectId: string; tenantId: string; environment: Environment };
export type TenantRuntimeStatus = {
  name: string;
  region: string;
  status: string;
  revision: number;
};
export interface TenantRuntimeProvider {
  readonly mode: 'mock' | 'live';
  status(target: TenantRuntimeTarget, actor: string): Promise<TenantRuntimeStatus | null>;
  provision(target: TenantRuntimeTarget, actor: string, name: string): Promise<TenantRuntimeStatus>;
  transition(
    target: TenantRuntimeTarget,
    actor: string,
    revision: number,
    action: 'suspend' | 'activate',
  ): Promise<TenantRuntimeStatus>;
}

/** Explicit test/development fixture. No external calls, no real tenant or infrastructure. */
export function createMockTenantRuntime() {
  const sdk = createSapling({ app: { id: 'console-tenant-fixture', environment: 'test' } });
  const lifecycle = createLogicalTenantLifecycle(sdk);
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
      ],
    };
  }
  const provider: TenantRuntimeProvider = {
    mode: 'mock',
    status: (target, actor) => lifecycle.status(context(target, actor)),
    provision: (target, actor, name) => lifecycle.provision(context(target, actor), name),
    transition: (target, actor, revision, action) =>
      lifecycle.transition(context(target, actor), revision, action),
  };
  return { provider, close: () => sdk.lifecycle.close() };
}
