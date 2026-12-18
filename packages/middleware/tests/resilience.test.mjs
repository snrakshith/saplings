import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { once, getEventListeners } from 'node:events';
import {
  requestContext,
  getRequestContext,
  requestDeadline,
  requestTimeout,
  getRequestDeadline,
  rateLimit,
  MemoryRateLimitStore,
  concurrencyLimit,
  policyBudget,
  PolicyBudgetError,
  authenticate,
  getVerifiedPrincipal,
  adoptVerifiedIdentity,
  requireActiveTenant,
  requireTenantMatch,
  authorizeResource,
  requireGatewayAssertion,
  csrfProtection,
  browserSecurity,
  trustedIngress,
  captureRawBody,
  parseJsonBody,
  composeMiddleware,
  errorHandler,
} from '@saplings/middleware';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const deferred = () => {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
};
async function until(predicate) {
  for (let i = 0; i < 300; i++) {
    if (predicate()) return;
    await sleep(5);
  }
  assert.fail('Condition not reached');
}
async function serverFor(handler, run) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  try {
    await run('http://127.0.0.1:' + port, port);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}
function serve(steps, handler = (_req, res) => res.end('ok')) {
  const composed = composeMiddleware(...steps);
  return (req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    composed(req, res, (error) => {
      if (error) return errorHandler()(error, req, res, () => res.destroy());
      Promise.resolve(handler(req, res)).catch((err) =>
        errorHandler()(err, req, res, () => res.destroy()),
      );
    });
  };
}
async function code(result, status, expected) {
  assert.equal(result.status, status);
  assert.equal((await result.json()).error.code, expected);
  assert.equal(result.headers.get('cache-control'), 'no-store');
}
const policy = (store, scope = 'route', overrides = {}) =>
  rateLimit({
    store,
    namespace: 'test-api',
    route: 'projects.list',
    scope,
    maxRequests: 2,
    windowMs: 30_000,
    ...overrides,
  });
const identity = (req, _res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (token) {
    const [tenantId, userId] = token.split('.');
    adoptVerifiedIdentity(req, { tenantId, userId });
  }
  next();
};
const auth = (tenant, user) => ({ authorization: 'Bearer ' + tenant + '.' + user });

test('atomic rate limits: two middleware instances share counters, 429 metadata and stable declared route namespace', async () => {
  const store = new MemoryRateLimitStore();
  const seen = [];
  const a = policy(store, 'route', { onDecision: (event) => seen.push(event) });
  const b = policy(store, 'route', { onDecision: (event) => seen.push(event) });
  let runs = 0;
  const handler = (_req, res) => {
    runs++;
    res.end('ok');
  };
  await serverFor(serve([a], handler), async (first) => {
    await serverFor(serve([b], handler), async (second) => {
      const results = await Promise.all([
        fetch(first + '/a?secret=1'),
        fetch(second + '/b?secret=2'),
        fetch(first + '/c'),
      ]);
      assert.equal(results.filter((r) => r.status === 200).length, 2);
      const limited = results.find((r) => r.status === 429);
      assert.ok(Number(limited.headers.get('retry-after')) > 0);
      assert.equal(limited.headers.get('ratelimit-limit'), '2');
      assert.equal(limited.headers.get('ratelimit-remaining'), '0');
      await code(limited, 429, 'RATE_LIMITED');
      assert.equal(runs, 2);
    });
  });
  assert.equal(seen.filter((e) => e.outcome === 'limited').length, 1);
  assert.ok(seen.every((event) => !JSON.stringify(event).includes('secret')));
});

