import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import {
  setPath,
  debounce,
  nanoid,
  date,
  storage,
  permissions,
  fp,
  iterators,
} from '@saplings/uikit/utils';
import { randomId, safeEqual, resolveWithin } from '@saplings/uikit/utils/server';
import { z, ValidationError } from '@saplings/uikit/validations/native';
import { RealtimeHub, LocalBroker, RedisBroker } from '@saplings/sdk/realtime';
import {
  createMiddleware,
  requestContext,
  requestRoute,
  getRequestContext,
  getVerifiedPrincipal,
  requireVerifiedAuth,
  browserSecurity,
  validate,
  errorHandler,
  requireAuth,
  requestTimeout,
  idempotentJson,
  MemoryIdempotencyStore,
  publicJsonCache,
  MemoryCache,
} from '@saplings/middleware';
import {
  createSapling,
  TenantIdempotencyStore,
  InMemoryStore,
  defineSaplingConfig,
} from '@saplings/sdk';
const principal = { tenantId: 'tenant-a', userId: 'user-a' };
const other = { tenantId: 'tenant-b', userId: 'user-b' };
const policy = {
  enabled: true,
  allowNoOrigin: true,
  authenticate: (req) => (req.headers.authorization === 'Bearer a' ? principal : undefined),
  authorize: (_p, c) => c === 'updates',
  heartbeatMs: 1000,
  sessionTtlMs: 10000,
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const local = async (handler, fn) => {
  const s = createServer(handler);
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  try {
    return await fn('http://127.0.0.1:' + s.address().port);
  } finally {
    s.closeAllConnections();
    await new Promise((r) => s.close(r));
  }
};
const compose = (middlewares, req, res, handler) => {
  let i = 0;
  const next = (e) => {
    if (e) {
      errorHandler()(e, req, res, () => res.destroy());
      return;
    }
    const m = middlewares[i++];
    try {
      if (m) Promise.resolve(m(req, res, next)).catch(next);
      else Promise.resolve(handler(req, res, next)).catch(next);
    } catch (e) {
      next(e);
    }
  };
  next();
};
test('original browser-safe utilities and server subpath', () => {
  assert.match(nanoid(), /^[\w-]{21}$/);
  assert.equal(nanoid(5).length, 5);
  assert.equal(randomId(4).length, 8);
  assert.equal(safeEqual('a', 'a'), true);
  assert.equal(date.toDate('2024-01-01').getUTCFullYear(), 2024);
  const m = storage.createMemoryStore({ namespace: 'a' });
  m.set('x', { a: 1 });
  assert.deepEqual(m.get('x'), { a: 1 });
  assert.deepEqual([...iterators.takeIter([1, 2, 3], 2)], [1, 2]);
  assert.deepEqual(fp.map((x) => x * 2)([1, 2]), [2, 4]);
  assert.throws(() => resolveWithin('/tmp/root', '../bad'));
});
test('original object path utility prevents prototype pollution and debounce flush preserves args', () => {
  assert.throws(() => setPath({}, '__proto__.saplingPolluted', true));
  assert.throws(() => setPath({}, 'constructor.prototype.saplingPolluted', true));
  assert.equal({}.saplingPolluted, undefined);
  assert.deepEqual(setPath({}, 'a.b', 3), { a: { b: 3 } });
  let got;
  const fn = debounce((...a) => {
    got = a;
  }, 500);
  fn('x', 3);
  fn.flush();
  assert.deepEqual(got, ['x', 3]);
  fn('y');
  fn.cancel();
  assert.deepEqual(got, ['x', 3]);
});
test('permissions deny by default and explicit deny wins', () => {
  const e = new permissions.PermissionEngine([
    { id: 'a', effect: 'allow', actions: ['read'], resources: ['doc'] },
    { id: 'd', effect: 'deny', actions: ['read'], resources: ['doc'], roles: ['blocked'] },
  ]);
  assert.equal(
    e.can({
      principal: { id: 'u', roles: ['blocked'] },
      action: 'read',
      resource: { type: 'doc' },
    }),
    false,
  );
  assert.equal(
    e.can({ principal: { id: 'u' }, action: 'write', resource: { type: 'doc' } }),
    false,
  );
});
test('validation parses nested DTOs, strips unknowns, defaults, rejects invalid paths', () => {
  const schema = z.object({
    email: z.string().trim().email(),
    count: z.coerce.number().int().positive().default(1),
    tags: z.array(z.string().min(1)),
    optional: z.string().optional(),
  });
  assert.deepEqual(schema.parse({ email: ' a@b.com ', tags: ['x'], extra: 1 }), {
    email: 'a@b.com',
    count: 1,
    tags: ['x'],
  });
  const r = schema.safeParse({ email: 'bad', count: '0', tags: [''] });
  assert.equal(r.success, false);
  assert.ok(r.error instanceof ValidationError);
  assert.deepEqual(
    r.error.issues.map((x) => x.path),
    [['email'], ['count'], ['tags', 0]],
  );
  assert.ok(r.error.flatten().fieldErrors.email);
  assert.equal(
    schema.strict().safeParse({ email: 'a@b.com', tags: [], unknown: 1 }).success,
    false,
  );
});
test('validation async refinements and transforms, unions and schema composition', async () => {
  const s = z
    .string()
    .refine(async (v) => v === 'ok')
    .transform(async (v) => v.length);
  assert.equal(await s.parseAsync('ok'), 2);
  assert.equal((await s.safeParseAsync('no')).success, false);
  assert.throws(() => s.parse('ok'), /Async schema/);
  const u = z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('a'), x: z.number() }),
    z.object({ kind: z.literal('b'), x: z.string() }),
  ]);
  assert.deepEqual(u.parse({ kind: 'b', x: 'x' }), { kind: 'b', x: 'x' });
  assert.equal(u.safeParse({ kind: 'a', x: 'x' }).success, false);
  assert.deepEqual(z.object({ a: z.string() }).partial().parse({}), {});
  assert.equal(z.union([z.number(), z.string()]).parse(2), 2);
  assert.equal(
    z
      .map(z.string(), z.number())
      .parse(new Map([['k', 2]]))
      .get('k'),
    2,
  );
});
test('validation rejects unsafe keys and bounded recursive input', () => {
  assert.equal(
    z.object({}).passthrough().safeParse(JSON.parse('{"__proto__":{"polluted":true}}')).success,
    false,
  );
  assert.equal(z.number().safeParse(Infinity).success, false);
  assert.equal(z.coerce.boolean().parse('false'), false);
  assert.equal(z.coerce.number().safeParse('').success, false);
  let recursive;
  recursive = z.lazy(() => z.object({ next: recursive.optional() }));
  const cyclic = {};
  cyclic.next = cyclic;
  assert.equal(recursive.safeParse(cyclic).success, false);
});
test('realtime isolates tenants, authorizes channels, limits and disconnects', async () => {
  const hub = new RealtimeHub({ ...policy, maxConnections: 2, maxSubscriptions: 1 });
  let a = [],
    b = [],
    closed = 0;
  const ca = hub.connect(
    principal,
    (e) => a.push(e),
    () => closed++,
  );
  const cb = hub.connect(
    other,
    (e) => b.push(e),
    () => closed++,
  );
  try {
    await ca.subscribe('updates');
    await cb.subscribe('updates');
    await assert.rejects(ca.subscribe('other'));
    assert.throws(() =>
      hub.connect(
        other,
        () => {},
        () => {},
      ),
    );
    await hub.publish(principal, 'updates', { x: 1 });
    assert.equal(a.length, 1);
    assert.equal(b.length, 0);
    await assert.rejects(hub.publish(principal, 'other', {}));
    await ca.unsubscribe('updates');
    await hub.publish(principal, 'updates', {});
    assert.equal(a.length, 1);
  } finally {
    await hub.close();
  }
  assert.equal(closed, 2);
});
test('Redis broker uses tenant-specific topics and cleans subscription via compatible injected client', async () => {
  const handlers = new Map();
  const pub = { publish: async (t, m) => handlers.get(t)?.(m) };
  const sub = {
    subscribe: async (t, f) => {
      handlers.set(t, f);
    },
    unsubscribe: async (t, f) => {
      assert.equal(handlers.get(t), f);
      handlers.delete(t);
    },
  };
  const hub = new RealtimeHub({ ...policy, broker: new RedisBroker(pub, sub) });
  let received;
  const c = hub.connect(
    principal,
    (e) => (received = e),
    () => {},
  );
  await c.subscribe('updates');
  await hub.publish(principal, 'updates', 'ok');
  assert.equal(received.data, 'ok');
  assert.match([...handlers.keys()][0], /tenant-a\/updates$/);
  await hub.close();
  assert.equal(handlers.size, 0);
});
test('actual HTTP SSE authenticated stream, origin rejection and delivery', async () => {
  const hub = new RealtimeHub(policy);
  try {
    await local(
      (req, res) => void hub.sse(req, res, 'updates'),
      async (base) => {
        assert.equal((await fetch(base)).status, 403);
        assert.equal(
          (
            await fetch(base, {
              headers: { authorization: 'Bearer a', origin: 'https://bad.example' },
            })
          ).status,
          403,
        );
        const controller = new AbortController();
        const resp = await fetch(base, {
          headers: { authorization: 'Bearer a' },
          signal: controller.signal,
        });
        assert.equal(resp.status, 200);
        assert.match(resp.headers.get('content-type'), /text\/event-stream/);
        const reader = resp.body.getReader();
        let text = new TextDecoder().decode((await reader.read()).value);
        assert.match(text, /connected/);
        await hub.publish(principal, 'updates', { hello: 'world' });
        text += new TextDecoder().decode((await reader.read()).value);
        assert.match(text, /world/);
        controller.abort();
        await reader.cancel().catch(() => {});
      },
    );
  } finally {
    await hub.close();
  }
});
test('HTTP middleware validates body, logs status without query and masks internal errors', async () => {
  const events = [];
  await local(
    (req, res) => {
      req.body = { email: 'bad' };
      compose(
        [
          ...createMiddleware({ requestLogging: true, log: (e) => events.push(e) }),
          requestRoute('/path'),
          validate({ body: z.object({ email: z.string().email() }) }),
        ],
        req,
        res,
        () => {
          throw Error('must not run');
        },
      );
    },
    async (base) => {
      const r = await fetch(base + '/path?secret=1');
      assert.equal(r.status, 422);
      assert.ok(r.headers.get('x-request-id'));
      assert.equal((await r.json()).error.code, 'VALIDATION_ERROR');
      await wait(5);
      assert.equal(events[0].path, '/path');
    },
  );
  await local(
    (req, res) =>
      compose([], req, res, () => {
        throw Error('private secret');
      }),
    async (base) => {
      const r = await fetch(base);
      assert.equal(r.status, 500);
      assert.doesNotMatch(await r.text(), /private secret/);
    },
  );
});
test('HTTP deadline aborts cooperatively and returns 504', async () => {
  let signal;
  await local(
    (req, res) =>
      compose([requestTimeout(20)], req, res, async (req) => {
        signal = req.saplingSignal;
        await wait(50);
      }),
    async (base) => {
      const r = await fetch(base);
      assert.equal(r.status, 504);
      assert.equal(signal.aborted, true);
    },
  );
});
test('idempotency replay, conflicting body and actor isolation', async () => {
  const store = new MemoryIdempotencyStore();
  let count = 0;
  const middleware = idempotentJson(store, 'create', async () => ({
    status: 201,
    body: { n: ++count },
  }));
  await local(
    (req, res) => {
      req.sapling = req.headers['x-other'] ? other : principal;
      req.body = { value: req.headers['x-value'] ?? 'a' };
      compose([requireAuth(), middleware], req, res, () => {});
    },
    async (base) => {
      const h = { 'idempotency-key': 'k' };
      const r = await fetch(base, { method: 'POST', headers: h });
      assert.deepEqual(await r.json(), { n: 1 });
      assert.deepEqual(await (await fetch(base, { method: 'POST', headers: h })).json(), { n: 1 });
      assert.equal(
        (await fetch(base, { method: 'POST', headers: { ...h, 'x-value': 'b' } })).status,
        409,
      );
      assert.deepEqual(
        await (await fetch(base, { method: 'POST', headers: { ...h, 'x-other': '1' } })).json(),
        { n: 2 },
      );
    },
  );
});
test('tenant store idempotency claims are atomic and isolated', async () => {
  const store = new InMemoryStore(),
    a = new TenantIdempotencyStore(store, 'a'),
    b = new TenantIdempotencyStore(store, 'b');
  const states = await Promise.all(Array.from({ length: 8 }, () => a.claim('k', 'f')));
  assert.equal(states.filter((x) => x.state === 'new').length, 1);
  assert.equal((await b.claim('k', 'f')).state, 'new');
  await a.complete('k', { fingerprint: 'f', status: 200, body: { ok: true } });
  assert.equal((await a.claim('k', 'f')).state, 'complete');
  assert.equal((await a.claim('k', 'different')).state, 'conflict');
});
test('cache refuses personalized traffic and serves explicit public GET', async () => {
  let count = 0;
  const cache = publicJsonCache(new MemoryCache(), 5000, async () => ({ n: ++count }));
  await local(
    (req, res) => compose([cache], req, res, () => {}),
    async (base) => {
      assert.deepEqual(await (await fetch(base)).json(), { n: 1 });
      assert.deepEqual(await (await fetch(base)).json(), { n: 1 });
      assert.equal((await fetch(base, { headers: { authorization: 'Bearer token' } })).status, 400);
    },
  );
});
test('SDK config integrates middleware/realtime with secure defaults', async () => {
  const sdk = createSapling(
    defineSaplingConfig({
      app: { id: 'test', environment: 'test' },
      middleware: { correlationId: true },
      realtime: policy,
    }),
  );
  assert.ok(sdk.realtime);
  assert.equal(sdk.httpMiddleware().length, 1);
  await sdk.closeRealtime();
  assert.throws(() =>
    createSapling({ app: { id: 'test', environment: 'test' }, realtime: { enabled: true } }),
  );
  assert.throws(
    () =>
      createSapling({
        app: { id: 'test', environment: 'production' },
        realtime: { ...policy, broker: new LocalBroker() },
      }),
    /shared broker/,
  );
});

