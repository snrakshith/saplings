import { createWorkloadPlan, validateWorkload, type WorkloadInput } from './workload.js';

export interface DeploymentTarget {
  project: string;
  environment: WorkloadInput['environment'];
  namespace: string;
  name: string;
}

export type DeploymentAction = 'propose' | 'approve' | 'execute' | 'inspect' | 'recover';
export interface DeploymentActor {
  id: string;
}
export type DeploymentAuthorization = (
  actor: DeploymentActor,
  action: DeploymentAction,
  target: DeploymentTarget,
) => boolean | Promise<boolean>;

export interface DeploymentProvider {
  validate(target: DeploymentTarget, workload: WorkloadInput): Promise<void>;
  apply(target: DeploymentTarget, workload: WorkloadInput, operationId: string): Promise<void>;
  matches(target: DeploymentTarget, workload: WorkloadInput): Promise<boolean>;
}

export type DeploymentStatus =
  'proposed' | 'approved' | 'applying' | 'deployed' | 'uncertain' | 'cancelled';
export interface DeploymentRecord {
  target: DeploymentTarget;
  revision: number;
  status: DeploymentStatus;
  workload: WorkloadInput;
  lastDeployed?: WorkloadInput;
  previousDeployed?: WorkloadInput;
  requestedBy: string;
  approvedBy?: string;
  executedBy?: string;
  operationId?: string;
  recoveredBy?: string;
  cancelledBy?: string;
}

export interface DeploymentStore {
  get(key: string): Promise<DeploymentRecord | undefined>;
  compareAndSwap(
    key: string,
    expectedRevision: number | undefined,
    next: DeploymentRecord,
  ): Promise<boolean>;
}

const identifier = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export function deploymentKey(target: DeploymentTarget): string {
  if (
    !target ||
    typeof target.project !== 'string' ||
    !identifier.test(target.project) ||
    typeof target.namespace !== 'string' ||
    !identifier.test(target.namespace) ||
    typeof target.name !== 'string' ||
    !identifier.test(target.name) ||
    !['development', 'staging', 'production'].includes(target.environment)
  )
    throw Error('Invalid deployment target');
  return JSON.stringify([target.project, target.environment, target.namespace, target.name]);
}

function scopedWorkload(target: DeploymentTarget, input: unknown) {
  const workload = validateWorkload(input);
  if (
    workload.name !== target.name ||
    workload.namespace !== target.namespace ||
    workload.environment !== target.environment
  )
    throw Error('Workload does not match deployment target');
  return workload;
}

/**
 * The host must supply authenticated actors, a durable CAS store and a trusted provider.
 * Neither browser inputs nor provider output confer authorization. Uncertain writes are never
 * automatically retried, and a rollback is a new independently approved desired state.
 */
