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

export interface CommandResult {
  stdout: string;
}

/** Trusted server-side runner: no shell, bounded time/output, nonzero exit rejects. */
export type KubernetesRunner = (
  args: readonly string[],
  stdin?: string,
) => Promise<CommandResult>;

export interface KubernetesBinding {
  target: DeploymentTarget;
  context: string;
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
  for (const { target, context } of bindings) {
    const key = deploymentKey(target);
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_.:@/-]{0,255}$/.test(context) || targets.has(key))
      throw Error('Invalid or duplicate Kubernetes binding');
    targets.set(key, context);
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

  return {
    async validate(target, workload) {
      await runner(
        [...args(target), 'apply', '--server-side', '--dry-run=server', '--field-manager=saplings-infra', '-f', '-'],
        manifest(target, workload),
      );
    },
    async apply(target, workload) {
      await runner(
        [...args(target), 'apply', '--server-side', '--field-manager=saplings-infra', '-f', '-'],
        manifest(target, workload),
      );
      await runner([...args(target), 'rollout', 'status', 'deployment/' + target.name, '--timeout=300s']);
    },
    async matches(target, workload) {
      manifest(target, workload);
      const value = validateWorkload(workload);
      const result = await runner([...args(target), 'get', 'deployment', target.name, '-o', 'json']);
      const observed = JSON.parse(result.stdout);
      const container = observed.spec?.template?.spec?.containers?.find(
        (entry: { name?: string }) => entry.name === target.name,
      );
      return (
        observed.metadata?.namespace === target.namespace &&
        observed.metadata?.name === target.name &&
        observed.spec?.replicas === value.replicas &&
        observed.status?.observedGeneration === observed.metadata?.generation &&
        observed.status?.readyReplicas === value.replicas &&
        container?.image === value.image
      );
    },
  };
}