test('rate limit principal and tenant scopes are distinct, and mutable identity does not grant a key', async () => {
  const store = new MemoryRateLimitStore();
  const principal = policy(store, 'principal', { maxRequests: 1 });
  const tenant = policy(store, 'tenant', { maxRequests: 1 });
  const chain = serve([identity, principal]);
  await serverFor(chain, async (base) => {
    const forged = await fetch(base, {
      headers: { 'x-tenant-id': 'forged', 'x-user-id': 'forged' },
    });
    await code(forged, 401, 'UNAUTHENTICATED');
    assert.equal((await fetch(base, { headers: auth('tenant-a', 'actor-a') })).status, 200);
    await code(await fetch(base, { headers: auth('tenant-a', 'actor-a') }), 429, 'RATE_LIMITED');
    assert.equal((await fetch(base, { headers: auth('tenant-b', 'actor-a') })).status, 200);
    assert.equal((await fetch(base, { headers: auth('tenant-a', 'actor-b') })).status, 200);
  });
  await serverFor(serve([identity, tenant]), async (base) => {
    assert.equal((await fetch(base, { headers: auth('tenant-a', 'actor-a') })).status, 200);
    await code(await fetch(base, { headers: auth('tenant-a', 'actor-b') }), 429, 'RATE_LIMITED');
    assert.equal((await fetch(base, { headers: auth('tenant-b', 'actor-b') })).status, 200);
  });
});

test('anonymous IP policy requires verified ingress and cannot trust forged forwarding', async () => {
  let dispatch;
  await serverFor(
    (req, res) => dispatch(req, res),
    async (base, port) => {
      const limit = policy(new MemoryRateLimitStore(), 'ip', { maxRequests: 1 });
      dispatch = serve([limit]);
      await code(await fetch(base), 400, 'INGRESS_REQUIRED');
      dispatch = serve([trustedIngress({ allowedHosts: ['127.0.0.1:' + port] }), limit]);
      await code(
        await fetch(base, { headers: { 'x-forwarded-for': '198.51.100.3' } }),
        400,
        'UNTRUSTED_PROXY',
      );
      assert.equal((await fetch(base)).status, 200);
      await code(await fetch(base + '/different'), 429, 'RATE_LIMITED');
    },
  );
});

test('memory rate store bounds capacity, refuses eviction of active keys and expires windows', async () => {
  const store = new MemoryRateLimitStore(1);
  assert.equal((await store.increment('key-a', 25)).count, 1);
  const [a, b] = await Promise.all([store.increment('key-a', 25), store.increment('key-a', 25)]);
  assert.deepEqual([a.count, b.count], [2, 3]);
  await assert.rejects(store.increment('key-b', 25), /capacity/);
  await sleep(35);
  assert.equal((await store.increment('key-b', 25)).count, 1);
  assert.throws(
    () => policy(store, 'principal', { failureMode: 'public-read' }),
    /Invalid rate policy/,
  );
  assert.throws(() => policy(store, 'route', { maxRequests: 0 }), /Invalid rate maximum/);
  assert.throws(() => policy(store, 'route', { namespace: undefined }), /Invalid rate policy/);
});

test('rate store errors and deadlines fail closed; explicitly public GET can bypass only without credentials', async () => {
  let calls = 0;
  let signal;
  const events = [];
  const store = {
    increment(_key, _window, provided) {
      calls++;
      signal = provided;
      return new Promise(() => {});
    },
  };
  await serverFor(
    serve([
      policy(store, 'route', { timeoutMs: 15, onPolicyEvent: (event) => events.push(event) }),
    ]),
    async (base) => {
      await code(await fetch(base), 503, 'RATE_STORE_UNAVAILABLE');
      assert.equal(signal.aborted, true);
      assert.equal(calls, 1);
      assert.equal(events[0].outcome, 'timeout');
    },
  );
  const bad = {
    async increment() {
      throw new Error('private datastore address');
    },
  };
  await serverFor(serve([policy(bad, 'route', { failureMode: 'public-read' })]), async (base) => {
    assert.equal((await fetch(base)).status, 200);
    await code(await fetch(base, { method: 'POST' }), 503, 'RATE_STORE_UNAVAILABLE');
    await code(
      await fetch(base, { headers: { authorization: 'Bearer token' } }),
      503,
      'RATE_STORE_UNAVAILABLE',
    );
    await code(await fetch(base, { headers: { cookie: 'sid=x' } }), 503, 'RATE_STORE_UNAVAILABLE');
  });
  await serverFor(
    serve([
      policy({
        async increment() {
          return { count: NaN, resetAt: Infinity };
        },
      }),
    ]),
    async (base) => {
      await code(await fetch(base), 503, 'RATE_STORE_UNAVAILABLE');
    },
  );
});

