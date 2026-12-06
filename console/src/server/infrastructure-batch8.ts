import { declaredResourceDiff } from './deployment-diff.js';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  deploymentKey,
  createWorkloadPlan,
  type WorkloadInput,
  type DeploymentTarget,
  type DeploymentActor,
  type DeploymentRecord,
  type KubernetesRunner,
  type KubernetesBinding,
  type createDeploymentController,
} from '@saplings/infra';

export type AwsService = 'vpc' | 'subnet' | 'ec2' | 'eks' | 'rds';
export interface AwsScope {
  account: string;
  region: string;
}
export interface Resource extends AwsScope {
  id: string;
  service: AwsService;
  dependencies: string[];
}
export type AwsReader = (
  scope: AwsScope,
  service: AwsService,
  limit: number,
  cursor?: string,
) => Promise<{ items: Resource[]; next: string | null }>;
export type HistoryReader = (key: string, after: number, limit: number) => DeploymentRecord[];
type Controller = Pick<ReturnType<typeof createDeploymentController>, 'inspect' | 'preview'>;
type GraphNode = { id: string; kind: string; dependencies: string[] };
type KubeDeployment = {
  kind?: string;
  metadata?: { name?: string; namespace?: string; generation?: number };
  spec?: {
    replicas?: number;
    template?: { spec?: { containers?: { name?: string; image?: string }[] } };
  };
  status?: {
    observedGeneration?: number;
    readyReplicas?: number;
    updatedReplicas?: number;
    conditions?: { type: string; status: string; reason?: string }[];
  };
};

