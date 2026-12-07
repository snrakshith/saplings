import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { deploymentKey, validateWorkload, type DeploymentTarget } from '@saplings/infra';
import { localOpenTofu } from './opentofu-host.js';
import { hostJson } from '../host-json.js';

const hex = /^[a-f0-9]{64}$/;
const image = /^[a-z0-9][a-z0-9._:/-]{0,430}@sha256:[a-f0-9]{64}$/;
const identifier = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/;
const pathPattern = /^\/(?:[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,63}\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,63}$/;
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const workloadDigest = (value: unknown) => hash(validateWorkload(value));
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid object');
  return value as Record<string, unknown>;
}
function exact(value: Record<string, unknown>, keys: string[]) {
  if (Object.keys(value).length !== keys.length || keys.some((k) => !Object.hasOwn(value, k)))
    throw Error('Unexpected fields');
}
function text(value: unknown, pattern: RegExp) {
  if (typeof value !== 'string' || !pattern.test(value))
    throw Error('Invalid identifier or digest');
  return value;
}
export function immutableImage(value: unknown) {
  return text(value, image);
}
type Check = 'resources' | 'configuration' | 'quota' | 'dependencies';
const checks: Check[] = ['resources', 'configuration', 'quota', 'dependencies'];
export function preflightProjection(value: unknown) {
  const raw = record(value);
  return checks.map((name) => ({ name, passed: raw[name] === true }));
}
export function planSummary(value: unknown) {
  const raw = record(value);
  const count = (key: string) => {
    const n = raw[key];
    if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0 || n > 100000)
      throw Error('Invalid plan count');
    return n;
  };
  return {
    add: count('add'),
    change: count('change'),
    destroy: count('destroy'),
    replace: count('replace'),
  };
}
type Binding = { target: DeploymentTarget; workspace: string };
export function deploymentBindings(input: unknown) {
  if (!Array.isArray(input) || input.length > 100) throw Error('Invalid governance bindings');
  const bindings = new Map<string, Binding>();
  const workspaces = new Set<string>();
  for (const item of input) {
    const raw = record(item);
    exact(raw, ['target', 'workspace']);
    const t = record(raw.target);
    exact(t, ['project', 'environment', 'namespace', 'name']);
    const target = t as unknown as DeploymentTarget;
    const key = deploymentKey(target),
      workspace = text(raw.workspace, identifier);
    if (bindings.has(key) || workspaces.has(workspace)) throw Error('Duplicate deployment binding');
    workspaces.add(workspace);
    bindings.set(key, { target: structuredClone(target), workspace });
  }
  return (target: DeploymentTarget) => {
    const binding = bindings.get(deploymentKey(target));
    if (!binding) throw Error('Target not bound');
    return structuredClone(binding);
  };
}
export function hostInfrastructureGovernance(
  input: unknown,
  token: string,
  send = fetch,
  nativePreflight?: (target: DeploymentTarget, workload: unknown) => Promise<unknown>,
) {
  const config = record(input);
  exact(
    config,
    config.tofu === undefined ? ['endpoint', 'bindings'] : ['endpoint', 'bindings', 'tofu'],
  );
  if (typeof config.endpoint !== 'string') throw Error('Invalid governance endpoint');
  const binding = deploymentBindings(config.bindings),
    request = hostJson(config.endpoint, token, send);
  const local = new Map<string, ReturnType<typeof localOpenTofu>>();
  if (config.tofu !== undefined)
    for (const [workspace, settings] of Object.entries(record(config.tofu))) {
      text(workspace, identifier);
      local.set(workspace, localOpenTofu(settings as Parameters<typeof localOpenTofu>[0]));
    }
  // Only these fixed operations cross the trusted host boundary. Never forward user CLI arguments.
  async function call(
    target: DeploymentTarget,
    command: 'preflight' | 'tofu-plan' | 'tofu-apply',
    payload: object,
    timeout: number,
  ) {
    return record(
      await request({ binding: binding(target), command, payload }, AbortSignal.timeout(timeout)),
    );
  }
  return {
    binding,
    async preflight(target: DeploymentTarget, workload: unknown, artifact: Artifact) {
      const validated = validateWorkload(workload);
      if (
        validated.name !== target.name ||
        validated.namespace !== target.namespace ||
        validated.environment !== target.environment ||
        validated.image !== artifact.image
      )
        throw Error('Workload scope mismatch');
      if (
        nativePreflight &&
        preflightProjection(await nativePreflight(target, validated)).some((c) => !c.passed)
      )
        throw Error('Native deployment preflight denied');
      const response = await call(target, 'preflight', { workload: validated, artifact }, 5000);
      const result = preflightProjection(response);
      if (result.some((c) => !c.passed)) throw Error('Deployment preflight denied');
      return result;
    },
    async plan(target: DeploymentTarget) {
      const executor = local.get(binding(target).workspace);
      if (executor) return executor.plan();
      const response = await call(target, 'tofu-plan', {}, 30000);
      return { digest: text(response.digest, hex), summary: planSummary(response.summary) };
    },
    async apply(target: DeploymentTarget, digest: string, operationId: string) {
      const executor = local.get(binding(target).workspace);
      if (executor) {
        await executor.apply(digest);
        return;
      }
      const response = await call(
        target,
        'tofu-apply',
        { digest: text(digest, hex), operationId: text(operationId, identifier) },
        30000,
      );
      if (response.applied !== true || response.digest !== digest)
        throw Error('Apply outcome uncertain');
    },
  };
}
export type GovernanceHost = ReturnType<typeof hostInfrastructureGovernance>;
export type Artifact = { releaseId: string; sourceDigest: string; image: string };
export function artifactInput(input: unknown): Artifact {
  const raw = record(input);
  exact(raw, ['releaseId', 'sourceDigest', 'image']);
  return {
    releaseId: text(raw.releaseId, identifier),
    sourceDigest: text(raw.sourceDigest, hex),
    image: immutableImage(raw.image),
  };
}
type Plan = {
  id: string;
  digest: string;
  summary: ReturnType<typeof planSummary>;
  workspace: string;
  author: string;
  reviewer?: string;
  revision: number;
  expiresAt: number;
  state: 'proposed' | 'approved' | 'applying' | 'applied' | 'uncertain';
};
type Reference = {
  name: string;
  path: string;
  revision: number;
  author: string;
  reviewer?: string;
  state: 'proposed' | 'approved';
};
export type ArtifactLineage = {
  action: 'rollback' | 'remediate';
  sourceDeploymentRevision: number;
  sourceProposalRevision: number;
  parentRevision: number;
};
type Link = {
  artifact: Artifact;
  workloadDigest: string;
  actor: string;
  workspace: string;
  lineage?: ArtifactLineage;
};
export class InfrastructureGovernanceStore {
  constructor(
    private readonly db: DatabaseSync,
    private readonly now = Date.now,
  ) {
    db.exec(
      'CREATE TABLE IF NOT EXISTS infrastructure_governance (scope TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)), PRIMARY KEY(scope,kind,id)) STRICT',
    );
  }
  private get<T>(scope: string, kind: string, id: string): T | undefined {
    const row = this.db
      .prepare('SELECT data FROM infrastructure_governance WHERE scope=? AND kind=? AND id=?')
      .get(scope, kind, id);
    return row ? (JSON.parse(String(row.data)) as T) : undefined;
  }
  private write(scope: string, kind: string, id: string, revision: number, value: object) {
    const result =
      revision === 0
        ? this.db
            .prepare(
              'INSERT INTO infrastructure_governance VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING',
            )
            .run(scope, kind, id, 1, JSON.stringify(value))
        : this.db
            .prepare(
              'UPDATE infrastructure_governance SET revision=?,data=? WHERE scope=? AND kind=? AND id=? AND revision=?',
            )
            .run(revision + 1, JSON.stringify(value), scope, kind, id, revision);
    if (Number(result.changes) !== 1) throw Error('Governance revision conflict');
  }
  link(target: DeploymentTarget, revision: number, value: Link) {
    this.write(deploymentKey(target), 'artifact', String(revision), 0, value);
  }
  linked(target: DeploymentTarget, revision: number) {
    return this.get<Link>(deploymentKey(target), 'artifact', String(revision));
  }
  plan(target: DeploymentTarget, id: string) {
    return this.get<Plan>(deploymentKey(target), 'plan', text(id, identifier));
  }
  plans(target: DeploymentTarget) {
    return this.db
      .prepare(
        "SELECT data FROM infrastructure_governance WHERE scope=? AND kind='plan' ORDER BY json_extract(data,'$.expiresAt') DESC LIMIT 50",
      )
      .all(deploymentKey(target))
      .map((row) => JSON.parse(String(row.data)) as Plan);
  }
  assertCanPlan(target: DeploymentTarget) {
    const blocked = this.db
      .prepare(
        "SELECT 1 FROM infrastructure_governance WHERE scope=? AND kind='plan' AND (json_extract(data,'$.state') IN ('applying','uncertain') OR (json_extract(data,'$.state') IN ('proposed','approved') AND json_extract(data,'$.expiresAt')>?)) LIMIT 1",
      )
      .get(deploymentKey(target), this.now());
    if (blocked) throw Error('Existing active or uncertain plan');
  }
  createPlan(
    target: DeploymentTarget,
    actor: string,
    workspace: string,
    preview: { digest: string; summary: ReturnType<typeof planSummary> },
  ) {
    const value: Plan = {
      id: randomUUID(),
      digest: text(preview.digest, hex),
      summary: planSummary(preview.summary),
      workspace: text(workspace, identifier),
      author: actor,
      revision: 1,
      expiresAt: this.now() + 15 * 60_000,
      state: 'proposed',
    };
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.assertCanPlan(target);
      this.write(deploymentKey(target), 'plan', value.id, 0, value);
      this.db.exec('COMMIT');
      return value;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  transitionPlan(
    target: DeploymentTarget,
    id: string,
    revision: number,
    digest: string,
    actor: string,
    workspace: string,
    action: 'approve' | 'claim' | 'applied' | 'uncertain',
  ) {
    const current = this.plan(target, id);
    if (
      !current ||
      current.revision !== revision ||
      current.digest !== digest ||
      current.workspace !== workspace
    )
      throw Error('Stale plan or binding');
    if (action === 'approve' || action === 'claim') {
      if (current.expiresAt <= this.now()) throw Error('Plan expired');
      if (actor === current.author) throw Error('Independent reviewer required');
    }
    const expected = {
      approve: 'proposed',
      claim: 'approved',
      applied: 'applying',
      uncertain: 'applying',
    }[action];
    if (current.state !== expected) throw Error('Invalid plan state');
    const state: Plan['state'] =
      action === 'approve' ? 'approved' : action === 'claim' ? 'applying' : action;
    const next: Plan = {
      ...current,
      revision: revision + 1,
      state,
      ...(action === 'approve' && { reviewer: actor }),
    };
    this.write(deploymentKey(target), 'plan', id, revision, next);
    return next;
  }
  references(target: DeploymentTarget) {
    return this.db
      .prepare(
        "SELECT data FROM infrastructure_governance WHERE scope=? AND kind='reference' ORDER BY id LIMIT 101",
      )
      .all(deploymentKey(target))
      .map((row) => JSON.parse(String(row.data)) as Reference);
  }
  proposeReference(target: DeploymentTarget, actor: string, input: unknown) {
    const raw = record(input);
    exact(raw, ['name', 'path', 'revision']);
    const name = text(raw.name, identifier),
      path = text(raw.path, pathPattern),
      scope = deploymentKey(target);
    const current = this.get<Reference>(scope, 'reference', name);
    if (
      raw.revision !== (current?.revision ?? 0) ||
      (!current && this.references(target).length >= 100)
    )
      throw Error('Reference revision or limit conflict');
    const value: Reference = {
      name,
      path,
      revision: (current?.revision ?? 0) + 1,
      author: actor,
      state: 'proposed',
    };
    this.write(scope, 'reference', name, current?.revision ?? 0, value);
    return value;
  }
  approveReference(target: DeploymentTarget, actor: string, input: unknown) {
    const raw = record(input);
    exact(raw, ['name', 'path', 'revision']);
    const name = text(raw.name, identifier),
      scope = deploymentKey(target),
      current = this.get<Reference>(scope, 'reference', name);
    if (
      !current ||
      current.path !== raw.path ||
      current.revision !== raw.revision ||
      current.state !== 'proposed' ||
      current.author === actor
    )
      throw Error('Reference changed or independent approval required');
    const value: Reference = {
      ...current,
      revision: current.revision + 1,
      reviewer: actor,
      state: 'approved',
    };
    this.write(scope, 'reference', name, current.revision, value);
    return value;
  }
}