test('deadline propagates original budget, cleans listeners on success and does not abort completed requests', async () => {
  const observed = [];
  await serverFor(
    serve([requestContext(), requestDeadline(500), requestTimeout(5_000)], (req, res) => {
      const deadline = getRequestDeadline(req);
      assert.equal(req.saplingSignal, deadline.signal);
      assert.ok(deadline.remainingMs() <= 500);
      assert.ok(deadline.deadlineAt <= Date.now() + 500);
      observed.push({ req, res, deadline });
      res.end('ok');
    }),
    async (base) => {
      const results = await Promise.all(Array.from({ length: 24 }, () => fetch(base)));
      assert.ok(results.every((r) => r.status === 200));
      await sleep(550);
      assert.equal(observed.length, 24);
      for (const { req, res, deadline } of observed) {
        assert.equal(deadline.signal.aborted, false);
        assert.equal(getEventListeners(deadline.signal, 'abort').length, 0);
        assert.equal(
          req.listeners('aborted').some((fn) => fn.name === 'disconnected'),
          false,
        );
        assert.equal(
          res.listeners('finish').some((fn) => fn.name === 'finish'),
          false,
        );
      }
    },
  );
});

test('deadline cancels slow request body and preserves request id; no late parsing or handler', async () => {
  let observed;
  let ran = 0;
  await serverFor(
    serve(
      [
        requestContext(),
        requestDeadline(40),
        (req, _res, next) => {
          observed = req;
          next();
        },
        captureRawBody({ maxBytes: 1024, timeoutMs: 5000 }),
        parseJsonBody(),
      ],
      (_req, res) => {
        ran++;
        res.end('ok');
      },
    ),
    async (_base, port) => {
      const received = await new Promise((resolve, reject) => {
        const client = httpRequest(
          {
            hostname: '127.0.0.1',
            port,
            method: 'POST',
            headers: { 'content-type': 'application/json' },
          },
          (res) => {
            const parts = [];
            res.on('data', (chunk) => parts.push(chunk));
            res.on('end', () =>
              resolve({
                status: res.statusCode,
                headers: res.headers,
                body: JSON.parse(Buffer.concat(parts).toString()),
              }),
            );
          },
        );
        client.on('error', reject);
        client.write('{"name":');
      });
      assert.equal(received.status, 504);
      assert.equal(received.body.error.code, 'REQUEST_TIMEOUT');
      assert.equal(received.body.correlationId, received.headers['x-request-id']);
      assert.equal(observed.saplingSignal.aborted, true);
      assert.equal(ran, 0);
      await until(() => observed.listenerCount('data') === 0);
    },
  );
});

test('client disconnect aborts the deadline without firing the route again', async () => {
  const started = deferred();
  let signal;
  await serverFor(
    serve([requestDeadline(5_000)], (req) => {
      signal = req.saplingSignal;
      started.resolve();
    }),
    async (base) => {
      const controller = new AbortController();
      const pending = fetch(base, { signal: controller.signal }).catch(() => undefined);
      await started.promise;
      controller.abort();
      await pending;
      await until(() => signal.aborted);
      assert.match(String(signal.reason), /disconnect/);
    },
  );
});

test('admission limits global and verified tenant concurrency; asynchronous queue preserves originating ALS', async () => {
  const events = [];
  const releaseA = deferred();
  const startA = deferred();
  const releaseB = deferred();
  const startB = deferred();
  const ran = [];
  const admission = concurrencyLimit({
    maxConcurrent: 2,
    maxPerTenant: 1,
    maxQueued: 1,
    queueTimeoutMs: 2000,
    onDecision: (e) => events.push(e),
  });
  await serverFor(
    serve([requestContext(), requestDeadline(5_000), identity, admission], async (req, res) => {
      const principal = getVerifiedPrincipal(req);
      assert.equal(getRequestContext().requestId, getRequestContext(req).requestId);
      assert.equal(getRequestContext().tenantId, principal.tenantId);
      ran.push(principal.userId);
      if (principal.userId === 'one') {
        startA.resolve();
        await releaseA.promise;
      }
      if (principal.userId === 'three') {
        startB.resolve();
        await releaseB.promise;
      }
      res.end(principal.userId);
    }),
    async (base) => {
      const one = fetch(base, { headers: auth('tenant-a', 'one') });
      await startA.promise;
      const two = fetch(base, { headers: auth('tenant-a', 'two') });
      await until(() => events.some((e) => e.outcome === 'queued'));
      const three = fetch(base, { headers: auth('tenant-b', 'three') });
      await startB.promise;
      try {
        const shed = await fetch(base, { headers: auth('tenant-a', 'four') });
        assert.equal(shed.headers.get('retry-after'), '1');
        await code(shed, 503, 'CONCURRENCY_LIMIT');
        assert.deepEqual(ran, ['one', 'three']);
      } finally {
        releaseA.resolve();
        releaseB.resolve();
      }
      assert.deepEqual(await Promise.all([one, two, three].map(async (r) => (await r).text())), [
        'one',
        'two',
        'three',
      ]);
      await until(() => events.filter((e) => e.outcome === 'released').length === 3);
      assert.ok(events.every((e) => e.active >= 0 && e.active <= 2 && e.queued <= 1));
      assert.equal(events.at(-1).active, 0);
    },
  );
});

