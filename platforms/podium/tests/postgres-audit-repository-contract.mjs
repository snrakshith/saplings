import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migratePostgres } from '../dist/server/persistence/postgres/postgres-repository.js';
import { postgresAuditRepository } from '../dist/server/persistence/postgres/postgres-audit-repository.js';
import { durableAuditDelivery, mockAuditSink } from '../dist/server/audit-delivery.js';
export async function runAuditRepositoryContract(pool, secondPool) {
  await migratePostgres(pool);
  const a = postgresAuditRepository(pool),
    b = postgresAuditRepository(secondPool),
    actor = 'fixture-' + randomUUID(),
    requestId = randomUUID();
  const e = {
    actor,
    method: 'POST',
    action: 'fixture.audit',
    project: null,
    tenant: null,
    environment: null,
    requestId,
    status: null,
  };
  await a.appendConsoleAudit(e);
  await b.appendConsoleAudit({ ...e, status: 200 });
  const records = await a.consoleAudit({ actor });
  assert.equal(records.length, 2);
  assert.equal((await a.consoleAudit({ requestId, status: 'intent' })).length, 1);
  assert.equal(
    (await b.consoleAudit({ requestId, action: 'fixture.audit', status: 200 })).length,
    1,
  );
  assert.equal((await a.consoleAudit({ requestId, status: 404 })).length, 0);
  assert.equal(records[0].id, records[1].id + 1);
  await assert.rejects(
    pool.query('UPDATE console_pg_audit SET actor=$2 WHERE id=$1', [records[0].id, 'tampered']),
    /append-only/,
  );
  await assert.rejects(
    pool.query('DELETE FROM console_pg_audit WHERE id=$1', [records[0].id]),
    /append-only/,
  );
  const destination = 'audit-' + randomUUID(),
    fixture = mockAuditSink(),
    deliveryA = durableAuditDelivery(a, fixture.sink, destination),
    deliveryB = durableAuditDelivery(b, fixture.sink, destination);
  fixture.failNext('after');
  await assert.rejects(deliveryA.flush(), /acknowledgement lost/);
  assert.equal(await b.checkpoint(destination), 0);
  await Promise.all([deliveryA.flush(), deliveryB.flush()]);
  const last = await b.checkpoint(destination);
  assert.ok(last > 0);
  assert.ok(fixture.events.has(requestId + ':intent'));
  assert.ok(fixture.events.has(requestId + ':outcome'));
  // Audit history remains in disposable DB; do not disable immutable triggers.
}
