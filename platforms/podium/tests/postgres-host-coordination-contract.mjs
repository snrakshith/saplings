import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migratePostgres } from '../dist/server/persistence/postgres/postgres-repository.js';
import {
  postgresWorkerLeases,
  postgresIngressBudget,
  runFencedDatabaseTick,
} from '../dist/server/persistence/postgres/postgres-host-coordination.js';
export async function runHostCoordinationContract(pool, secondPool) {
  await migratePostgres(pool);
  const scope = 'fixture-' + randomUUID(),
    a = postgresWorkerLeases(pool),
    b = postgresWorkerLeases(secondPool);
  try {
    const claims = await Promise.all([
      a.acquire(scope, 'worker-a', 60000),
      b.acquire(scope, 'worker-b', 60000),
    ]);
    const first = claims.find(Boolean);
    assert.equal(claims.filter(Boolean).length, 1);
    await a.fencedTransaction(first, async (c) => {
      assert.equal((await c.query('SELECT 1 AS ok')).rows[0].ok, 1);
    });
    assert.equal(await b.acquire(scope, 'worker-c', 60000), null);
    assert.equal(await a.renew(first, 60000), true);
    assert.equal(await b.release(first), true);
    const next = await b.acquire(scope, 'worker-c', 60000);
    assert.equal(BigInt(next.fence), BigInt(first.fence) + 1n);
    assert.equal(await a.renew(first, 60000), false);
    assert.equal(await a.release(first), false);
    await assert.rejects(
      a.fencedTransaction(first, async () => {}),
      /Current worker fence/,
    );
    await b.release(next);
    const tick = await runFencedDatabaseTick(pool, scope, 'tick-worker', 60000, async (c) => {
      return (await c.query('SELECT 1 AS ok')).rows[0].ok;
    });
    assert.equal(tick.ran, true);
    assert.equal(tick.result, 1);
    const budgetA = postgresIngressBudget(pool, scope, 3),
      budgetB = postgresIngressBudget(secondPool, scope, 3);
    // Avoid a minute-boundary flake by checking the DB window before/after; retry fresh scope if needed.
    const window = async () =>
      String(
        (await pool.query('SELECT floor(extract(epoch FROM clock_timestamp())/60)::bigint AS w'))
          .rows[0].w,
      );
    const before = await window(),
      responses = await Promise.all([budgetA(), budgetB(), budgetA(), budgetB(), budgetA()]);
    assert.equal(
      await window(),
      before,
      'Acceptance crossed the budget window; rerun disposable contract',
    );
    assert.equal(responses.filter((r) => r.allowed).length, 3);
    assert.ok(responses.every((r) => r.retryAfter > 0));
    await assert.rejects(postgresIngressBudget(secondPool, scope, 4)(), /unavailable/);
  } finally {
    await pool.query('DELETE FROM console_pg_ingress_budget WHERE scope=$1', [scope]);
    await pool.query('DELETE FROM console_pg_worker_leases WHERE scope=$1', [scope]);
  }
}
