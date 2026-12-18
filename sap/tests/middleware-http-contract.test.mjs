import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createHmac } from 'node:crypto';
import express from 'express';
import * as m from '../server/app/generated/middleware/dist/index.js';
import { BusinessEntitlements } from '../server/modules/siza/entitlements.ts';
import { transactionRunner } from '../server/db/transaction.ts';

test('SAP standalone compiled middleware shares signed webhook core; duplicate entitlement event has one business effect', async () => {
  assert.equal(typeof m.verifySignedWebhook, 'function');
  const rows = new Map();
  let writes = 0;
  const db = {
    client: {
      startSession() {
        return { withTransaction: (work) => work(), endSession: async () => {} };
      },
    },
    collection(name) {
      const values = rows.get(name) ?? [];
      rows.set(name, values);
      const find = (filter) =>
        values.find((v) => Object.entries(filter).every(([k, x]) => v[k] === x));
      return {
        findOne: async (filter, opts) => {
          assert.ok(opts.session);
          return find(filter) ?? null;
        },
        countDocuments: async () => values.length,
        insertOne: async (value, opts) => {
          assert.ok(opts.session);
          values.push(value);
        },
        replaceOne: async (filter, value, opts) => {
          assert.ok(opts.session);
          const prior = find(filter);
          if (prior) values.splice(values.indexOf(prior), 1);
          values.push(value);
          writes++;
        },
      };
    },
  };
  const entitlements = new BusinessEntitlements(db),
    tx = transactionRunner(db);
  const actor = { tenantId: 'tenant', userId: 'actor', role: 'owner' },
    secret = 's'.repeat(40),
    now = Date.now();
  await tx(() => entitlements.register(actor, { key: 'team', version: 1, capabilities: [] }));
  const envelope = (event, timestamp = now) => {
    const body = JSON.stringify(event);
    return {
      body,
      timestamp,
      signature: createHmac('sha256', secret)
        .update(timestamp + '.' + body)
        .digest('hex'),
    };
  };
  const event = {
    eventId: 'event-1',
    tenantId: 'tenant',
    revision: 1,
    planKey: 'team',
    planVersion: 1,
    state: 'active',
  };
  const signed = envelope(event);
  const sync = (raw) => tx(() => entitlements.sync(actor, raw, secret, now));
  await assert.rejects(() => sync({ ...signed, body: signed.body + ' ' }), {
    code: 'invalid_entitlement_signature',
  });
  await assert.rejects(() => sync(envelope(event, now - 300001)), {
    code: 'invalid_entitlement_signature',
  });
  assert.equal((await sync(signed)).replayed, false);
  assert.equal((await sync(signed)).replayed, true);
  await assert.rejects(() => sync(envelope({ ...event, state: 'suspended' })), {
    code: 'entitlement_event_conflict',
  });
  assert.equal(writes, 1);
  assert.equal(rows.get('sap_siza_entitlement_receipts').length, 1);
});
test('actual SAP Express runtime mounts current middleware response and async error contracts', async () => {
  let server;
  const events = [];
  try {
    const app = express();
    app.use(m.requestContext(), m.requestLifecycle({ onComplete: (event) => events.push(event) }));
    app.get(
      '/resource/:id',
      m.requestRoute('/resource/:id'),
      m.asyncHandler(async () => {
        throw new m.HttpError('FORBIDDEN', 'Access denied', 403);
      }),
    );
    app.all('/resource/:id', m.methodNotAllowed('GET'));
    app.get('/ok', (_req, res) => m.sendSuccess(res, { ok: true }));
    app.use(m.notFound(), m.errorHandler());
    server = createServer(app);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    const denied = await fetch(base + '/resource/secret?token=secret');
    assert.equal(denied.status, 403);
    assert.equal((await denied.json()).correlationId, denied.headers.get('x-request-id'));
    assert.equal((await fetch(base + '/resource/secret', { method: 'PATCH' })).status, 405);
    assert.equal((await fetch(base + '/missing')).status, 404);
    assert.deepEqual((await (await fetch(base + '/ok')).json()).data, { ok: true });
    assert.equal(events[0].route, '/resource/:id');
    assert.doesNotMatch(JSON.stringify(events), /secret/);
  } finally {
    if (server) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  }
});

test('SAP native adapters share ingress, JSON limits and preserve the legacy error envelope', async () => {
  const { requestContext, ingress, sapRateLimit, boundedJson } =
    await import('../server/app/middleware.ts');
  const { errorHandler } = await import('../server/app/errors.ts');
  const app = express();
  app.use(requestContext, ingress, sapRateLimit(new m.MemoryRateLimitStore(), 'fixture', 5));
  app.post('/attachment', boundedJson(360 * 1024), boundedJson(256 * 1024), (req, res) =>
    res.json({ length: req.body.data.length }),
  );
  app.post('/ordinary', boundedJson(256 * 1024), (req, res) => res.json(req.body));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const forged = await fetch(base + '/ordinary', {
      method: 'POST',
      headers: { 'x-tenant-id': 'forged' },
    });
    assert.equal(forged.status, 400);
    assert.deepEqual(await forged.json(), {
      error: 'invalid_request',
      requestId: forged.headers.get('x-request-id'),
    });
    const send = (path, body) =>
      fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    const valid = JSON.stringify({ data: 'x'.repeat(300 * 1024) });
    assert.equal((await send('/ordinary', valid)).status, 413);
    const attachment = await send('/attachment', valid);
    assert.equal(attachment.status, 200);
    assert.equal((await attachment.json()).length, 300 * 1024);
    assert.equal((await send('/ordinary', '{"__proto__":{}}')).status, 400);
    assert.equal((await send('/ordinary', '{"ok":true}')).status, 200);
    assert.equal((await send('/ordinary', '{"ok":true}')).status, 200);
    const limited = await send('/ordinary', '{"ok":true}');
    assert.equal(limited.status, 429);
    assert.equal((await limited.json()).error, 'rate_limited');
    assert.ok(limited.headers.get('retry-after'));
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
