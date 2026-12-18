import { test } from 'vitest';
import assert from 'node:assert/strict';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { createFetchHandler, fetchJson, readFetchJson } from '../dist/fetch/index.js';
import { createSseTransport } from '../dist/stream/index.js';
import {
  publicApiProfile,
  machineApiProfile,
  uploadProfile,
  webhookProfile,
} from '../dist/profiles/index.js';
import { adoptVerifiedIdentity, getRequestContext } from '../dist/index.js';
import {
  withHttpFixture,
  measureHttpBatch,
  assertHttpBudget,
  faultProvider,
} from '../../testing/dist/http.js';

test('Fetch adapter: bounded JSON, no-store, generated IDs, cancellation and middleware order', async () => {
  const order = [];
  const handler = createFetchHandler(
    async (req, ctx) => {
      order.push('handler');
      return fetchJson(await readFetchJson(req, ctx, 32));
    },
    [
      async (_req, _ctx, next) => {
        order.push('before');
        const result = await next();
        order.push('after');
        return result;
      },
    ],
  );
  const body = (value, headers = {}) =>
    new Request('https://example.test/', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: value,
    });
  const ok = await handler(body('{"a":1}', { 'x-request-id': 'forged' }));
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { a: 1 });
  assert.notEqual(ok.headers.get('x-request-id'), 'forged');
  assert.equal(ok.headers.get('cache-control'), 'no-store');
  assert.deepEqual(order, ['before', 'handler', 'after']);
  assert.equal((await handler(body('x'.repeat(33)))).status, 413);
  assert.equal((await handler(body('{"__proto__":1}'))).status, 400);
  assert.equal((await handler(body('{}', { 'content-type': 'text/plain' }))).status, 415);
  assert.equal((await handler(body('{}', { 'content-length': '4' }))).status, 400);
  const fault = createFetchHandler(
    async (_r, ctx) => fetchJson(await faultProvider('ok', { delayMs: 80 })(ctx.signal)),
    [],
    { timeoutMs: 10 },
  );
  assert.equal((await fault(new Request('https://example.test'))).status, 504);
  const controller = new AbortController();
  controller.abort();
  assert.equal(
    (await fault(new Request('https://example.test', { signal: controller.signal }))).status,
    499,
  );
  const twice = createFetchHandler(
    () => fetchJson('ok'),
    [
      async (_r, _c, next) => {
        await next();
        return next();
      },
    ],
  );
  assert.equal((await twice(new Request('https://example.test'))).status, 500);
  const publicHandler = createFetchHandler(
    () => new Response('ok', { headers: { 'cache-control': 'public, max-age=60' } }),
    [],
    { publicResponse: true },
  );
  assert.equal(
    (
      await publicHandler(
        new Request('https://example.test', { headers: { authorization: 'Bearer opaque' } }),
      )
    ).headers.get('cache-control'),
    'no-store',
  );
  assert.equal(
    await (await publicHandler(new Request('https://example.test', { method: 'HEAD' }))).text(),
    '',
  );
});