test('queue cancellation, expiry and failed handlers release exactly once and do not execute queued work', async () => {
  const events = [];
  const gate = deferred(),
    started = deferred();
  let calls = 0;
  const admission = concurrencyLimit({
    maxConcurrent: 1,
    maxQueued: 2,
    queueTimeoutMs: 400,
    onDecision: (e) => events.push(e),
  });
  await serverFor(
    serve([requestDeadline(5000), admission], async (req, res) => {
      calls++;
      if (req.url === '/hold') {
        started.resolve();
        await gate.promise;
      }
      if (req.url === '/fail') throw new Error('private');
      res.end('ok');
    }),
    async (base) => {
      const hold = fetch(base + '/hold');
      await started.promise;
      try {
        const controller = new AbortController();
        const abandoned = fetch(base + '/cancel', { signal: controller.signal }).catch(
          () => undefined,
        );
        await until(() => events.some((e) => e.outcome === 'queued'));
        controller.abort();
        await abandoned;
        await until(() => events.some((e) => e.outcome === 'cancelled'));
        await code(await fetch(base + '/expire'), 503, 'ADMISSION_TIMEOUT');
        assert.equal(calls, 1);
      } finally {
        gate.resolve();
      }
      assert.equal((await hold).status, 200);
      await code(await fetch(base + '/fail'), 500, 'INTERNAL_ERROR');
      assert.equal((await fetch(base + '/subsequent')).status, 200);
      await until(() => events.filter((e) => e.outcome === 'released').length === 3);
      assert.equal(events.at(-1).active, 0);
      assert.equal(events.at(-1).queued, 0);
    },
  );
});

test('policy budgets propagate cancellation, do not retry, and ignore late fulfillment or rejection', async () => {
  const observations = [];
  let calls = 0;
  const run = policyBudget({ timeoutMs: 12, onPolicyEvent: (event) => observations.push(event) });
  const parent = new AbortController();
  const result = run({ saplingSignal: parent.signal }, 'fixture', async (signal) => {
    calls++;
    assert.equal(signal.aborted, false);
    await sleep(30);
    assert.equal(signal.aborted, true);
    throw new Error('late rejection');
  });
  await assert.rejects(
    result,
    (err) => err instanceof PolicyBudgetError && err.outcome === 'timeout',
  );
  assert.equal(getEventListeners(parent.signal, 'abort').length, 0);
  await sleep(40);
  assert.equal(calls, 1);
  assert.equal(observations.length, 1);
  parent.abort();
  await assert.rejects(
    run({ saplingSignal: parent.signal }, 'fixture', () => {
      calls++;
    }),
    /cancelled/,
  );
  assert.equal(calls, 1);
});

