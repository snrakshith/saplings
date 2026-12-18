import assert from 'node:assert/strict';
import { test } from 'vitest';
import express from 'express';
import { once } from 'node:events';
import * as m from '../dist/index.js';

async function http(configure, work) {
  const app = express();
  app.use(m.requestContext());
  configure(app);
  app.use(m.errorHandler());
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    await work((path, init) => fetch(base + path, init));
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

test('API contract version default, selection, lifecycle, unknown and ambiguous versions', async () => {
  const version = m.selectApiVersion(
    [
      { version: '1.0.0', deprecatedAt: '2020-01-01T00:00:00Z', sunsetAt: '2021-01-01T00:00:00Z' },
      { version: '2.0.0', deprecatedAt: '2030-01-01T00:00:00Z', sunsetAt: '2031-01-01T00:00:00Z' },
      { version: '3.0.0' },
    ],
    '3.0.0',
  );
  assert.throws(() => m.selectApiVersion([{ version: '1.0.0' }], '2.0.0'));
  await http(
    (app) => app.get('/', version, (req, res) => res.json(m.getApiVersion(req))),
    async (request) => {
      let r = await request('/');
      assert.equal((await r.json()).version, '3.0.0');
      assert.match(r.headers.get('vary'), /X-API-Version/i);
      r = await request('/', { headers: { 'x-api-version': '2.0.0' } });
      assert.equal(r.status, 200);
      assert.equal(r.headers.get('deprecation'), '@1893456000');
      assert.equal(r.headers.get('sunset'), 'Wed, 01 Jan 2031 00:00:00 GMT');
      assert.equal((await request('/', { headers: { 'x-api-version': '1.0.0' } })).status, 410);
      assert.equal((await request('/', { headers: { 'x-api-version': '4.0.0' } })).status, 406);
      assert.equal(
        (
          await request('/', {
            headers: [
              ['x-api-version', '2.0.0'],
              ['x-api-version', '3.0.0'],
            ],
          })
        ).status,
        406,
      );
    },
  );
});

test('opaque cursor and bounded limit; typed response metadata; malformed and repeated inputs denied', async () => {
  await http(
    (app) =>
      app.get('/', m.pageInput({ maxLimit: 50 }), (req, res) =>
        m.sendPage(res, { items: [1], nextCursor: 'opaque_token' }, m.getPageInput(req)),
      ),
    async (request) => {
      const r = await request('/?limit=2&cursor=tenant-cursor');
      assert.equal(r.status, 200);
      assert.deepEqual((await r.json()).data, {
        items: [1],
        page: { limit: 2, nextCursor: 'opaque_token', hasMore: true },
      });
      for (const q of [
        'limit=0',
        'limit=51',
        'limit=2&limit=3',
        'cursor=x&cursor=y',
        'cursor=%20',
        'limit=1.5',
      ])
        assert.equal((await request('/?' + q)).status, 400, q);
      assert.deepEqual(m.parsePageInput({ cursor: 'opaque' }), { limit: 25, cursor: 'opaque' });
    },
  );
});

test('locale negotiation respects weighted explicit preferences, exclusions and fallback', async () => {
  await http(
    (app) =>
      app.get('/', m.negotiateLocale(['en', 'fr', 'hi-IN'], 'en'), (req, res) =>
        res.json({ locale: m.getLocale(req) }),
      ),
    async (request) => {
      for (const [header, expected] of [
        ['fr;q=0.9,en;q=0.5', 'fr'],
        ['hi-IN', 'hi-IN'],
        ['fr-CA', 'fr'],
        ['en;q=0,*;q=0.5', 'fr'],
        ['de', 'en'],
        ['*;q=0,fr-CA;q=1', 'fr'],
      ]) {
        const r = await request('/', { headers: { 'accept-language': header } });
        assert.equal(r.headers.get('content-language'), expected, header);
        assert.equal((await r.json()).locale, expected);
      }
      assert.equal((await request('/', { headers: { 'accept-language': '*;q=0' } })).status, 406);
      assert.equal((await request('/', { headers: { 'accept-language': 'en;q=2' } })).status, 400);
    },
  );
});

test('declarative route contract projects existing OpenAPI metadata and detects method/path drift', async () => {
  const route = {
    method: 'GET',
    path: '/records/:id',
    operationId: 'records.get',
    operation: { responses: { 200: { description: 'Found' } }, security: [{ bearerAuth: [] }] },
  };
  const openapi = {
    '/records/{id}': { get: { ...route.operation, operationId: route.operationId } },
  };
  m.assertRouteContractParity([route], openapi);
  assert.throws(() => m.assertRouteContractParity([route], {}), /drift/);
  assert.throws(
    () => m.routeOpenApiPaths([route, { ...route, path: '/records/:other', operationId: 'other' }]),
    /Duplicate/,
  );
  await http(
    (app) =>
      app.get('/records/:id', m.declaredRoute(route), (req, res) =>
        res.json({ route: m.getRequestRoute(req) }),
      ),
    async (request) => {
      assert.equal((await (await request('/records/private')).json()).route, '/records/:id');
    },
  );
});

const identity = m.authenticate({
  bearer: (token) => ({ tenantId: token, userId: 'actor', permissions: ['billing:meter'] }),
});
test('guard adapters fail closed and do not accept forged principal or tenant', async () => {
  let calls = 0;
  const port = {
    hasEntitlement: async (ctx, key) => {
      calls++;
      assert.deepEqual(ctx.permissions, ['billing:meter']);
      return ctx.tenantId === 'a' && key === 'export';
    },
  };
  await http(
    (app) => {
      app.get(
        '/forged',
        (req, _res, next) => {
          req.sapling = { tenantId: 'a', userId: 'actor' };
          next();
        },
        m.requireEntitlement(port, 'export'),
        (_req, res) => res.end(),
      );
      app.get(
        '/guard',
        identity,
        m.requireEntitlement(port, 'export'),
        m.requireFeatureFlag(
          { evaluate: async (ctx) => ({ enabled: ctx.tenantId === 'a' }) },
          'flag',
        ),
        (_req, res) => res.end(),
      );
      app.get(
        '/flag',
        identity,
        m.requireFeatureFlag({ evaluate: async () => ({ enabled: false }) }, 'flag'),
        (_req, res) => res.end(),
      );
      app.get(
        '/down',
        identity,
        m.requireEntitlement(
          {
            hasEntitlement: async () => {
              throw Error('secret');
            },
          },
          'export',
        ),
        (_req, res) => res.end(),
      );
      app.get(
        '/plan',
        identity,
        m.requireSubscriptionEntitlement(
          {
            subscriptionEntitlement: async (ctx, sub) => ({
              allowed: ctx.tenantId === 'a' && sub === 'owned',
            }),
          },
          'export',
          async (ctx) => (ctx.tenantId === 'a' ? 'owned' : undefined),
        ),
        (_req, res) => res.end(),
      );
    },
    async (request) => {
      assert.equal((await request('/forged')).status, 401);
      assert.equal(calls, 0);
      const get = (path, tenant = 'a') =>
        request(path, { headers: { authorization: 'Bearer ' + tenant } });
      assert.equal((await get('/guard')).status, 200);
      assert.equal((await get('/guard', 'b')).status, 403);
      assert.equal((await (await get('/flag')).json()).error.code, 'FEATURE_DISABLED');
      assert.equal((await get('/plan')).status, 200);
      assert.equal((await get('/plan', 'b')).status, 403);
      const r = await get('/down');
      assert.equal(r.status, 503);
      assert.doesNotMatch(await r.text(), /secret/);
    },
  );
});

test('quota admission delegates atomic event identity; retry reuses debit key and isolates tenant', async () => {
  const ledger = new Map(),
    totals = new Map();
  const port = {
    meter: async (ctx, metric, qty, period, event) => {
      const k = ctx.tenantId + ':' + event,
        previous = ledger.get(k);
      if (previous) return { ...previous, replayed: true };
      const quantity = (totals.get(ctx.tenantId) ?? 0) + qty;
      if (quantity > 2) throw Object.assign(new Error('quota'), { code: 'QUOTA_EXCEEDED' });
      const receipt = { metric, period, quantity, limit: 2 };
      ledger.set(k, receipt);
      totals.set(ctx.tenantId, quantity);
      return receipt;
    },
  };
  await http(
    (app) =>
      app.post(
        '/',
        identity,
        m.meterQuota(port, { metric: 'requests', operation: 'export', quantity: 2 }),
        (req, res) => res.json(m.getMeterReceipt(req)),
      ),
    async (request) => {
      const send = (tenant, key) =>
        request('/', {
          method: 'POST',
          headers: {
            authorization: 'Bearer ' + tenant,
            ...(key ? { 'idempotency-key': key } : {}),
          },
        });
      const replies = await Promise.all([send('a', 'same'), send('a', 'same')]);
      assert.deepEqual(
        replies.map((r) => r.status),
        [200, 200],
      );
      assert.equal(
        (await Promise.all(replies.map((r) => r.json()))).filter((r) => r.replayed).length,
        1,
      );
      assert.equal(totals.get('a'), 2);
      assert.equal((await send('a', 'new')).status, 429);
      assert.equal((await send('b', 'same')).status, 200);
      assert.equal((await send('b')).status, 400);
    },
  );
});

test('explicit direct ingress discards only named legacy hints after singleton validation', async () => {
  const app = express();
  app.use(m.requestContext(), (req, res, next) => {
    const host = '127.0.0.1:' + req.socket.localPort;
    return m.trustedIngress({
      allowedHosts: [host],
      discardUntrustedHeaders: ['x-tenant-id', 'x-forwarded-for'],
    })(req, res, next);
  });
  app.get('/', (req, res) =>
    res.json({ ip: m.getIngressContext(req).clientIP, headers: req.headers, raw: req.rawHeaders }),
  );
  app.use(m.errorHandler());
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  try {
    const response = await fetch(url, {
      headers: { 'x-tenant-id': 'forged', 'x-forwarded-for': '8.8.8.8' },
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.ip, '127.0.0.1');
    assert.equal(result.headers['x-tenant-id'], undefined);
    assert.equal(result.headers['x-forwarded-for'], undefined);
    assert.ok(!result.raw.includes('forged') && !result.raw.includes('8.8.8.8'));
    assert.equal((await fetch(url, { headers: { 'x-actor-id': 'forged' } })).status, 400);
    assert.throws(() =>
      m.trustedIngress({
        allowedHosts: ['127.0.0.1'],
        trustedProxies: ['127.0.0.1'],
        discardUntrustedHeaders: ['x-forwarded-for'],
      }),
    );
    assert.throws(() =>
      m.trustedIngress({ allowedHosts: ['127.0.0.1'], discardUntrustedHeaders: ['authorization'] }),
    );
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