test('Named profiles enforce authorization and raw event order; unauthenticated upload never consumes bytes', async () => {
  const app = express(),
    calls = [];
  const pass = (name) => (_req, _res, next) => {
    calls.push(name);
    next();
  };
  const admission = rateLimit({ windowMs: 60000, limit: 100, legacyHeaders: false });
  const base = {
    boundary: pass('boundary'),
    admission,
    deadlineMs: 5000,
    handler: (_req, res) => {
      calls.push('handler');
      res.status(200).json({ ok: true });
    },
  };
  const authenticate = (req, _res, next) => {
    calls.push('auth');
    if (req.headers.authorization === 'Bearer test')
      adoptVerifiedIdentity(req, { userId: 'user', tenantId: 'tenant' });
    next();
  };
  const authorize = pass('authorize');
  app.get('/public', admission, publicApiProfile(base));
  app.post(
    '/machine',
    admission,
    machineApiProfile({ ...base, authenticate, authorize, parse: pass('parse') }),
  );
  app.post(
    '/upload',
    admission,
    uploadProfile({ ...base, authenticate, authorize, upload: pass('upload') }),
  );
  app.post(
    '/webhook',
    admission,
    webhookProfile({ ...base, rawBody: pass('raw'), verify: pass('verify'), parse: pass('parse') }),
  );
  app.use((error, _req, res, _next) =>
    res.status(error.statusCode ?? error.status ?? 500).json({ code: error.code }),
  );
  await withHttpFixture(app, async (origin) => {
    assert.equal((await fetch(origin + '/public')).status, 200);
    calls.length = 0;
    assert.equal((await fetch(origin + '/upload', { method: 'POST' })).status, 401);
    assert.deepEqual(calls, ['boundary', 'auth']);
    calls.length = 0;
    assert.equal(
      (
        await fetch(origin + '/upload', {
          method: 'POST',
          headers: { authorization: 'Bearer test' },
        })
      ).status,
      200,
    );
    assert.deepEqual(calls, ['boundary', 'auth', 'authorize', 'upload', 'handler']);
    calls.length = 0;
    assert.equal(
      (
        await fetch(origin + '/machine', {
          method: 'POST',
          headers: { authorization: 'Bearer test' },
        })
      ).status,
      200,
    );
    assert.deepEqual(calls, ['boundary', 'auth', 'parse', 'authorize', 'handler']);
    calls.length = 0;
    assert.equal((await fetch(origin + '/webhook', { method: 'POST' })).status, 200);
    assert.deepEqual(calls, ['boundary', 'raw', 'verify', 'parse', 'handler']);
  });
});

test('SSE emits framed events, no-store and exactly-once disconnect cleanup; invalid frame rejected', async () => {
  const ended = [];
  await withHttpFixture(
    (req, res) => {
      const stream = createSseTransport(req, res, {
        heartbeatMs: 20,
        maxFrameBytes: 128,
        maxBufferedBytes: 1024,
        onEnd: (reason) => ended.push(reason),
      });
      if (stream.start()) {
        assert.ok(stream.send({ id: 'e:1', data: { message: 'line\nbreak' } }));
        if (req.url === '/bad') assert.equal(stream.send({ id: '\ninvalid', data: {} }), false);
      }
    },
    async (origin) => {
      const controller = new AbortController();
      const response = await fetch(origin, { signal: controller.signal });
      assert.equal(response.headers.get('cache-control'), 'no-store, no-transform');
      const reader = response.body.getReader();
      let lines = '';
      while (!lines.includes('heartbeat')) {
        const item = await reader.read();
        assert.equal(item.done, false);
        lines += new TextDecoder().decode(item.value);
      }
      assert.match(lines, /id: e:1\nevent: message\ndata: /);
      assert.match(lines, /line\\nbreak/);
      controller.abort();
      await reader.cancel().catch(() => {});
      await fetch(origin + '/bad')
        .then((res) => res.text())
        .catch(() => {});
    },
  );
  assert.equal(ended.filter((r) => r === 'closed').length, 1);
  assert.equal(ended.filter((r) => r === 'delivery').length, 1);
});

test('Real loopback load baseline and fault-provider contract', async () => {
  const bare = await withHttpFixture(
    (_req, res) => res.end('ok'),
    async (origin) => {
      await measureHttpBatch(origin, { requests: 20, concurrency: 4 });
      return measureHttpBatch(origin, { requests: 120, concurrency: 8 });
    },
  );
  const app = express();
  app.use(
    publicApiProfile({
      boundary: (_req, _res, next) => next(),
      admission: rateLimit({ windowMs: 60000, limit: 1000 }),
      deadlineMs: 2000,
      handler: (req, res) => res.end(getRequestContext(req).requestId),
    }),
  );
  const adapted = await withHttpFixture(app, async (origin) => {
    await measureHttpBatch(origin, { requests: 20, concurrency: 4 });
    return measureHttpBatch(origin, { requests: 120, concurrency: 8 });
  });
  const budget = { maxP95Ms: Math.max(250, bare.p95Ms * 8), maxErrorRate: 0 };
  assertHttpBudget(adapted, budget);
  assert.equal(bare.errors, 0);
  console.log('MW12 local loopback baseline', JSON.stringify({ bare, adapted, budget }));
  await assert.rejects(faultProvider('ok', { fail: true })(), /Injected/);
  const cancelled = new AbortController();
  cancelled.abort();
  await assert.rejects(faultProvider('ok', { delayMs: 20 })(cancelled.signal));
});
