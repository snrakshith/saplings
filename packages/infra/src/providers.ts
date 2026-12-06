import type { KubernetesRunner, KubernetesBinding } from '@saplings/types/infra';
export type { CommandResult, KubernetesRunner, KubernetesBinding } from '@saplings/types/infra';

import { deploymentKey, type DeploymentProvider, type DeploymentTarget } from './lifecycle.js';
import { createWorkloadPlan, validateWorkload, type WorkloadInput } from './workload.js';

const canonical = (input: WorkloadInput) => JSON.stringify(validateWorkload(input));

/** Deterministic provider for contract tests and isolated demos, not a live cluster. */
export function createMockDeploymentProvider() {
  const observed = new Map<string, string>();
  const operations = new Map<string, string>();
  let applyCount = 0;
  let failAfterApply = false;
  const provider: DeploymentProvider = {
    async validate(_target, workload) {
      validateWorkload(workload);
    },
    async apply(target, workload, operationId) {
      const key = deploymentKey(target);
      const value = canonical(workload);
      const operation = JSON.stringify([key, value]);
      if (operations.has(operationId)) {
        if (operations.get(operationId) !== operation) throw Error('Operation identity conflict');
        return;
      }
      operations.set(operationId, operation);
      applyCount++;
      observed.set(key, value);
      if (failAfterApply) throw Error('Simulated ambiguous provider result');
    },
    async matches(target, workload) {
      return observed.get(deploymentKey(target)) === canonical(workload);
    },
  };
  return {
    provider,
    get applyCount() {
      return applyCount;
    },
    failAfterApply(value: boolean) {
      failAfterApply = value;
    },
    drift(target: DeploymentTarget) {
      observed.delete(deploymentKey(target));
    },
  };
}

/**
 * Kubernetes adapter for the generic workload renderer. The host owns kubectl credentials,
 * authorization, timeouts, and the binding registry. Never accept bindings from a browser.
 */
export function createKubernetesDeploymentProvider(
  runner: KubernetesRunner,
  bindings: readonly KubernetesBinding[],
): DeploymentProvider {
  const targets = new Map<string, string>();
  const versions = new Map<string, string>();
  const physicalTargets = new Set<string>();
  for (const { target, context, version = '1' } of bindings) {
    const key = deploymentKey(target);
    const physical = JSON.stringify([context, target.namespace, target.name]);
    if (
      typeof context !== 'string' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9_.:@/-]{0,255}$/.test(context) ||
      typeof version !== 'string' ||
      !/^[A-Za-z0-9_.-]{1,64}$/.test(version) ||
      targets.has(key) ||
      physicalTargets.has(physical)
    )
      throw Error('Invalid or duplicate Kubernetes binding');
    targets.set(key, context);
    versions.set(key, version);
    physicalTargets.add(physical);
  }
  function args(target: DeploymentTarget) {
    const context = targets.get(deploymentKey(target));
    if (!context) throw Error('Unbound Kubernetes target');
    return ['--context', context, '--namespace', target.namespace];
  }
  function manifest(target: DeploymentTarget, input: WorkloadInput) {
    const value = validateWorkload(input);
    if (
      value.name !== target.name ||
      value.namespace !== target.namespace ||
      value.environment !== target.environment
    )
      throw Error('Workload target mismatch');
    return createWorkloadPlan(value).files[0].content;
  }

  async function bindingIdentity(target: DeploymentTarget) {
    const scope = args(target);
    const { stdout } = await runner([
      ...scope,
      'get',
      'namespace',
      target.namespace,
      '-o',
      'jsonpath={.metadata.uid}',
    ]);
    const uid = stdout.trim();
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(uid))
      throw Error('Kubernetes namespace identity unavailable');
    return JSON.stringify([
      targets.get(deploymentKey(target)),
      versions.get(deploymentKey(target)),
      uid,
    ]);
  }

  return {
    bindingIdentity,
    async absent(target) {
      for (const kind of ['deployment', 'service', 'poddisruptionbudget', 'networkpolicy']) {
        const { stdout } = await runner([
          ...args(target),
          'get',
          kind,
          target.name,
          '--ignore-not-found',
          '-o',
          'name',
        ]);
        if (stdout.trim()) return false;
      }
      return true;
    },
    async validate(target, workload) {
      await runner(
        [
          ...args(target),
          'apply',
          '--server-side',
          '--dry-run=server',
          '--field-manager=saplings-infra',
          '-f',
          '-',
        ],
        manifest(target, workload),
      );
    },
    async apply(target, workload, _operationId, expectedBinding) {
      if (expectedBinding !== undefined && (await bindingIdentity(target)) !== expectedBinding)
        throw Error('Kubernetes binding changed');
      await runner(
        [...args(target), 'apply', '--server-side', '--field-manager=saplings-infra', '-f', '-'],
        manifest(target, workload),
      );
      await runner([
        ...args(target),
        'rollout',
        'status',
        'deployment/' + target.name,
        '--timeout=300s',
      ]);
    },
    async matches(target, workload) {
      const desired = JSON.parse(manifest(target, workload)).items;
      for (const resource of desired) {
        const result = await runner([
          ...args(target),
          'get',
          '--ignore-not-found',
          resource.kind.toLowerCase(),
          target.name,
          '-o',
          'json',
        ]);
        if (!result.stdout.trim()) return false;
        const observed = JSON.parse(result.stdout);
        if (
          observed.kind !== resource.kind ||
          observed.metadata?.namespace !== target.namespace ||
          observed.metadata?.name !== target.name ||
          !contains(observed.metadata?.labels, resource.metadata.labels) ||
          (resource.metadata.annotations &&
            !contains(observed.metadata?.annotations, resource.metadata.annotations)) ||
          !contains(observed.spec, resource.spec)
        )
          return false;
        if (
          resource.kind === 'Deployment' &&
          (!Number.isSafeInteger(observed.metadata?.generation) ||
            observed.metadata.generation < 1 ||
            observed.status?.observedGeneration !== observed.metadata?.generation ||
            (observed.status?.conditions ?? []).some(
              (c: { type?: string; status?: string; reason?: string }) =>
                (c.type === 'ReplicaFailure' && c.status === 'True') ||
                (c.type === 'Progressing' &&
                  c.status === 'False' &&
                  c.reason === 'ProgressDeadlineExceeded'),
            ) ||
            observed.status?.readyReplicas !== resource.spec.replicas ||
            observed.status?.updatedReplicas !== resource.spec.replicas)
        )
          return false;
      }
      return true;
    },
  };
}

/** Check every declared field, allowing Kubernetes to add object defaults. */
function contains(observed: unknown, desired: unknown): boolean {
  if (Array.isArray(desired))
    return (
      Array.isArray(observed) &&
      desired.length === observed.length &&
      desired.every((entry, index) => contains(observed[index], entry))
    );
  if (desired !== null && typeof desired === 'object') {
    if (observed === null || typeof observed !== 'object' || Array.isArray(observed)) return false;
    return Object.entries(desired).every(([key, value]) =>
      contains((observed as Record<string, unknown>)[key], value),
    );
  }
  return Object.is(observed, desired);
}