export function createDeploymentController(
  store: DeploymentStore,
  provider: DeploymentProvider,
  authorize: DeploymentAuthorization,
  fence?: (target: DeploymentTarget, operationId: string) => Promise<boolean>,
) {
  async function access(
    actor: DeploymentActor,
    action: DeploymentAction,
    target: DeploymentTarget,
  ) {
    const key = deploymentKey(target);
    if (
      typeof actor?.id !== 'string' ||
      !actor.id ||
      !(await authorize(actor, action, copy(target)))
    )
      throw Error('Deployment access denied');
    return key;
  }

  async function read(key: string) {
    const current = await store.get(key);
    if (!current) throw Error('Deployment not found');
    if (deploymentKey(current.target) !== key) throw Error('Invalid deployment state scope');
    return current;
  }

  async function save(key: string, current: DeploymentRecord | undefined, next: DeploymentRecord) {
    if (!(await store.compareAndSwap(key, current?.revision, copy(next))))
      throw Error('Deployment revision conflict');
    return copy(next);
  }

  function proposal(
    target: DeploymentTarget,
    workload: WorkloadInput,
    actor: DeploymentActor,
    current?: DeploymentRecord,
  ): DeploymentRecord {
    return {
      target: copy(target),
      revision: (current?.revision ?? 0) + 1,
      status: 'proposed',
      workload: copy(workload),
      lastDeployed: current?.lastDeployed,
      previousDeployed: current?.previousDeployed,
      requestedBy: actor.id,
    };
  }

  return {
    async propose(actor: DeploymentActor, target: DeploymentTarget, input: unknown) {
      const key = await access(actor, 'propose', target);
      const workload = scopedWorkload(target, input);
      const current = await store.get(key);
      if (current && current.status !== 'deployed' && current.status !== 'cancelled')
        throw Error('Resolve the current deployment before proposing another');
      return save(key, current, proposal(target, workload, actor, current));
    },
    async approve(actor: DeploymentActor, target: DeploymentTarget, revision: number) {
      const key = await access(actor, 'approve', target);
      const current = await read(key);
      if (current.revision !== revision || current.status !== 'proposed')
        throw Error('Stale or invalid approval');
      if (current.requestedBy === actor.id) throw Error('Independent approval required');
      return save(key, current, {
        ...current,
        revision: revision + 1,
        status: 'approved',
        approvedBy: actor.id,
      });
    },
    async execute(actor: DeploymentActor, target: DeploymentTarget, revision: number) {
      const key = await access(actor, 'execute', target);
      const current = await read(key);
      if (current.revision !== revision || current.status !== 'approved' || !current.approvedBy)
        throw Error('Current approval required');
      const workload = scopedWorkload(target, current.workload);
      await provider.validate(copy(target), copy(workload));
      const applying = await save(key, current, {
        ...current,
        revision: revision + 1,
        status: 'applying',
        executedBy: actor.id,
        operationId: key + ':' + (revision + 1),
      });
      try {
        await provider.apply(copy(target), copy(workload), applying.operationId!);
        if (!(await provider.matches(copy(target), copy(workload))))
          throw Error('Desired workload not observed');
      } catch {
        return save(key, applying, {
          ...applying,
          revision: applying.revision + 1,
          status: 'uncertain',
        });
      }
      return save(key, applying, {
        ...applying,
        revision: applying.revision + 1,
        status: 'deployed',
        previousDeployed: applying.lastDeployed,
        lastDeployed: workload,
      });
    },
    async inspect(actor: DeploymentActor, target: DeploymentTarget) {
      const key = await access(actor, 'inspect', target);
      const current = await read(key);
      const drifted =
        current.status === 'deployed'
          ? !(await provider.matches(copy(target), scopedWorkload(target, current.workload)))
          : undefined;
      return { record: copy(current), drifted };
    },
    async cancel(actor: DeploymentActor, target: DeploymentTarget, revision: number) {
      const key = await access(actor, 'propose', target);
      const current = await read(key);
      if (
        current.revision !== revision ||
        !['proposed', 'approved'].includes(current.status) ||
        current.requestedBy !== actor.id
      )
        throw Error('Only the requester can cancel an unapplied proposal');
      return save(key, current, {
        ...current,
        revision: revision + 1,
        status: 'cancelled',
        cancelledBy: actor.id,
      });
    },
    async recoverInterrupted(actor: DeploymentActor, target: DeploymentTarget, revision: number) {
      const key = await access(actor, 'recover', target);
      const current = await read(key);
      if (
        current.revision !== revision ||
        current.status !== 'applying' ||
        !current.operationId ||
        !fence ||
        !(await fence(copy(target), current.operationId))
      )
        throw Error('Verified worker fencing required');
      return save(key, current, {
        ...current,
        revision: revision + 1,
        status: 'uncertain',
        recoveredBy: actor.id,
      });
    },
    async reconcile(actor: DeploymentActor, target: DeploymentTarget, revision: number) {
      const key = await access(actor, 'recover', target);
      const current = await read(key);
      // An in-flight operation must be fenced externally before a host marks it uncertain.
      if (current.revision !== revision || current.status !== 'uncertain')
        throw Error('Only uncertain deployments can be reconciled');
      const workload = scopedWorkload(target, current.workload);
      if (!(await provider.matches(copy(target), copy(workload))))
        throw Error('Manual recovery required; desired workload not observed');
      return save(key, current, {
        ...current,
        revision: revision + 1,
        status: 'deployed',
        previousDeployed: current.lastDeployed,
        lastDeployed: workload,
        recoveredBy: actor.id,
      });
    },
    async proposeRemediation(actor: DeploymentActor, target: DeploymentTarget, revision: number) {
      const key = await access(actor, 'propose', target);
      const current = await read(key);
      if (current.revision !== revision || current.status !== 'deployed')
        throw Error('Current deployed revision required');
      const workload = scopedWorkload(target, current.workload);
      if (await provider.matches(copy(target), copy(workload))) throw Error('No drift observed');
      return save(key, current, proposal(target, workload, actor, current));
    },
    async recoverPrevious(actor: DeploymentActor, target: DeploymentTarget, revision: number) {
      const key = await access(actor, 'recover', target);
      const current = await read(key);
      if (current.revision !== revision || current.status !== 'uncertain' || !current.lastDeployed)
        throw Error('No previous deployment available for recovery');
      const workload = scopedWorkload(target, current.lastDeployed);
      if (!(await provider.matches(copy(target), copy(workload))))
        throw Error('Previous workload not observed; manual recovery required');
      return save(key, current, {
        ...current,
        revision: revision + 1,
        workload,
        status: 'deployed',
        recoveredBy: actor.id,
      });
    },
    async proposeRollback(actor: DeploymentActor, target: DeploymentTarget, revision: number) {
      const key = await access(actor, 'recover', target);
      const current = await read(key);
      if (
        current.revision !== revision ||
        current.status !== 'deployed' ||
        !current.previousDeployed
      )
        throw Error('No eligible rollback');
      await access(actor, 'propose', target);
      return save(
        key,
        current,
        proposal(target, scopedWorkload(target, current.previousDeployed), actor, current),
      );
    },
    preview(target: DeploymentTarget, input: unknown) {
      deploymentKey(target);
      return createWorkloadPlan(scopedWorkload(target, input));
    },
  };
}

/** Test adapter only. Never use for a multi-process or production controller. */
export function createMemoryDeploymentStore(): DeploymentStore {
  const records = new Map<string, DeploymentRecord>();
  return {
    async get(key) {
      const record = records.get(key);
      return record && copy(record);
    },
    async compareAndSwap(key, expected, next) {
      if (records.get(key)?.revision !== expected) return false;
      records.set(key, copy(next));
      return true;
    },
  };
}
