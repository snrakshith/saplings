import { isEnvironment } from '../environments.js';
import { InputError } from './input.js';
import type {
  TenantRuntimeTarget,
  TenantRuntimeStatus,
  TenantRuntimeProvider,
} from './runtime-tenant.js';

export type RuntimeRequest =
  | { action: 'status' }
  | { action: 'provision'; name: string }
  | { action: 'suspend' | 'activate'; revision: number };

export type TenantRuntimeTransport = (
  target: TenantRuntimeTarget,
  actor: string,
  request: RuntimeRequest,
  signal: AbortSignal,
) => Promise<unknown>;

const key = (target: TenantRuntimeTarget) =>
  JSON.stringify([target.projectId, target.tenantId, target.environment]);

export function checkedTarget(target: TenantRuntimeTarget) {
  const identifier = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/;
  if (
    !target ||
    typeof target.projectId !== 'string' ||
    !identifier.test(target.projectId) ||
    typeof target.tenantId !== 'string' ||
    !identifier.test(target.tenantId) ||
    !isEnvironment(target.environment)
  )
    throw new InputError('Invalid runtime target.');
  return {
    projectId: target.projectId,
    tenantId: target.tenantId,
    environment: target.environment,
  };
}

export function projectRuntimeStatus(value: unknown): TenantRuntimeStatus {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new InputError('Invalid runtime response.', 502);
  const row = value as Partial<TenantRuntimeStatus>;
  if (
    typeof row.name !== 'string' ||
    !row.name.trim() ||
    row.name.length > 100 ||
    typeof row.region !== 'string' ||
    !row.region.trim() ||
    row.region.length > 100 ||
    typeof row.status !== 'string' ||
    !['active', 'suspended', 'offboarding', 'deleted', 'offboarded'].includes(row.status) ||
    typeof row.revision !== 'number' ||
    !Number.isSafeInteger(row.revision) ||
    row.revision < 1
  )
    throw new InputError('Invalid runtime response.', 502);
  return { name: row.name, region: row.region, status: row.status, revision: row.revision };
}

/** Host-owned target registry and transport. No user-supplied endpoints.
 * A timeout is an unknown outcome: read status before attempting another mutation.
 */
export function createBoundTenantRuntime(
  bindings: readonly TenantRuntimeTarget[],
  transport: TenantRuntimeTransport,
  timeoutMs = 5000,
): TenantRuntimeProvider {
  if (
    !Array.isArray(bindings) ||
    bindings.length > 1000 ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 30000
  )
    throw new InputError('Invalid runtime provider configuration.');
  const allowed = new Set(bindings.map((target) => key(checkedTarget(target))));
  if (allowed.size !== bindings.length) throw new InputError('Duplicate runtime target.');

  async function request(target: TenantRuntimeTarget, actor: string, operation: RuntimeRequest) {
    const scope = checkedTarget(target);
    if (!allowed.has(key(scope))) throw new InputError('Runtime target not configured.', 404);
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const response = await Promise.race([
        transport(scope, actor, operation, controller.signal),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new InputError('Runtime outcome unknown; refresh status before retry.', 504));
          }, timeoutMs);
        }),
      ]);
      if (!response || typeof response !== 'object' || Array.isArray(response))
        throw new InputError('Invalid runtime response.', 502);
      const envelope = response as { target?: TenantRuntimeTarget; record?: unknown };
      if (!envelope.target || key(envelope.target) !== key(scope))
        throw new InputError('Runtime response scope mismatch.', 502);
      if (operation.action === 'status' && envelope.record === null) return null;
      return projectRuntimeStatus(envelope.record);
    } finally {
      clearTimeout(timer);
    }
  }

  const active = new Set<string>();
  async function mutate<T>(target: TenantRuntimeTarget, work: () => Promise<T>): Promise<T> {
    const id = key(checkedTarget(target));
    if (active.has(id)) throw new InputError('Runtime mutation already in progress.', 409);
    active.add(id);
    try {
      return await work();
    } finally {
      active.delete(id);
    }
  }
  return {
    mode: 'live',
    configured: (target) => allowed.has(key(checkedTarget(target))),
    status: (target, actor) => request(target, actor, { action: 'status' }),
    async provision(target, actor, name, options) {
      if (options)
        throw new InputError('Managed provisioning is not configured for this provider.', 503);
      return mutate(target, async () => {
        // Reconcile previously completed provisioning before sending a new mutation.
        const current = await request(target, actor, { action: 'status' });
        if (current) {
          if (current.name !== name) throw new InputError('Runtime tenant settings conflict.', 409);
          return current;
        }
        const result = await request(target, actor, { action: 'provision', name });
        if (!result || result.name !== name)
          throw new InputError('Runtime provisioning response mismatch.', 502);
        return result;
      });
    },
    async transition(target, actor, revision, action, options) {
      if (options)
        throw new InputError('Managed lifecycle is not configured for this provider.', 503);
      return mutate(target, async () => {
        const current = await request(target, actor, { action: 'status' });
        if (
          !current ||
          current.revision !== revision ||
          current.status !== (action === 'suspend' ? 'active' : 'suspended')
        )
          throw new InputError('Runtime state changed; refresh before retry.', 409);
        const result = await request(target, actor, { action, revision });
        if (
          !result ||
          result.revision !== revision + 1 ||
          result.status !== (action === 'suspend' ? 'suspended' : 'active')
        )
          throw new InputError('Runtime transition response mismatch.', 502);
        return result;
      });
    },
  };
}
