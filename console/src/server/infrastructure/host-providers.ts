import { createHash } from 'node:crypto';
import { collectAwsInventory } from './aws-inventory-graph.js';
import { deploymentKey, type DeploymentTarget } from '@saplings/infra';
import { hostJson } from '../host-json.js';
import {
  createAwsInventoryReader,
  resourceDependencyGraph,
  type AwsScope,
  type AwsReader,
} from './infrastructure-batch8.js';

type Settings<T> = { endpoint: string; bindings: T[] };
function settings<T>(value: unknown): Settings<T> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Invalid host provider settings');
  const data = value as Settings<T>;
  if (
    Object.keys(data).length !== 2 ||
    typeof data.endpoint !== 'string' ||
    !Array.isArray(data.bindings) ||
    !data.bindings.length ||
    data.bindings.length > 100
  )
    throw Error('Invalid host provider bindings');
  return data;
}
export function hostAwsInventory(value: unknown, token: string, send = fetch) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Invalid AWS inventory configuration');
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).some((k) => !['endpoint', 'bindings', 'workloads'].includes(k)))
    throw Error('Invalid AWS inventory configuration');
  const config = settings<AwsScope>({ endpoint: raw.endpoint, bindings: raw.bindings }),
    request = hostJson(config.endpoint, token, send);
  const scopes = config.bindings.map((s) => ({ account: s.account, region: s.region }));
  if (new Set(scopes.map((s) => JSON.stringify(s))).size !== scopes.length)
    throw Error('Duplicate AWS scope');
  const read = createAwsInventoryReader(
    scopes,
    async (scope, service, limit, cursor) => {
      const data = await request({ scope, service, limit, cursor });
      if (!data || typeof data !== 'object' || Array.isArray(data))
        throw Error('Invalid AWS response');
      return data as Awaited<ReturnType<AwsReader>>;
    },
    createHash('sha256')
      .update(JSON.stringify(['aws-inventory-cursor-v1', new URL(config.endpoint).href, token]))
      .digest(),
  );
  const workloads: { scope: AwsScope; target: DeploymentTarget; clusterId: string }[] = [];
  if (raw.workloads !== undefined) {
    if (!Array.isArray(raw.workloads) || raw.workloads.length > 100)
      throw Error('Invalid workload graph bindings');
    const seen = new Set<string>();
    for (const entry of raw.workloads) {
      if (
        !entry ||
        typeof entry !== 'object' ||
        Object.keys(entry).sort().join(',') !== 'clusterId,scope,target'
      )
        throw Error('Invalid workload graph binding');
      const { scope, target, clusterId } = entry;
      const key = deploymentKey(target);
      if (
        seen.has(key) ||
        !scopes.some((s) => s.account === scope?.account && s.region === scope?.region) ||
        typeof clusterId !== 'string' ||
        !/^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,255}$/.test(clusterId)
      )
        throw Error('Invalid workload graph binding');
      seen.add(key);
      workloads.push({
        scope: { account: scope.account, region: scope.region },
        target: structuredClone(target),
        clusterId,
      });
    }
  }
  return {
    scopes: () => structuredClone(scopes),
    read,
    async graph(scope: AwsScope) {
      const { rows, truncatedServices } = await collectAwsInventory(read, scope);
      const nodes = rows.map((r) => ({
        id: r.id,
        kind: r.service as string,
        dependencies: r.dependencies,
      }));
      for (const b of workloads.filter(
        (b) => b.scope.account === scope.account && b.scope.region === scope.region,
      )) {
        const cluster = rows.find((r) => r.id === b.clusterId);
        if (cluster && cluster.service !== 'eks') throw Error('Workload cluster identity mismatch');
        const t = b.target;
        // Explicit host declaration, not inferred discovery of a live deployment.
        nodes.push({
          id: 'workload/' + [t.project, t.environment, t.namespace, t.name].join('/'),
          kind: 'configured-workload',
          dependencies: [b.clusterId],
        });
      }
      return {
        ...resourceDependencyGraph(nodes),
        truncatedServices,
        complete: truncatedServices.length === 0,
      };
    },
  };
}
