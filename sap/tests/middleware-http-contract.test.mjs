import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createHmac } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';
import ts from 'typescript';
import { BusinessEntitlements } from '../server/modules/siza/entitlements.ts';
import { transactionRunner } from '../server/db/transaction.ts';

const source = fileURLToPath(new URL('../../packages/middleware/src/', import.meta.url));
test('SAP standalone shares the exact signed webhook core; duplicate entitlement event has one business effect', async () => {
  assert.equal(
    readFileSync(join(source, 'reliability/signed-webhook-core.ts'), 'utf8'),
    readFileSync(
      new URL('../server/app/generated/signed-webhook-core.ts', import.meta.url),
      'utf8',
    ),
  );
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
  // SAP installs Express 4 independently via npm ci; compile the actual workspace sources
  // into a temporary ESM fixture, no cross-workspace runtime dependency or lockfile changes.
  const dir = mkdtempSync(join(tmpdir(), 'sap-mw-http-'));
  let server;
  try {
    const compile = (from, to) => {
      mkdirSync(to, { recursive: true });
      for (const entry of readdirSync(from, { withFileTypes: true })) {
        const input = join(from, entry.name);
        if (entry.isDirectory()) compile(input, join(to, entry.name));
        else if (entry.name.endsWith('.ts'))
          writeFileSync(
            join(to, entry.name.replace(/\.ts$/, '.js')),
            ts.transpileModule(readFileSync(input, 'utf8'), {
              compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
            }).outputText,
          );
      }
    };
    compile(source, dir);
    writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
    const m = await import(pathToFileURL(join(dir, 'index.js')).href),
      events = [];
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
    rmSync(dir, { recursive: true, force: true });
  }
});
