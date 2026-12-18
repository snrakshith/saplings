import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import {
  adoptVerifiedIdentity,
  canonicalIdempotencyJson,
  durableIdempotentJson,
  MemoryIdempotencyStore,
  reservationClaim,
  requestContext,
  requestLifecycle,
  requestRoute,
  instrumentRequest,
  composeMiddleware,
  captureRawBody,
  parseJsonBody,
  signedWebhook,
  getVerifiedWebhook,
  dispatchVerifiedWebhook,
  singletonHeader,
  errorHandler,
  terminalErrorHandler,
  asyncHandler,
  notFound,
  methodNotAllowed,
  sendSuccess,
  sendNoContent,
  normalizeHttpError,
} from '@saplings/middleware';
import { TenantIdempotencyStore } from '../../sdk/dist/http/http-idempotency.js';
import { SQLiteStore } from '../../adapters/dist/database/sqlite.js';

async function server(handler, run) {
  const s = createServer(handler);
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  try {
    await run('http://127.0.0.1:' + s.address().port);
  } finally {
    s.closeAllConnections();
    await new Promise((resolve) => s.close(resolve));
  }
}
const native =
  (...stack) =>
  (req, res) =>
    composeMiddleware(...stack)(req, res, (error) =>
      terminalErrorHandler()(error ?? new Error('Unmatched'), req, res, () => {}),
    );
const post = (url, data, key = 'one', actor = 'actor', tenant = 'tenant') =>
  fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-fixture-actor': actor,
      'x-fixture-tenant': tenant,
    },
    body: JSON.stringify(data),
  });
const auth = (req, _res, next) => {
  adoptVerifiedIdentity(req, {
    tenantId: req.headers['x-fixture-tenant'],
    userId: req.headers['x-fixture-actor'],
  });
  next();
};
const jsonParser = [captureRawBody({ maxBytes: 65536 }), parseJsonBody()];
const pause = () => {
  let resume;
  const promise = new Promise((resolve) => {
    resume = resolve;
  });
  return { promise, resume };
};