test('authentication, tenant/resource, gateway and browser policies cannot hang or authorize after timeout', async () => {
  const slow = () => new Promise(() => {});
  let calls = 0;
  let signal;
  const authenticated = authenticate({
    bearer: (_token, _req, s) => {
      signal = s;
      return slow();
    },
    timeoutMs: 15,
  });
  const dispatches = [
    {
      steps: [authenticated],
      headers: { authorization: 'Bearer token' },
      status: 503,
      error: 'AUTH_PROVIDER_UNAVAILABLE',
    },
    {
      steps: [identity, requireActiveTenant(slow, { timeoutMs: 15 })],
      headers: auth('tenant-a', 'actor'),
      status: 503,
      error: 'POLICY_UNAVAILABLE',
    },
    {
      steps: [identity, requireTenantMatch(slow, { timeoutMs: 15 })],
      headers: auth('tenant-a', 'actor'),
      status: 503,
      error: 'POLICY_UNAVAILABLE',
    },
    {
      steps: [identity, authorizeResource(slow, () => true, { timeoutMs: 15 })],
      headers: auth('tenant-a', 'actor'),
      status: 503,
      error: 'POLICY_UNAVAILABLE',
    },
    {
      steps: [
        requireGatewayAssertion({ verify: slow, rawBody: () => new Uint8Array(), timeoutMs: 15 }),
      ],
      headers: { 'x-sapling-assertion': 'token' },
      status: 503,
      error: 'GATEWAY_VERIFIER_UNAVAILABLE',
    },
    {
      steps: [
        csrfProtection({
          trustedOrigins: ['https://ui.example.test'],
          sessionCookieName: 'sid',
          verify: slow,
          timeoutMs: 15,
        }),
      ],
      headers: {
        cookie: 'sid=valid',
        origin: 'https://ui.example.test',
        'x-csrf-token': 'a'.repeat(32),
      },
      method: 'POST',
      status: 503,
      error: 'CSRF_UNAVAILABLE',
    },
    {
      steps: [
        browserSecurity({
          allowedOrigins: ['https://ui.example.test'],
          allowedMethods: ['GET'],
          preflight: () => {},
          timeoutMs: 15,
        }),
      ],
      headers: { origin: 'https://ui.example.test' },
      status: 503,
      error: 'SECURITY_POLICY_UNAVAILABLE',
    },
  ];
  for (const fixture of dispatches) {
    await serverFor(
      serve(fixture.steps, (_req, res) => {
        calls++;
        res.end('unexpected');
      }),
      async (base) => {
        await code(
          await fetch(base, { headers: fixture.headers, method: fixture.method ?? 'GET' }),
          fixture.status,
          fixture.error,
        );
      },
    );
  }
  assert.equal(signal.aborted, true);
  assert.equal(calls, 0);
});

test('standalone raw body parser timeout rejects unfinished chunked input before the handler', async () => {
  let calls = 0;
  await serverFor(
    serve([captureRawBody({ maxBytes: 256, timeoutMs: 25 }), parseJsonBody()], (_req, res) => {
      calls++;
      res.end('unexpected');
    }),
    async (_base, port) => {
      const result = await new Promise((resolve, reject) => {
        const client = httpRequest(
          {
            hostname: '127.0.0.1',
            port,
            method: 'POST',
            headers: { 'content-type': 'application/json' },
          },
          (res) => {
            const parts = [];
            res.on('data', (c) => parts.push(c));
            res.on('end', () =>
              resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(parts)) }),
            );
          },
        );
        client.on('error', reject);
        client.write('{');
      });
      assert.equal(result.status, 408);
      assert.equal(result.body.error.code, 'BODY_TIMEOUT');
      assert.equal(calls, 0);
    },
  );
});

test('MW03 trusted proxy normalizes equivalent IPv6 and mapped IPv4 addresses to one rate key', async () => {
  let dispatch;
  await serverFor(
    (req, res) => dispatch(req, res),
    async (base, port) => {
      dispatch = serve([
        trustedIngress({ allowedHosts: ['127.0.0.1:' + port], trustedProxies: ['::FFFF:7f00:1'] }),
        policy(new MemoryRateLimitStore(), 'ip', { maxRequests: 1 }),
      ]);
      assert.equal(
        (await fetch(base, { headers: { 'x-forwarded-for': '2001:0DB8:0:0:0:0:0:1' } })).status,
        200,
      );
      await code(
        await fetch(base, { headers: { 'x-forwarded-for': '2001:db8::1' } }),
        429,
        'RATE_LIMITED',
      );
      assert.equal(
        (await fetch(base, { headers: { 'x-forwarded-for': '::ffff:192.0.2.10' } })).status,
        200,
      );
      await code(
        await fetch(base, { headers: { 'x-forwarded-for': '192.0.2.10' } }),
        429,
        'RATE_LIMITED',
      );
    },
  );
});
