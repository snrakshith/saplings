import { createHash } from 'node:crypto';
import {
  createWorkloadPlan,
  deploymentKey,
  validateWorkload,
  type DeploymentTarget,
  type KubernetesRunner,
  type KubernetesBinding,
} from '@saplings/infra';
const key = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
function obj(value: unknown): Record<string, any> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Invalid cluster observation');
  return value as Record<string, any>;
}
/** Exact integer nanounits. Unsupported quantities fail closed. */
export function quotaQuantity(v: unknown): bigint {
  if (typeof v !== 'string' || v.length > 40) throw Error('Invalid resource quantity');
  const m = v.match(/^(0|[1-9][0-9]*)(?:\.([0-9]{1,9}))?(n|u|m|k|K|M|G|T|P|E|Ki|Mi|Gi|Ti|Pi|Ei)?$/);
  if (!m) throw Error('Unsupported resource quantity');
  const units: Record<string, bigint> = {
    '': 1000000000n,
    n: 1n,
    u: 1000n,
    m: 1000000n,
    k: 1000000000000n,
    K: 1000000000000n,
    M: 1000000000000000n,
    G: 1000000000000000000n,
    T: 1000000000000000000000n,
    P: 1000000000000000000000000n,
    E: 1000000000000000000000000000n,
    Ki: 1024n * 1000000000n,
    Mi: 1024n ** 2n * 1000000000n,
    Gi: 1024n ** 3n * 1000000000n,
    Ti: 1024n ** 4n * 1000000000n,
    Pi: 1024n ** 5n * 1000000000n,
    Ei: 1024n ** 6n * 1000000000n,
  };
  const multiplier = units[m[3] ?? '']!,
    fraction = m[2] ?? '',
    den = 10n ** BigInt(fraction.length);
  const raw = (BigInt(m[1]!) * den + BigInt(fraction || '0')) * multiplier;
  if (raw % den !== 0n) throw Error('Sub-nanounit quantity unsupported');
  return raw / den;
}
export function conservativeQuota(
  observation: unknown,
  replicas: number,
  objects: readonly { kind: string }[],
) {
  const list = obj(observation);
  if (
    !['ResourceQuotaList', 'List'].includes(list.kind) ||
    list.metadata?.continue ||
    !Array.isArray(list.items) ||
    list.items.length > 100
  )
    throw Error('Incomplete quota inventory');
  if (!Number.isSafeInteger(replicas) || replicas < 1 || replicas > 20)
    throw Error('Invalid replica count');
  const pods = BigInt(replicas + 1),
    count = (kind: string) => BigInt(objects.filter((o) => o.kind === kind).length);
  const demand: Record<string, bigint> = {
    pods: pods * quotaQuantity('1'),
    'count/pods': pods * quotaQuantity('1'),
    cpu: pods * quotaQuantity('100m'),
    'requests.cpu': pods * quotaQuantity('100m'),
    'requests.memory': pods * quotaQuantity('128Mi'),
    memory: pods * quotaQuantity('128Mi'),
    'limits.cpu': pods * quotaQuantity('1'),
    'limits.memory': pods * quotaQuantity('512Mi'),
    'count/deployments.apps': count('Deployment') * quotaQuantity('1'),
    'count/replicasets.apps': quotaQuantity('1'),
    services: count('Service') * quotaQuantity('1'),
    'count/services': count('Service') * quotaQuantity('1'),
    'count/poddisruptionbudgets.policy': count('PodDisruptionBudget') * quotaQuantity('1'),
    'count/networkpolicies.networking.k8s.io': count('NetworkPolicy') * quotaQuantity('1'),
    'services.nodeports': 0n,
    'services.loadbalancers': 0n,
    secrets: 0n,
    configmaps: 0n,
    persistentvolumeclaims: 0n,
    'requests.storage': 0n,
    'count/secrets': 0n,
    'count/configmaps': 0n,
    'count/persistentvolumeclaims': 0n,
  };
  for (const item of list.items) {
    const q = obj(item);
    if (q.kind !== 'ResourceQuota' || q.spec?.scopes?.length || q.spec?.scopeSelector)
      throw Error('Scoped quotas require independent provider check');
    const hard = obj(q.status?.hard),
      used = obj(q.status?.used),
      spec = obj(q.spec?.hard);
    if (!Object.keys(spec).length || Object.keys(spec).length !== Object.keys(hard).length)
      throw Error('Quota status unavailable');
    for (const resource of Object.keys(spec)) {
      if (
        !Object.hasOwn(demand, resource) ||
        !Object.hasOwn(used, resource) ||
        quotaQuantity(spec[resource]) !== quotaQuantity(hard[resource])
      )
        throw Error('Quota resource not verified');
      if (quotaQuantity(used[resource]) + demand[resource]! > quotaQuantity(hard[resource]))
        throw Error('Conservative rollout quota insufficient');
    }
  }
  return true;
}
/** Host-bound, read-only checks and server dry run. Capacity is an observation,
 * not a reservation; external dependencies remain subject to broker verification. */
