import { deploymentKey, type DeploymentTarget } from './lifecycle.js';
import type { KubernetesRunner, KubernetesBinding } from './providers.js';

export interface InfisicalStatusBinding extends KubernetesBinding {
  syncName: string;
}

/** Host-bound, read-only CR status; never requests Kubernetes Secret objects or exposes messages. */
export function createInfisicalStatusReader(
  runner: KubernetesRunner,
  bindings: readonly InfisicalStatusBinding[],
) {
  if (!Array.isArray(bindings) || bindings.length > 100) throw Error('Invalid sync bindings');
  const registry = new Map<string, InfisicalStatusBinding>();
  const physical = new Set<string>();
  for (const binding of bindings) {
    const key = deploymentKey(binding.target);
    const resource = JSON.stringify([binding.context, binding.target.namespace, binding.syncName]);
    if (
      !/^[a-zA-Z0-9][a-zA-Z0-9_.:@/-]{0,255}$/.test(binding.context) ||
      !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(binding.syncName) ||
      registry.has(key) ||
      physical.has(resource)
    )
      throw Error('Invalid sync binding');
    registry.set(key, structuredClone(binding));
    physical.add(resource);
  }
  return async (target: DeploymentTarget) => {
    const binding = registry.get(deploymentKey(target));
    if (!binding) return { configured: false as const };
    const checkedAt = new Date().toISOString();
    try {
      const { stdout } = await runner([
        '--context',
        binding.context,
        '--namespace',
        target.namespace,
        'get',
        'infisicalstaticsecrets.secrets.infisical.com',
        binding.syncName,
        '-o',
        'json',
      ]);
      const value = JSON.parse(stdout);
      if (
        value.kind !== 'InfisicalStaticSecret' ||
        value.metadata?.namespace !== target.namespace ||
        value.metadata?.name !== binding.syncName
      )
        throw Error('Resource mismatch');
      const conditions = value.status?.conditions ?? [];
      if (!Array.isArray(conditions) || conditions.length > 50) throw Error('Invalid conditions');
      const safeTime = (input: unknown) =>
        typeof input === 'string' &&
        /^\d{4}-\d{2}-\d{2}T/.test(input) &&
        Number.isFinite(Date.parse(input))
          ? new Date(input).toISOString()
          : null;
      const items = conditions.map((condition) => {
        if (
          typeof condition.type !== 'string' ||
          !/^[A-Za-z0-9_.-]{1,80}$/.test(condition.type) ||
          !['True', 'False', 'Unknown'].includes(condition.status)
        )
          throw Error('Invalid condition');
        return {
          type: condition.type as string,
          status: condition.status as string,
          lastTransitionAt: safeTime(condition.lastTransitionTime),
        };
      });
      const generation =
        Number.isSafeInteger(value.metadata?.generation) && value.metadata.generation > 0
          ? (value.metadata.generation as number)
          : null;
      const observedGeneration =
        Number.isSafeInteger(value.status?.observedGeneration) &&
        value.status.observedGeneration > 0
          ? (value.status.observedGeneration as number)
          : null;
      const observation =
        generation === null || observedGeneration === null
          ? 'unknown'
          : generation === observedGeneration
            ? 'current'
            : 'stale';
      return {
        configured: true as const,
        checkedAt,
        available: true as const,
        observation,
        syncName: binding.syncName,
        generation,
        observedGeneration,
        conditions: items,
        rotationVerified: false as const,
      };
    } catch {
      return {
        configured: true as const,
        available: false as const,
        checkedAt,
        rotationVerified: false as const,
      };
    }
  };
}
