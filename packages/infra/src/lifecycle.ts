import type {
  DeploymentTarget,
  DeploymentAction,
  DeploymentActor,
  DeploymentAuthorization,
  DeploymentProvider,
  DeploymentRecord,
  DeploymentStore,
} from '@saplings/types/infra';
export type {
  DeploymentTarget,
  DeploymentAction,
  DeploymentActor,
  DeploymentAuthorization,
  DeploymentProvider,
  DeploymentStatus,
  DeploymentRecord,
  DeploymentStore,
} from '@saplings/types/infra';

import { createWorkloadPlan, validateWorkload, type WorkloadInput } from './workload.js';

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
  fence?: (target: DeploymentTarget, operationId: string, workerId?: string) => Promise<boolean>,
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

  async function verifyBinding(current: DeploymentRecord) {
    const identity = await provider.bindingIdentity?.(copy(current.target));
    if (identity !== current.bindingIdentity || (provider.bindingIdentity && !identity))
      throw Error('Binding changed. Cancel and submit a new proposal.');
  }

  async function proposal(
    target: DeploymentTarget,
    workload: WorkloadInput,
    actor: DeploymentActor,
    current?: DeploymentRecord,
  ): Promise<DeploymentRecord> {
    const identity = await provider.bindingIdentity?.(copy(target));
    if (provider.bindingIdentity && !identity) throw Error('Binding identity unavailable');
    const sameBinding = current?.bindingIdentity === identity;
    return {
      ...(identity && { bindingIdentity: identity }),
      target: copy(target),
      revision: (current?.revision ?? 0) + 1,
      status: 'proposed',
      workload: copy(workload),
      lastDeployed: sameBinding ? current?.lastDeployed : undefined,
      previousDeployed: sameBinding ? current?.previousDeployed : undefined,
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
      return save(key, current, await proposal(target, workload, actor, current));
    },
    async approve(actor: DeploymentActor, target: DeploymentTarget, revision: number) {
      const key = await access(actor, 'approve', target);
      const current = await read(key);
      if (current.revision !== revision || current.status !== 'proposed')
        throw Error('Stale or invalid approval');
      await verifyBinding(current);
      if (current.requestedBy === actor.id) throw Error('Independent approval required');
      return save(key, current, {
        ...current,
        revision: revision + 1,
        status: 'approved',
        approvedBy: actor.id,
      });
    },
    async execute(
      actor: DeploymentActor,
      target: DeploymentTarget,
      revision: number,
      workerId?: string,
    ) {
      const key = await access(actor, 'execute', target);
      const current = await read(key);
      if (current.revision !== revision || current.status !== 'approved' || !current.approvedBy)
        throw Error('Current approval required');
      const workload = scopedWorkload(target, current.workload);
      await verifyBinding(current);
      await provider.validate(copy(target), copy(workload));
      const applying = await save(key, current, {
        ...current,
        revision: revision + 1,
        status: 'applying',
        executedBy: actor.id,
        ...(workerId && { workerId }),
        operationId: key + ':' + (revision + 1),
      });
      try {
        await provider.apply(
          copy(target),
          copy(workload),
          applying.operationId!,
          applying.bindingIdentity,
        );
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
      const active = current.status === 'deployed' ? current.workload : current.lastDeployed;
      let drifted: boolean | undefined;
      if (active && current.status !== 'applying' && current.status !== 'uncertain') {
        await verifyBinding(current);
        drifted = !(await provider.matches(copy(target), scopedWorkload(target, active)));
      }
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
        !(await fence(copy(target), current.operationId, current.workerId))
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
      await verifyBinding(current);
      if (!(await provider.matches(copy(target), copy(workload)))) {
        if (!current.lastDeployed && (await provider.absent?.(copy(target)))) {
          return save(key, current, {
            ...current,
            revision: revision + 1,
            status: 'cancelled',
            recoveredBy: actor.id,
          });
        }
        throw Error('Manual recovery required; desired workload not observed');
      }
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
      await verifyBinding(current);
      if (await provider.matches(copy(target), copy(workload))) throw Error('No drift observed');
      return save(key, current, await proposal(target, workload, actor, current));
    },
    async recoverPrevious(actor: DeploymentActor, target: DeploymentTarget, revision: number) {
      const key = await access(actor, 'recover', target);
      const current = await read(key);
      if (current.revision !== revision || current.status !== 'uncertain' || !current.lastDeployed)
        throw Error('No previous deployment available for recovery');
      await verifyBinding(current);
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
      await verifyBinding(current);
      await access(actor, 'propose', target);
      return save(
        key,
        current,
        await proposal(target, scopedWorkload(target, current.previousDeployed), actor, current),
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