test('canonical JSON rejects ambiguous input and bounds depth, values and bytes', () => {
  assert.equal(
    canonicalIdempotencyJson({ z: 1, a: [2, { b: true, a: null }] }),
    '{"a":[2,{"a":null,"b":true}],"z":1}',
  );
  for (const value of [
    undefined,
    NaN,
    new Date(),
    {
      get a() {
        throw new Error('getter');
      },
    },
    JSON.parse('{"__proto__":1}'),
    Array(2),
  ])
    assert.throws(() => canonicalIdempotencyJson(value));
  const circular = {};
  circular.self = circular;
  assert.throws(() => canonicalIdempotencyJson(circular));
  assert.throws(() => canonicalIdempotencyJson('€'.repeat(20), 32));
  assert.throws(() => canonicalIdempotencyJson(Array.from({ length: 40 }).reduce((x) => [x], 0)));
});
test('owned reservations never steal pending, reject wrong owner and expire completed only', async () => {
  const store = new MemoryIdempotencyStore();
  const r = {
    key: 'a'.repeat(64),
    fingerprint: 'b'.repeat(64),
    owner: randomUUID(),
    retentionMs: 1000,
  };
  assert.equal((await store.reserve(r)).state, 'new');
  assert.equal((await store.reserve({ ...r, owner: randomUUID() })).state, 'pending');
  assert.equal(
    reservationClaim(await store.inspect(r.key), r.fingerprint, Date.now() + 1e9).state,
    'pending',
  );
  const result = { fingerprint: r.fingerprint, status: 201, body: { ok: true } };
  await assert.rejects(() => store.commit({ ...r, owner: randomUUID() }, result));
  await assert.rejects(() => store.complete(r.key, result));
  await store.reconcile(r, result);
  await store.reconcile(r, result);
  await assert.rejects(() => store.reconcile(r, { ...result, body: { ok: false } }));
  assert.equal((await store.reserve(r)).state, 'complete');
  assert.equal(
    reservationClaim(await store.inspect(r.key), 'c'.repeat(64), Date.now() + 5000).state,
    'new',
  );
});
test('two SQLite replicas: canonical replay, isolation, conflict and durable business receipt reconciliation', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'mw-idempotency-'));
  const a = new SQLiteStore(join(folder, 'db.sqlite')),
    b = new SQLiteStore(join(folder, 'db.sqlite'));
  let calls = 0,
    last,
    failCompletion = false;
  const entered = pause(),
    release = pause();
  const make = (db) =>
    native(
      requestContext(),
      auth,
      ...jsonParser,
      durableIdempotentJson(
        (req) => {
          const adapter = new TenantIdempotencyStore(db, req.sapling.tenantId);
          if (failCompletion)
            adapter.commit = async () => {
              throw new Error('transport lost');
            };
          return adapter;
        },
        'orders.create',
        async (req, r) => {
          const n = ++calls;
          last = r;
          const value = { status: 201, body: { n } };
          await db.transaction(req.sapling.tenantId, async (tx) => {
            await tx.put(req.sapling.tenantId, 'business-receipts', {
              id: r.key,
              owner: r.owner,
              fingerprint: r.fingerprint,
              retentionMs: r.retentionMs,
              ...value,
            });
          });
          if (n === 1) {
            entered.resume();
            await release.promise;
          }
          return value;
        },
      ),
    );
  try {
    await server(make(a), async (first) =>
      server(make(b), async (second) => {
        const pending = post(first + '/orders', { b: 2, a: 1 });
        await entered.promise;
        assert.equal((await post(second + '/orders', { a: 1, b: 2 })).status, 409);
        release.resume();
        assert.equal((await pending).status, 201);
        assert.deepEqual(await (await post(second + '/orders', { a: 1, b: 2 })).json(), { n: 1 });
        assert.equal((await post(second + '/orders', { a: 2, b: 2 })).status, 409);
        assert.equal((await post(second + '/other', { a: 1, b: 2 })).status, 409);
        assert.deepEqual(
          await (await post(second + '/orders', { a: 1, b: 2 }, 'one', 'other')).json(),
          { n: 2 },
        );
        assert.deepEqual(
          await (await post(second + '/orders', { a: 1, b: 2 }, 'one', 'actor', 'other')).json(),
          { n: 3 },
        );
        failCompletion = true;
        assert.equal((await post(first + '/orders', { a: 4 }, 'ambiguous')).status, 503);
        failCompletion = false;
        assert.equal((await post(second + '/orders', { a: 4 }, 'ambiguous')).status, 409);
        const adapter = new TenantIdempotencyStore(b, 'tenant');
        const receipt = await b.get('tenant', 'business-receipts', last.key);
        assert.equal(receipt.owner, last.owner);
        await adapter.reconcile(last, {
          fingerprint: receipt.fingerprint,
          status: receipt.status,
          body: receipt.body,
        });
        assert.deepEqual(await (await post(second + '/orders', { a: 4 }, 'ambiguous')).json(), {
          n: 4,
        });
        assert.equal(calls, 4);
        assert.equal(await adapter.pruneCompleted(last.key), false);
        const complete = await adapter.inspect(last.key);
        await b.put('tenant', 'http-idempotency', {
          ...complete,
          id: last.key,
          completedAt: new Date(0).toISOString(),
        });
        assert.equal(await adapter.pruneCompleted(last.key), true);
        assert.equal(await adapter.inspect(last.key), undefined);
      }),
    );
  } finally {
    await a.close();
    await b.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
test('signed webhook HTTP verifies exact bytes before atomic receipt and rejects stale, tampered and oversized events', async () => {
  const now = Date.now(),
    secret = 'fixture-key',
    receipts = new Map();
  let effects = 0;
  const sign = (body, ts) =>
    createHmac('sha256', secret)
      .update(ts + '.')
      .update(body)
      .digest('hex');
  const policy = signedWebhook({
    maxBytes: 64,
    maxAgeMs: 1000,
    maxFutureMs: 50,
    timestamp: (req) => Number(singletonHeader(req, 'x-timestamp')),
    verify: (bytes, req) =>
      sign(bytes, singletonHeader(req, 'x-timestamp')) === singletonHeader(req, 'x-signature'),
  });
  await server(
    native(
      policy,
      asyncHandler(async (req, res) => {
        const verified = getVerifiedWebhook(req);
        const { id } = JSON.parse(Buffer.from(verified.bytes).toString('utf8'));
        const result = await dispatchVerifiedWebhook(
          verified,
          'tenant',
          id,
          async (receipt, work) => {
            const prior = receipts.get(receipt.eventId);
            if (prior) {
              if (prior.fingerprint !== receipt.fingerprint)
                throw Object.assign(new Error('conflict'), { status: 409 });
              return prior.result;
            }
            // Fixture only: synchronous effect before awaiting; real consumers own a DB transaction.
            const result = await work();
            receipts.set(receipt.eventId, { ...receipt, result });
            return result;
          },
          async () => ({ effects: ++effects }),
        );
        sendSuccess(res, result);
      }),
    ),
    async (url) => {
      const send = (body, ts = String(now), proof = sign(body, ts)) =>
        fetch(url, { method: 'POST', headers: { 'x-timestamp': ts, 'x-signature': proof }, body });
      const body = '{"id":"one", "value":1}';
      assert.equal((await send(body, String(now - 5000))).status, 401);
      assert.equal((await send(body, String(now), '0'.repeat(64))).status, 401);
      assert.equal((await send('x'.repeat(65))).status, 413);
      assert.equal((await send(body)).status, 200);
      assert.equal((await send(body)).status, 200);
      assert.equal((await send('{"id":"one","value":2}')).status, 409);
      assert.equal(effects, 1);
    },
  );
});
test('native and Express real HTTP lifecycle, safe error mapping, method handling and async rejection', async () => {
  const events = [];
  let spans = 0;
  const instrumentation = instrumentRequest((_req, res, next) => {
    spans++;
    res.setHeader('X-Trace-Id', 'a'.repeat(32));
    next();
  });
  const app = express();
  app.use(
    requestContext(),
    requestLifecycle({ onComplete: (event) => events.push(event) }),
    instrumentation,
    instrumentation,
  );
  app.get(
    '/users/:id',
    requestRoute('/users/:id'),
    asyncHandler(async () => {
      throw Object.assign(new Error('secret-token'), { code: 'FORBIDDEN' });
    }),
  );
  app.get('/empty', (_req, res) => sendNoContent(res));
  app.all('/users/:id', methodNotAllowed('GET'));
  app.get(
    '/partial',
    asyncHandler(async (_req, res) => {
      res.write('partial');
      throw new Error('late');
    }),
  );
  app.use(notFound(), errorHandler());
  await server(app, async (url) => {
    const denied = await fetch(url + '/users/private?token=secret', {
      headers: { authorization: 'Bearer secret' },
    });
    assert.equal(denied.status, 403);
    const payload = await denied.json();
    assert.equal(payload.error.code, 'FORBIDDEN');
    assert.equal(payload.correlationId, denied.headers.get('x-request-id'));
    assert.equal((await fetch(url + '/empty')).status, 204);
    const method = await fetch(url + '/users/private', { method: 'POST' });
    assert.equal(method.status, 405);
    assert.equal(method.headers.get('allow'), 'GET');
    assert.equal((await fetch(url + '/nope')).status, 404);
    const disconnected = new Promise((resolve) => {
      const incoming = request(url + '/partial', (res) => {
        res.on('data', () => {});
        res.on('aborted', resolve);
        res.on('error', resolve);
      });
      incoming.on('error', resolve);
      incoming.end();
    });
    await disconnected;
  });
  assert.equal(spans, 5);
  assert.equal(events.length, 5);
  assert.equal(events[0].route, '/users/:id');
  assert.equal(events[0].traceId, 'a'.repeat(32));
  assert.equal(events.at(-1).status, 499);
  assert.doesNotMatch(JSON.stringify(events), /secret|private|Bearer/);
  assert.equal(
    normalizeHttpError({ type: 'entity.parse.failed', body: 'secret' }).error.code,
    'INVALID_BODY',
  );
  assert.equal(normalizeHttpError({ code: 'LIMIT_FILE_SIZE', message: 'secret' }).status, 413);
  assert.equal(normalizeHttpError(new Error('secret')).error.message, 'Unexpected error');
  assert.equal(
    normalizeHttpError({
      get code() {
        throw new Error('secret');
      },
    }).status,
    500,
  );
  assert.throws(() => requestRoute('/users?token=secret'));
  await server(native(requestContext(), notFound()), async (url) =>
    assert.equal((await fetch(url)).status, 404),
  );
});
