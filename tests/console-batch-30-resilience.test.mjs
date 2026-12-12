import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { AdapterGovernance } from '../platforms/podium/src/server/adapters/adapter-governance.ts';
const scope = { project: 'alpha', tenant: 'acme', environment: 'development' };
const editor = { id: 'author', role: 'editor', projects: ['alpha'] };
const operator = { ...editor, id: 'reviewer', role: 'operator' };
const viewer = { ...editor, role: 'viewer' };
const definition = (id, category = 'search') => ({
  id,
  category,
  package: '@saplings/adapters',
  entry: './search/example',
  status: 'implemented',
  scope: 'fixture',
  setup: { symbol: 'createExample', requiredBindings: [] },
});
function fixture(probe) {
  const db = new DatabaseSync(':memory:');
  db.exec(
    "CREATE TABLE tenants(project_id TEXT,id TEXT); INSERT INTO tenants VALUES('alpha','acme'),('alpha','other');",
  );
  let now = 10000;
  const service = new AdapterGovernance(
    db,
    [definition('primary'), definition('secondary'), definition('other', 'payments')],
    '1.0.0',
    {
      mode: 'fixture',
      async resolve() {
        return true;
      },
      probe,
    },
    () => now,
    100,
  );
  for (const id of ['primary', 'secondary', 'other']) {
    const draft = service.draft(editor, scope, id, {
      expected: 0,
      config: { version: '1.0.0', runtime: 'node', bindings: {} },
    });
    service.approve(operator, scope, id, { revision: 1, digest: draft.digest });
  }
  const config = (overrides = {}) =>
    service.configureResilience(operator, scope, 'primary', {
      revision: 1,
      expected: 0,
      retries: 0,
      backoffMs: 50,
      failureThreshold: 1,
      cooldownMs: 1000,
      secondary: null,
      ...overrides,
    });
  return { db, service, config, tick: () => (now += 1000) };
}
test('020: circuit fails fast and admits only a bounded half-open probe', async () => {
  let calls = 0,
    release,
    entered;
  const gate = new Promise((r) => (entered = r));
  const f = fixture(async () => {
    if (++calls === 1) return 'unavailable';
    entered();
    return new Promise((r) => (release = r));
  });
  try {
    f.config();
    await f.service.probe(operator, scope, 'primary', { revision: 1 });
    await assert.rejects(
      f.service.probe(operator, scope, 'primary', { revision: 1 }),
      /circuit is open/,
    );
    assert.equal(calls, 1);
    f.tick();
    const p = f.service.probe(operator, scope, 'primary', { revision: 1 });
    await gate;
    await assert.rejects(f.service.probe(operator, scope, 'primary', { revision: 1 }));
    release('healthy');
    await p;
    assert.equal(f.service.resilience(viewer, scope, 'primary').circuit, 'closed');
  } finally {
    f.db.close();
  }
});
test('021–024: policy caps, authorized read-only failover, correlation and no unauthorized failover', async () => {
  const calls = [];
  let status = 'unavailable';
  const f = fixture(async (_, id) => {
    calls.push(id);
    return id === 'primary' ? status : 'healthy';
  });
  try {
    assert.throws(() => f.config({ retries: 3 }));
    assert.throws(() => f.config({ secondary: 'other' }));
    f.config({ secondary: 'secondary' });
    const result = await f.service.probe(operator, scope, 'primary', { revision: 1 });
    assert.deepEqual(calls, ['primary', 'secondary']);
    assert.equal(result.routing.secondaryObservation.status, 'healthy');
    assert.match(result.routing.correlationId, /^[0-9a-f-]{36}$/);
    f.tick();
    status = 'unauthorized';
    await f.service.probe(operator, scope, 'primary', { revision: 1 });
    assert.deepEqual(calls, ['primary', 'secondary', 'primary']);
    assert.throws(() => f.config({ expected: 0 }));
  } finally {
    f.db.close();
  }
});
test('025–026: bounded scoped metrics and sanitized rate-limit diagnostics', async () => {
  const f = fixture(async () => ({
    status: 'rate-limited',
    quota: { limit: 100, remaining: 0, retryAfterMs: 5000, secret: 'do-not-return' },
  }));
  try {
    f.config({ secondary: 'secondary', retries: 2 });
    const result = await f.service.probe(operator, scope, 'primary', { revision: 1 });
    assert.equal(result.routing.attempts, 1);
    assert.equal(result.routing.secondary, null);
    const d = f.service.resilience(viewer, scope, 'primary');
    assert.equal(d.metrics.samples, 1);
    assert.equal(d.metrics.errorRate, 1);
    assert.deepEqual(d.quota, { limit: 100, remaining: 0, retryAfterMs: 5000 });
    assert.equal(
      f.service.resilience(viewer, { ...scope, tenant: 'other' }, 'primary').metrics.samples,
      0,
    );
    assert.ok(!JSON.stringify(d).includes('do-not-return'));
  } finally {
    f.db.close();
  }
});
