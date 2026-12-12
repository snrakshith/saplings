import { test } from 'vitest';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import {
  createInfrastructureOperations,
  hostInfrastructureOperations,
} from '../../dist/server/infrastructure/infrastructure-operations.js';
import { createConsoleApp } from '../../dist/server/app.js';
import { ConsoleStore } from '../../dist/server/store.js';
import {
  fixtureTime,
  fixtureTarget,
  fixtureActor,
  fixtureBinding,
  fixtureCorrelation,
  secretSentinel,
  createBatch27Fixture,
} from './infrastructure-batch27.mjs';
const viewer = { id: 'viewer-a', role: 'viewer' };
const window = {
  from: new Date(fixtureTime - 3600000).toISOString(),
  to: new Date(fixtureTime).toISOString(),
};
function setup() {
  const f = createBatch27Fixture();
  const operations = createInfrastructureOperations(
    [fixtureBinding],
    f.transport,
    () => fixtureTime,
  );
  const run = (action, parameters = {}, actor = fixtureActor, target = fixtureTarget) =>
    operations(actor, target, action, parameters);
  return { f, run, operations };
}
const clean = (value) => assert.ok(!JSON.stringify(value).includes(secretSentinel));
test('host binding, rotation CAS, authorization, stale/unavailable evidence and redaction', async () => {
  const { f, run } = setup();
  assert.throws(() =>
    hostInfrastructureOperations(
      { endpoint: 'http://example.com', bindings: [fixtureBinding] },
      'a'.repeat(32),
    ),
  );
  assert.deepEqual(await run('secret-policy', { reference: 'runtime' }, viewer), {
    read: true,
    rotate: false,
  });
  assert.deepEqual(await run('secret-policy', { reference: 'other' }), {
    read: false,
    rotate: false,
  });
  await assert.rejects(run('rotate-secret', { reference: 'runtime', revision: 1 }, viewer), {
    status: 403,
  });
  await assert.rejects(
    run('rotate-secret', { reference: 'runtime', revision: 1, value: secretSentinel }),
    { status: 400 },
  );
  await assert.rejects(
    run('secret-evidence', { reference: 'runtime' }, fixtureActor, {
      ...fixtureTarget,
      project: 'beta',
    }),
    { status: 404 },
  );
  const result = await run('rotate-secret', { reference: 'runtime', revision: 1 });
  assert.equal(result.version, 2);
  assert.equal(result.rotatedAt, new Date(fixtureTime).toISOString());
  clean(result);
  await assert.rejects(run('rotate-secret', { reference: 'runtime', revision: 1 }), {
    status: 409,
  });
  f.stale(true);
  assert.equal((await run('secret-evidence', { reference: 'runtime' })).state, 'stale');
  f.fail(true);
  const unavailable = await run('secret-evidence', { reference: 'runtime' });
  assert.equal(unavailable.state, 'unavailable');
  clean(unavailable);
  await assert.rejects(
    run('rotate-secret', { reference: 'runtime', revision: 2 }),
    (e) => e.status === 503 && !e.message.includes(secretSentinel),
  );
});
test('bounded log pages, tenant trace denial, fixed metrics, SLO CAS, incidents, estimates', async () => {
  const { f, run } = setup();
  const a = await run('logs', { ...window, limit: '2' }),
    b = await run('logs', { ...window, limit: '2', offset: String(a.next) });
  assert.equal(a.items.length, 2);
  assert.equal(b.items.length, 2);
  assert.equal(b.next, null);
  clean([a, b]);
  await assert.rejects(run('logs', { ...window, limit: '101' }), { status: 400 });
  await assert.rejects(run('logs', { ...window, offset: ['1'] }), { status: 400 });
  await assert.rejects(run('logs', { ...window, query: secretSentinel }), { status: 400 });
  const trace = await run('trace', { correlationId: fixtureCorrelation });
  assert.equal(trace.spans.length, 4);
  clean(trace);
  f.wrongTenant(true);
  await assert.rejects(run('trace', { correlationId: fixtureCorrelation }), { status: 503 });
  f.wrongTenant(false);
  await assert.rejects(run('metrics', { ...window, metric: 'arbitrary-promql' }), { status: 400 });
  await assert.rejects(
    run('metrics', { ...window, from: '2025-01-01T00:00:00.000Z', metric: 'availability' }),
    { status: 400 },
  );
  assert.equal((await run('metrics', { ...window, metric: 'availability' })).points[0].value, 97);
  const slo = {
    metric: 'availability',
    threshold: 99.95,
    source: 'prometheus',
    windowMinutes: 60,
    revision: 0,
  };
  await assert.rejects(run('configure-slo', slo, viewer), { status: 403 });
  assert.equal((await run('configure-slo', slo)).revision, 1);
  await assert.rejects(run('configure-slo', slo), { status: 409 });
  assert.equal((await run('slo')).threshold, 99.95);
  const incident = await run('incidents', window);
  assert.deepEqual(
    incident.items.map((e) => e.code),
    ['deployment', 'service-degraded', 'service-recovered', 'rollback'],
  );
  assert.equal(new Set(incident.items.map((e) => e.correlationId)).size, 1);
  clean(incident);
  const cost = await run('cost');
  assert.equal(cost.kind, 'estimate-not-invoice');
  assert.ok(cost.unknowns.length);
  clean(cost);
});
test('HTTP role and scope fences, generic errors and request logs never expose provider secret', async () => {
  const { f, operations } = setup();
  const store = new ConsoleStore(':memory:');
  store.addProject({ id: 'alpha', name: 'Alpha' });
  store.addProject({ id: 'beta', name: 'Beta' });
  const token = 'a'.repeat(40),
    delegated = 'b'.repeat(40),
    viewerToken = 'c'.repeat(40);
  const digest = (x) => createHash('sha256').update(x).digest('hex');
  const logs = [];
  const server = createConsoleApp({
    store,
    token,
    infrastructureOperations: operations,
    log: (x) => logs.push(x),
    operators: [
      {
        id: 'operator-a',
        role: 'operator',
        projects: ['alpha'],
        environments: ['staging'],
        tokenSha256: digest(delegated),
      },
      {
        id: 'viewer-a',
        role: 'viewer',
        projects: ['alpha'],
        environments: ['staging'],
        tokenSha256: digest(viewerToken),
      },
    ],
  }).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const base = '/projects/alpha/infrastructure/staging/app/api/';
    const request = async (path, t = delegated, body) => {
      const res = await fetch('http://127.0.0.1:' + server.address().port + '/api' + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          authorization: 'Bearer ' + t,
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const data = await res.json();
      clean(data);
      return { status: res.status, data };
    };
    assert.equal((await request(base + 'secret-evidence?reference=runtime')).status, 200);
    assert.equal(
      (await request(base + 'rotate-secret', viewerToken, { reference: 'runtime', revision: 1 }))
        .status,
      403,
    );
    assert.equal(
      (await request(base.replace('alpha', 'beta') + 'trace?correlationId=' + fixtureCorrelation))
        .status,
      403,
    );
    assert.equal(
      (await request(base.replace('staging', 'production') + 'secret-evidence?reference=runtime'))
        .status,
      403,
    );
    assert.equal(
      (await request(base + 'rotate-secret', delegated, { reference: 'runtime', revision: 1 }))
        .status,
      200,
    );
    f.fail(true);
    assert.equal(
      (await request(base + 'rotate-secret', delegated, { reference: 'runtime', revision: 2 }))
        .status,
      503,
    );
    assert.equal(
      (await request(base + 'secret-evidence?reference=runtime')).data.state,
      'unavailable',
    );
    clean(logs);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});