test('SDK verified identity bridges the strict middleware ledger and request context', async () => {
  const sdk = createSapling(
    defineSaplingConfig({
      app: { id: 'test', environment: 'test' },
      security: { defender: { enabled: false } },
      hooks: {
        resolveRequestContext: (req) =>
          req.headers.authorization === 'Bearer fixture'
            ? { tenantId: 'tenant-a', actorId: 'actor-a', permissions: ['write'] }
            : undefined,
      },
    }),
  );
  await local(
    (req, res) =>
      compose([requestContext(), sdk.middleware(), requireVerifiedAuth()], req, res, () =>
        res.end(
          JSON.stringify({
            principal: getVerifiedPrincipal(req),
            context: getRequestContext(req),
            legacy: req.sapling.correlationId,
          }),
        ),
      ),
    async (base) => {
      const result = await fetch(base, { headers: { authorization: 'Bearer fixture' } });
      assert.equal(result.status, 200);
      const { principal, context, legacy } = await result.json();
      assert.equal(principal.userId, 'actor-a');
      assert.equal(principal.tenantId, 'tenant-a');
      assert.deepEqual(principal.permissions, ['write']);
      assert.equal(context.actorId, 'actor-a');
      assert.equal(legacy, result.headers.get('x-request-id'));
      assert.equal(context.requestId, legacy);
      assert.equal((await fetch(base)).status, 401);
    },
  );
  await sdk.closeRealtime();
});

test('browser policy composes with actual SDK Defender preflight', async () => {
  const sdk = createSapling(
    defineSaplingConfig({
      app: { id: 'test', environment: 'test' },
      security: { defender: { enabled: false, policy: { denyIPs: ['127.0.0.1'] } } },
    }),
  );
  await local(
    (req, res) =>
      compose(
        [
          browserSecurity({
            allowedOrigins: ['https://ui.example.test'],
            allowedMethods: ['GET'],
            preflight: sdk.defender.preflight(),
          }),
        ],
        req,
        res,
        () => res.end('not allowed'),
      ),
    async (base) => {
      const result = await fetch(base);
      assert.equal(result.status, 403);
      assert.equal(result.headers.get('cache-control'), 'no-store');
    },
  );
  await sdk.closeRealtime();
});