const services = ['vpc', 'subnet', 'ec2', 'eks', 'rds'];
const id = /^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,255}$/;
function pageLimit(n: number) {
  if (!Number.isSafeInteger(n) || n < 1 || n > 100) throw Error('Invalid page limit');
}
function scopeKey(s: AwsScope) {
  if (
    !s ||
    typeof s.account !== 'string' ||
    !/^\d{12}$/.test(s.account) ||
    typeof s.region !== 'string' ||
    !/^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(s.region)
  )
    throw Error('Invalid AWS scope');
  return JSON.stringify([s.account, s.region]);
}
function cursorParts(cursor: string, max: number) {
  if (typeof cursor !== 'string' || cursor.length > max) throw Error('Invalid cursor');
  const value = JSON.parse(cursor);
  if (!Array.isArray(value)) throw Error('Invalid cursor');
  return value;
}
/** Read through a trusted, configured provider; scope and service bind the continuation token. */
export function createAwsInventoryReader(
  allowed: readonly AwsScope[],
  read: AwsReader,
  cursorKey: Uint8Array = randomBytes(32),
) {
  if (cursorKey.byteLength < 32) throw Error('Invalid inventory cursor key');
  const secret = Buffer.from(cursorKey),
    sign = (payload: string) => createHmac('sha256', secret).update(payload).digest('hex');
  const scopes = new Set(allowed.map(scopeKey));
  if (scopes.size !== allowed.length || !scopes.size || scopes.size > 100)
    throw Error('Invalid inventory scope registry');
  return async (scope: AwsScope, service: AwsService, limit = 50, cursor?: string) => {
    const key = scopeKey(scope);
    if (!scopes.has(key)) throw Error('Unconfigured AWS account or region');
    if (!services.includes(service)) throw Error('Invalid service');
    pageLimit(limit);
    let token: string | undefined;
    if (cursor !== undefined) {
      const envelope = cursorParts(cursor, 8192);
      if (
        envelope.length !== 2 ||
        typeof envelope[0] !== 'string' ||
        typeof envelope[1] !== 'string' ||
        !/^[a-f0-9]{64}$/.test(envelope[1]) ||
        !timingSafeEqual(Buffer.from(sign(envelope[0]), 'hex'), Buffer.from(envelope[1], 'hex'))
      )
        throw Error('Invalid inventory cursor signature');
      const v = cursorParts(envelope[0], 4096);
      if (
        v.length !== 3 ||
        v[0] !== key ||
        v[1] !== service ||
        typeof v[2] !== 'string' ||
        !v[2] ||
        v[2].length > 2048
      )
        throw Error('Invalid inventory cursor scope');
      token = v[2];
    }
    const page = await read(
      { account: scope.account, region: scope.region },
      service,
      limit,
      token,
    );
    if (
      !Array.isArray(page.items) ||
      page.items.length > limit ||
      (page.next !== null &&
        (typeof page.next !== 'string' ||
          !page.next ||
          page.next.length > 2048 ||
          page.next === token))
    )
      throw Error('Invalid inventory page');
    const seen = new Set();
    const items = page.items.map((row) => {
      if (
        scopeKey(row) !== key ||
        row.service !== service ||
        typeof row.id !== 'string' ||
        !id.test(row.id) ||
        seen.has(row.id) ||
        !Array.isArray(row.dependencies) ||
        row.dependencies.length > 100 ||
        row.dependencies.some((v) => typeof v !== 'string' || !id.test(v))
      )
        throw Error('Invalid inventory row');
      seen.add(row.id);
      return {
        account: row.account,
        region: row.region,
        service: row.service,
        id: row.id,
        dependencies: [...new Set(row.dependencies)].sort(),
      };
    });
    const payload = JSON.stringify([key, service, page.next]);
    if (page.next !== null && payload.length > 4096) throw Error('Inventory cursor exceeds budget');
    const next = page.next === null ? null : JSON.stringify([payload, sign(payload)]);
    if (next !== null && next.length > 8192) throw Error('Inventory cursor exceeds budget');
    return { items, next };
  };
}
export function resourceDependencyGraph(rows: readonly GraphNode[]) {
  if (rows.length > 1000) throw Error('Inventory graph too large');
  const nodes = new Map<string, GraphNode>();
  for (const row of rows) {
    if (
      !id.test(row.id) ||
      !id.test(row.kind) ||
      nodes.has(row.id) ||
      !Array.isArray(row.dependencies) ||
      row.dependencies.length > 100 ||
      row.dependencies.some((v) => typeof v !== 'string' || !id.test(v))
    )
      throw Error('Invalid graph node');
    nodes.set(row.id, {
      id: row.id,
      kind: row.kind,
      dependencies: [...new Set(row.dependencies)].sort(),
    });
  }
  const active = new Set<string>(),
    done = new Set<string>();
  const edges: { from: string; to: string; resolved: boolean }[] = [];
  function visit(key: string) {
    if (active.has(key)) throw Error('Dependency cycle');
    if (done.has(key)) return;
    active.add(key);
    for (const dep of nodes.get(key)?.dependencies ?? []) {
      edges.push({ from: key, to: dep, resolved: nodes.has(dep) });
      if (nodes.has(dep)) visit(dep);
    }
    active.delete(key);
    done.add(key);
  }
  for (const key of [...nodes.keys()].sort()) visit(key);
  return { nodes: [...nodes.values()].sort((a, b) => a.id.localeCompare(b.id)), edges };
}
export function workloadHealth(raw: KubeDeployment, target: DeploymentTarget) {
  deploymentKey(target);
  if (
    raw.kind !== 'Deployment' ||
    raw.metadata?.name !== target.name ||
    raw.metadata?.namespace !== target.namespace
  )
    throw Error('Unexpected workload identity');
  const generation = raw.metadata.generation,
    observed = raw.status?.observedGeneration;
  const desired = raw.spec?.replicas,
    ready = raw.status?.readyReplicas ?? 0,
    updated = raw.status?.updatedReplicas ?? 0;
  const valid = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
  const current = valid(generation) && generation! > 0 && generation === observed;
  const failed =
    current &&
    (raw.status?.conditions ?? []).some(
      (c) =>
        (c.type === 'ReplicaFailure' && c.status === 'True') ||
        (c.type === 'Progressing' &&
          c.status === 'False' &&
          c.reason === 'ProgressDeadlineExceeded'),
    );
  const status =
    !current || !valid(desired) || !valid(ready) || !valid(updated)
      ? 'unknown'
      : failed
        ? 'failed'
        : ready === desired && updated === desired
          ? 'healthy'
          : 'progressing';
  const containers = raw.spec?.template?.spec?.containers;
  const candidates = Array.isArray(containers)
    ? containers.filter((c) => c.name === target.name)
    : [];
  const observedImage =
    candidates.length === 1 &&
    typeof candidates[0]?.image === 'string' &&
    candidates[0].image.length <= 512 &&
    /@sha256:[a-f0-9]{64}$/.test(candidates[0].image)
      ? candidates[0].image
      : null;
  return {
    name: target.name,
    namespace: target.namespace,
    observedImage,
    generation: generation ?? null,
    observedGeneration: observed ?? null,
    desired: desired ?? null,
    ready,
    updated,
    status,
  };
}
/** Exact trusted bindings only; never query every namespace. */
export function createKubernetesDiagnostics(
  runner: KubernetesRunner,
  bindings: readonly KubernetesBinding[],
) {
  const registry = new Map<string, KubernetesBinding>();
  for (const b of bindings) {
    const key = deploymentKey(b.target);
    if (registry.has(key) || !/^[a-zA-Z0-9][a-zA-Z0-9_.:@/-]{0,255}$/.test(b.context))
      throw Error('Invalid binding');
    registry.set(key, { ...b, target: { ...b.target } });
  }
  function bound(target: DeploymentTarget) {
    const b = registry.get(deploymentKey(target));
    if (!b) throw Error('Unconfigured Kubernetes target');
    return b;
  }
  return {
    async diff(target: DeploymentTarget, workload: WorkloadInput) {
      const { context } = bound(target);
      if (
        workload.name !== target.name ||
        workload.namespace !== target.namespace ||
        workload.environment !== target.environment
      )
        throw Error('Workload scope mismatch');
      const desired = JSON.parse(createWorkloadPlan(workload).files[0].content).items as Parameters<
        typeof declaredResourceDiff
      >[0][];
      if (!Array.isArray(desired) || desired.length > 4) throw Error('Invalid desired plan');
      const result = await Promise.all(
        desired.map(async (resource) => {
          if (
            !['Deployment', 'Service', 'PodDisruptionBudget', 'NetworkPolicy'].includes(
              resource.kind,
            )
          )
            throw Error('Unsupported diagnostic kind');
          const response = await runner([
            '--context',
            context,
            '--namespace',
            target.namespace,
            'get',
            '--ignore-not-found',
            resource.kind.toLowerCase(),
            target.name,
            '-o',
            'json',
          ]);
          return declaredResourceDiff(
            resource,
            response.stdout.trim() ? JSON.parse(response.stdout) : null,
          );
        }),
      );
      return result;
    },
    async health(target: DeploymentTarget) {
      const { context } = bound(target);
      const response = await runner([
        '--context',
        context,
        '--namespace',
        target.namespace,
        'get',
        'deployment',
        target.name,
        '-o',
        'json',
      ]);
      return workloadHealth(JSON.parse(response.stdout), target);
    },
    async namespaces(target: DeploymentTarget) {
      bound(target);
      const result: { namespace: string; phase: string }[] = [],
        seen = new Set();
      for (const { context, target: t } of registry.values()) {
        if (t.project !== target.project || t.environment !== target.environment) continue;
        const key = JSON.stringify([context, t.namespace]);
        if (seen.has(key)) continue;
        seen.add(key);
        const row = JSON.parse(
          (await runner(['--context', context, 'get', 'namespace', t.namespace, '-o', 'json']))
            .stdout,
        );
        if (row.kind !== 'Namespace' || row.metadata?.name !== t.namespace)
          throw Error('Unexpected namespace identity');
        result.push({
          namespace: t.namespace,
          phase: ['Active', 'Terminating'].includes(row.status?.phase)
            ? row.status.phase
            : 'Unknown',
        });
      }
      return result.sort((a, b) => a.namespace.localeCompare(b.namespace));
    },
  };
}
export function deploymentHistory(
  read: HistoryReader,
  target: DeploymentTarget,
  limit = 50,
  cursor?: string,
) {
  const key = deploymentKey(target);
  pageLimit(limit);
  let after = 0;
  if (cursor !== undefined) {
    const v = cursorParts(cursor, 1024);
    if (v.length !== 2 || v[0] !== key || !Number.isSafeInteger(v[1]) || v[1] < 1)
      throw Error('Invalid history cursor');
    after = v[1];
  }
  const rows = read(key, after, limit + 1);
  if (rows.length > limit + 1) throw Error('Invalid history page');
  for (const row of rows) {
    if (
      deploymentKey(row.target) !== key ||
      !Number.isSafeInteger(row.revision) ||
      row.revision <= after
    )
      throw Error('Invalid history row');
    after = row.revision;
  }
  const items = rows
    .slice(0, limit)
    .map((row) => ({
      revision: row.revision,
      status: row.status,
      operationId: row.operationId ?? null,
      requestedBy: row.requestedBy,
      approvedBy: row.approvedBy ?? null,
      executedBy: row.executedBy ?? null,
      recoveredBy: row.recoveredBy ?? null,
    }));
  return {
    items,
    next: rows.length > limit ? JSON.stringify([key, items[items.length - 1].revision]) : null,
  };
}
/** Read-only, revision-bound; optional diagnostics compare declared fields without returning values. */
export async function remediationPreview(
  controller: Controller,
  actor: DeploymentActor,
  target: DeploymentTarget,
  revision: number,
  diffReader?: (
    target: DeploymentTarget,
    workload: WorkloadInput,
  ) => Promise<ReturnType<typeof declaredResourceDiff>[]>,
) {
  const { record, drifted } = await controller.inspect(actor, target);
  if (record.status !== 'deployed' || record.revision !== revision || drifted !== true)
    throw Error('Current drifted deployment required');
  const plan = controller.preview(target, record.workload);
  const desired = JSON.parse(plan.files[0].content).items;
  const diff = diffReader
    ? await diffReader(target, record.workload)
    : desired.map((r: { kind: string; metadata: { name: string } }) => ({
        kind: r.kind,
        name: r.metadata.name,
        action: 'verify-and-reapply',
      }));
  if (diffReader) {
    const latest = await controller.inspect(actor, target);
    if (
      latest.record.revision !== revision ||
      latest.record.status !== 'deployed' ||
      latest.drifted !== true
    )
      throw Error('Remediation observation changed');
  }
  return {
    revision,
    reason: 'Provider observation differs from approved desired state',
    requiresApproval: true,
    diff,
    detail: diffReader
      ? 'Declared-field differences only; values are redacted. Unchanged declared fields do not rule out readiness or other runtime drift.'
      : 'Exact changed fields are unknown because the provider exposes only a boolean match.',
    plan,
  };
}
export async function rollbackVerification(
  controller: Controller,
  actor: DeploymentActor,
  target: DeploymentTarget,
  expectedImage: string,
  health?: (target: DeploymentTarget) => Promise<ReturnType<typeof workloadHealth>>,
) {
  if (!/@sha256:[a-f0-9]{64}$/.test(expectedImage)) throw Error('Invalid expected image digest');
  const { record, drifted } = await controller.inspect(actor, target);
  const observed = health ? await health(target) : undefined;
  const providerMatch =
    record.status === 'deployed' &&
    drifted === false &&
    record.lastDeployed?.image === expectedImage;
  const healthVerified = observed?.status === 'healthy' && observed.observedImage === expectedImage;
  // The lower-level legacy helper can report a provider-contract match without a health
  // reader; HTTP must not advertise independent health verification in that case.
  const latest = health ? await controller.inspect(actor, target) : undefined;
  return {
    revision: record.revision,
    expectedImage,
    observedMatch: drifted === false,
    healthVerified,
    verified:
      providerMatch &&
      (!health ||
        (healthVerified &&
          latest?.record.revision === record.revision &&
          latest.drifted === false)),
  };
}
/** Bound the existing kubectl rollout wait; process timeout and writer lock remain host-owned. */
export function readinessRunner(runner: KubernetesRunner, seconds: number): KubernetesRunner {
  if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 300)
    throw Error('Invalid readiness timeout');
  return (args, stdin) => {
    if (!args.includes('rollout') || !args.includes('status')) return runner(args, stdin);
    // Canonical provider uses --timeout=300s. Reject unexpected duplicate forms
    // instead of silently allowing a longer deadline.
    const timeouts = args.filter((v) => v === '--timeout' || v.startsWith('--timeout='));
    if (timeouts.length > 1 || timeouts.includes('--timeout'))
      throw Error('Invalid rollout timeout arguments');
    return runner(
      timeouts.length
        ? args.map((v) => (v.startsWith('--timeout=') ? '--timeout=' + seconds + 's' : v))
        : [...args, '--timeout=' + seconds + 's'],
      stdin,
    );
  };
}
