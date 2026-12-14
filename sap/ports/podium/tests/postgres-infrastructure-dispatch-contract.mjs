import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  createPostgresDeploymentStore,
  deploymentStateMigration,
  deploymentDispatchMigration,
  withPostgresDeploymentDispatch,
  deploymentKey,
  validateWorkload,
} from '../../packages/infra/dist/index.js';
/** Run against two pools connected to the same disposable PostgreSQL DB. */
export async function runInfrastructureDispatchContract(pool, secondPool) {
  await pool.query(deploymentStateMigration);
  await pool.query(deploymentDispatchMigration);
  const target = {
      project: 'test-' + randomUUID(),
      environment: 'staging',
      namespace: 'test',
      name: 'api',
    },
    key = deploymentKey(target);
  const workload = validateWorkload({
    name: 'api',
    namespace: 'test',
    environment: 'staging',
    image: 'registry.example/api@sha256:' + 'a'.repeat(64),
    port: 3000,
    healthPath: '/health',
  });
  const store = createPostgresDeploymentStore(pool),
    op = key + ':1';
  let release,
    started,
    applies = 0;
  const gate = new Promise((r) => (release = r)),
    entered = new Promise((r) => (started = r));
  const base = {
    async validate() {},
    async matches() {
      return false;
    },
    async apply() {
      applies++;
      started();
      await gate;
    },
  };
  const a = withPostgresDeploymentDispatch(pool, base),
    b = withPostgresDeploymentDispatch(secondPool, base);
  try {
    assert.equal(
      await store.compareAndSwap(key, undefined, {
        target,
        revision: 1,
        status: 'applying',
        workload,
        operationId: op,
        requestedBy: 'author',
      }),
      true,
    );
    const pending = a.apply(target, workload, op);
    try {
      await Promise.race([
        entered,
        pending.then(() => {
          throw Error('Dispatch did not enter');
        }),
      ]);
      await assert.rejects(b.apply(target, workload, op), /uncertain/);
    } finally {
      release();
      await pending;
    }
    await b.apply(target, workload, op);
    assert.equal(applies, 1);
    await assert.rejects(b.apply(target, { ...workload, port: 8080 }, op), /denied/);
    const op2 = key + ':2';
    assert.equal(
      await store.compareAndSwap(key, 1, {
        target,
        revision: 2,
        status: 'applying',
        workload,
        operationId: op2,
        requestedBy: 'author',
      }),
      true,
    );
    const failing = withPostgresDeploymentDispatch(pool, {
      ...base,
      async apply() {
        applies++;
        throw Error('lost reply');
      },
    });
    await assert.rejects(failing.apply(target, workload, op2), /lost reply/);
    await assert.rejects(b.apply(target, workload, op2), /uncertain/);
    assert.equal(applies, 2);
  } finally {
    await pool.query('DELETE FROM saplings_infra_dispatches WHERE target_key=$1', [key]);
    await pool.query('DELETE FROM saplings_infra_deployment_history WHERE target_key=$1', [key]);
    await pool.query('DELETE FROM saplings_infra_deployments WHERE target_key=$1', [key]);
  }
}
