import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { AdapterGovernance } from '../platforms/podium/src/server/adapters/adapter-governance.ts';
import { IntegrationTools } from '../platforms/podium/src/server/integration-tools.ts';
const scope = { project: 'alpha', tenant: 'acme', environment: 'development' },
  other = { ...scope, tenant: 'other' };
const editor = { id: 'editor', role: 'editor', projects: ['alpha'] },
  operator = { ...editor, id: 'operator', role: 'operator' },
  viewer = { ...editor, role: 'viewer' };
function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(
    "CREATE TABLE tenants(project_id TEXT,id TEXT); INSERT INTO tenants VALUES('alpha','acme'),('alpha','other');",
  );
  const catalog = Array.from({ length: 30 }, (_, i) => ({
    id: 'adapter-' + i,
    category: 'search',
    status: 'planned',
    scope: 'fixture document',
  }));
  const adapters = new AdapterGovernance(db, catalog, '1.0.0');
  const service = new IntegrationTools(db, adapters);
  return { db, service };
}
const body = (p) => ({
  id: p.id,
  version: p.version,
  digest: p.digest,
  expected: p.state?.revision ?? 0,
});
test('029–032: exact manifest, dependency checks, independent review, scoped registry and audit', async () => {
  const { db, service: s } = fixture();
  try {
    const [first, second] = s.inventory(viewer, scope).plugins;
    assert.throws(() => s.review(editor, scope, { ...body(first), version: '9.0.0' }));
    assert.throws(() => s.review(viewer, scope, body(first)));
    const pending = s.review(editor, scope, body(second));
    assert.throws(() =>
      s.activate(operator, scope, { ...body(second), expected: pending.revision }),
    );
    const rev = s.review(editor, scope, body(first));
    assert.throws(() =>
      s.activate({ ...operator, id: editor.id }, scope, { ...body(first), expected: rev.revision }),
    );
    const active = s.activate(operator, scope, { ...body(first), expected: rev.revision });
    const dependent = s.activate(operator, scope, { ...body(second), expected: pending.revision });
    assert.equal(
      (await s.invoke(operator, scope, { id: second.id, version: second.version })).count,
      30,
    );
    await assert.rejects(s.invoke(operator, other, { id: first.id, version: first.version }));
    assert.throws(() => s.revoke(operator, scope, { ...body(first), expected: active.revision }));
    s.revoke(operator, scope, { ...body(second), expected: dependent.revision });
    s.revoke(operator, scope, { ...body(first), expected: active.revision });
    await assert.rejects(s.invoke(operator, scope, { id: first.id, version: first.version }));
    const audit = s.inventory(viewer, scope).audit;
    assert.equal(audit[0].actor, operator.id);
    assert.equal(audit[0].version, first.version);
    assert.equal(s.inventory(viewer, other).audit.length, 0);
  } finally {
    db.close();
  }
});
test('033–036: scoped index, bounded progress, failure and retry, tenant and limit fences', async () => {
  const { db, service: s } = fixture();
  try {
    const id = 'adapter-catalog';
    assert.throws(() => s.start(viewer, scope, { id, expected: 0 }));
    assert.throws(() => s.start(operator, scope, { id: 'unknown', expected: 0 }));
    const initial = s.start(operator, scope, { id, expected: 0 });
    assert.equal(initial.status, 'building');
    assert.equal(initial.total, 30);
    const chunk = s.advance(operator, scope, { id, expected: initial.revision });
    assert.equal(chunk.processed, 25);
    await assert.rejects(s.query(viewer, scope, { id, text: 'fixture', limit: 5 }));
    db.exec(
      "CREATE TRIGGER test_failure BEFORE INSERT ON saplings_documents BEGIN SELECT RAISE(ABORT,'private provider error'); END",
    );
    const failed = s.advance(operator, scope, { id, expected: chunk.revision });
    assert.equal(failed.status, 'failed');
    assert.ok(!failed.error.includes('private'));
    db.exec('DROP TRIGGER test_failure');
    const retry = s.start(operator, scope, { id, expected: failed.revision });
    const p = s.advance(operator, scope, { id, expected: retry.revision });
    const ready = s.advance(operator, scope, { id, expected: p.revision });
    assert.equal(ready.status, 'ready');
    assert.ok(ready.freshAt);
    assert.equal((await s.query(viewer, scope, { id, text: 'fixture', limit: 5 })).items.length, 5);
    await assert.rejects(s.query(viewer, other, { id, text: 'fixture', limit: 5 }));
    await assert.rejects(s.query(viewer, scope, { id, text: 'fixture', limit: 51 }));
    await assert.rejects(
      s.query(viewer, scope, { id, text: 'fixture', limit: 5, tenant: 'other' }),
    );
  } finally {
    db.close();
  }
});

test('integration ingress policy permits scoped reads and operator actions but denies escalation', async () => {
  const { operatorMayAccess } =
    await import('../platforms/podium/src/server/middleware/operator-policy.ts');
  const base = '/projects/alpha/tenants/acme/environments/development';
  assert.equal(operatorMayAccess(viewer, 'GET', base + '/adapters/primary/resilience'), true);
  assert.equal(operatorMayAccess(viewer, 'POST', base + '/adapters/primary/resilience'), false);
  assert.equal(operatorMayAccess(operator, 'POST', base + '/adapters/primary/resilience'), true);
  assert.equal(operatorMayAccess(viewer, 'POST', base + '/integration-tools/query-index'), true);
  assert.equal(operatorMayAccess(viewer, 'POST', base + '/integration-tools/rebuild-index'), false);
  assert.equal(
    operatorMayAccess(operator, 'POST', base + '/integration-tools/rebuild-index'),
    true,
  );
  assert.equal(
    operatorMayAccess(
      { ...operator, environments: ['production'] },
      'GET',
      base + '/integration-tools',
    ),
    false,
  );
});