export function nativeDeploymentPreflight(
  runner: KubernetesRunner,
  bindings: readonly KubernetesBinding[],
  input: unknown,
) {
  if (!Array.isArray(input) || input.length > 100) throw Error('Invalid native preflight bindings');
  const contexts = new Map(bindings.map((b) => [deploymentKey(b.target), b.context])),
    registry = new Map<string, { context: string; dependencies: string[] }>();
  for (const value of input) {
    const b = obj(value),
      target = b.target as DeploymentTarget,
      id = deploymentKey(target),
      context = contexts.get(id);
    if (
      Object.keys(b).sort().join(',') !== 'dependencies,target' ||
      !context ||
      registry.has(id) ||
      !Array.isArray(b.dependencies) ||
      b.dependencies.length > 20 ||
      b.dependencies.some(
        (v: unknown) => typeof v !== 'string' || !key.test(v) || v === target.name,
      ) ||
      new Set(b.dependencies).size !== b.dependencies.length
    )
      throw Error('Invalid native preflight target');
    registry.set(id, { context, dependencies: [...b.dependencies] });
  }
  return async (target: DeploymentTarget, input: unknown) => {
    const binding = registry.get(deploymentKey(target));
    if (!binding) throw Error('Native preflight target not registered');
    const w = validateWorkload(input);
    if (
      w.name !== target.name ||
      w.namespace !== target.namespace ||
      w.environment !== target.environment
    )
      throw Error('Workload scope mismatch');
    const scope = ['--context', binding.context, '--namespace', target.namespace],
      get = async (args: string[]) =>
        obj(JSON.parse((await runner([...scope, ...args, '-o', 'json'])).stdout));
    const namespace = async () => {
      const n = await get(['get', 'namespace', target.namespace]);
      if (
        n.kind !== 'Namespace' ||
        n.metadata?.name !== target.namespace ||
        n.status?.phase !== 'Active' ||
        typeof n.metadata?.uid !== 'string' ||
        !n.metadata.uid
      )
        throw Error('Namespace not active');
      return n.metadata.uid as string;
    };
    const uid = await namespace();
    if (w.existingSecret) {
      const observed = (
        await runner([...scope, 'get', 'secret', w.existingSecret, '-o', 'name'])
      ).stdout.trim();
      if (observed !== 'secret/' + w.existingSecret)
        throw Error('Required secret reference unavailable');
    }
    const plan = createWorkloadPlan(w),
      manifest = plan.files[0]!.content,
      objects = JSON.parse(manifest).items as Array<{ kind: string; spec: any }>;
    await runner(
      [
        ...scope,
        'apply',
        '--server-side',
        '--dry-run=server',
        '--field-manager=saplings-infra',
        '-f',
        '-',
        '-o',
        'name',
      ],
      manifest,
    );
    const deployment = objects.find((o) => o.kind === 'Deployment');
    if (!deployment) throw Error('Deployment missing');
    const name =
      'saplings-preflight-' +
      createHash('sha256').update(deploymentKey(target)).digest('hex').slice(0, 20);
    // A Deployment dry-run does not simulate admission for its child Pods.
    const pod = {
      apiVersion: 'v1',
      kind: 'Pod',
      metadata: {
        name,
        namespace: target.namespace,
        labels: deployment.spec.template.metadata.labels,
      },
      spec: deployment.spec.template.spec,
    };
    const admitted = obj(
      JSON.parse(
        (
          await runner(
            [...scope, 'create', '--dry-run=server', '-f', '-', '-o', 'json'],
            JSON.stringify(pod),
          )
        ).stdout,
      ),
    );
    // Admission can inject containers, overhead or alter resource requests. Do not
    // claim aggregate rollout headroom using the original, smaller resource model.
    const containers = admitted.spec?.containers,
      expected = deployment.spec.template.spec.containers;
    if (
      admitted.kind !== 'Pod' ||
      admitted.metadata?.name !== name ||
      admitted.metadata?.namespace !== target.namespace ||
      admitted.spec?.initContainers?.length ||
      admitted.spec?.ephemeralContainers?.length ||
      (admitted.spec?.overhead && Object.keys(admitted.spec.overhead).length) ||
      !Array.isArray(containers) ||
      containers.length !== 1 ||
      expected.length !== 1 ||
      containers[0].name !== expected[0].name ||
      containers[0].image !== expected[0].image
    )
      throw Error('Admission changed workload resource model');
    for (const field of ['requests', 'limits']) {
      const actual = obj(containers[0].resources?.[field]),
        declared = obj(expected[0].resources?.[field]);
      if (
        Object.keys(actual).sort().join(',') !== 'cpu,memory' ||
        Object.keys(declared).sort().join(',') !== 'cpu,memory' ||
        ['cpu', 'memory'].some(
          (resource) => quotaQuantity(actual[resource]) !== quotaQuantity(declared[resource]),
        )
      )
        throw Error('Admission changed workload resource quantities');
    }
    conservativeQuota(await get(['get', 'resourcequota', '--chunk-size=0']), w.replicas, objects);
    for (const dep of binding.dependencies) {
      const d = await get(['get', 'deployment', dep]);
      if (
        d.kind !== 'Deployment' ||
        d.metadata?.name !== dep ||
        d.metadata?.namespace !== target.namespace ||
        !Number.isSafeInteger(d.metadata?.generation) ||
        d.status?.observedGeneration !== d.metadata.generation ||
        !Number.isSafeInteger(d.spec?.replicas) ||
        d.spec.replicas < 1 ||
        d.status?.readyReplicas !== d.spec.replicas ||
        d.status?.updatedReplicas !== d.spec.replicas
      )
        throw Error('Required deployment not ready');
    }
    if ((await namespace()) !== uid) throw Error('Namespace identity changed');
    return { resources: true, configuration: true, quota: true, dependencies: true };
  };
}
