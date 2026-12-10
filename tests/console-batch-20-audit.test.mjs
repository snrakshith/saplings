import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'vitest';
import { consoleSchema } from '../platforms/podium/src/server/schema.ts';
import {
  auditDelivery,
  mockAuditSink,
  httpsAuditSink,
} from '../platforms/podium/src/server/audit-delivery.ts';

test('append-only audit delivery retries failure and lost acknowledgement without duplicate evidence', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(consoleSchema);
    const put = db.prepare(
      "INSERT INTO console_audit(at,actor,method,action,request_id,status) VALUES ('fixture','actor','POST','project.create','request-1',?)",
    );
    put.run(null);
    put.run(201);
    const mock = mockAuditSink();
    const first = auditDelivery(db, mock.sink, 'fixture');
    mock.failNext('before');
    await assert.rejects(first.flush());
    assert.equal(mock.events.size, 0);
    mock.failNext('after');
    await assert.rejects(first.flush());
    assert.equal(mock.events.size, 1);
    const restarted = auditDelivery(db, mock.sink, 'fixture');
    assert.equal(await restarted.flush(), 2);
    assert.equal(mock.events.size, 2);
    assert.equal(await restarted.flush(), 0);
    assert.throws(() => db.exec('DELETE FROM console_audit'));
  } finally {
    db.close();
  }
});
test('audit transport requires HTTPS and sends fixed idempotency key without redirects', async () => {
  assert.throws(() => httpsAuditSink('http://example.invalid', 'fixture'));
  let request;
  const sink = httpsAuditSink(
    'https://audit.example.invalid/events',
    'fixture',
    async (url, options) => {
      request = { url, options };
      return new Response(null, { status: 204 });
    },
  );
  await sink.append('fixture:intent', { id: 1 });
  assert.equal(request.options.redirect, 'error');
  assert.equal(request.options.headers['idempotency-key'], 'fixture:intent');
});
