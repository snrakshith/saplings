import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { HarborRuntimeFixture } from '../platforms/podium/src/server/harbor-runtime.ts';
const scope = { projectId: 'alpha', tenantId: 'north', environment: 'development' },
  editor = { id: 'editor', role: 'editor' },
  operator = { id: 'operator', role: 'operator' },
  viewer = { id: 'viewer', role: 'viewer' };
const config = (route = 'orders') => ({
  apiVersion: 'gateway.sapling.dev/v1alpha1',
  kind: 'GatewayConfig',
  metadata: { name: 'alpha-north', workspace: 'alpha', environment: 'development' },
  spec: {
    upstreams: [{ name: 'api', targets: [{ target: 'api.internal:8080' }] }],
    services: [
      {
        name: 'api',
        upstream: 'api',
        routes: [
          {
            name: route,
            paths: ['/api/orders'],
            methods: ['GET'],
            plugins: [{ name: 'correlation-id', config: {} }],
          },
        ],
      },
    ],
  },
});
function fixture(fn) {
  const db = new DatabaseSync(':memory:');
  let now = 3600000;
  const svc = new HarborRuntimeFixture(db, () => now);
  const accept = (c, rev) => {
    const p = svc.preview(scope, editor, rev, c);
    svc.propose(scope, editor, rev, c, p.digest);
    return svc.approve(scope, operator, rev, p.digest);
  };
  try {
    return fn({
      db,
      svc,
      accept,
      advance: (n) => {
        now += n;
      },
    });
  } finally {
    db.close();
  }
}
test('IDP-03-038/039 preview validates scoped canonical config without changing runtime or review', () =>
  fixture(({ svc, db }) => {
    const p = svc.preview(scope, editor, 0, config());
    assert.equal(p.applied, false);
    assert.equal(p.routes[0].route, 'orders');
    assert.equal(svc.inventory(scope, viewer).revision, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM harbor_fixture_review').get().n, 0);
    assert.throws(() => svc.preview({ ...scope, tenantId: 'south' }, editor, 0, config()), /scope/);
    assert.throws(
      () =>
        svc.preview(scope, editor, 0, {
          ...config(),
          spec: { upstreams: [], services: config().spec.services },
        }),
      /validation/,
    );
  }));
test('IDP-03-040 exact revision and independent approval enforced', () =>
  fixture(({ svc }) => {
    const p = svc.preview(scope, editor, 0, config());
    assert.throws(() => svc.propose(scope, editor, 0, config('other'), p.digest), /changed/);
    assert.throws(
      () => svc.propose(scope, viewer, 0, config(), p.digest),
      (e) => e.status === 403,
    );
    svc.propose(scope, editor, 0, config(), p.digest);
    assert.equal(svc.inventory(scope, viewer).review.routes[0].route, 'orders');
    assert.throws(
      () => svc.approve(scope, { ...editor, role: 'admin' }, 0, p.digest),
      (e) => e.status === 403,
    );
    assert.throws(() => svc.approve(scope, operator, 0, 'bad'), /Exact/);
    const accepted = svc.approve(scope, operator, 0, p.digest);
    assert.equal(accepted.revision, 1);
    assert.equal(accepted.routes[0].route, 'orders');
    assert.throws(() => svc.approve(scope, operator, 0, p.digest), /changed/);
  }));
test('IDP-03-041 rollback restores prior config as new audited immutable revision', () =>
  fixture(({ svc, accept, db }) => {
    const first = accept(config(), 0);
    accept(config('changed'), 1);
    const requested = svc.rollback(scope, editor, 2, 1);
    assert.equal(requested.routes[0].route, 'changed');
    const rolled = svc.approve(scope, operator, 2, requested.review.digest);
    assert.equal(rolled.revision, 3);
    assert.equal(rolled.digest, first.digest);
    assert.equal(rolled.routes[0].route, 'orders');
    assert.equal(rolled.history[0].rollback, 1);
    assert.equal(rolled.history[0].actor, 'operator');
    assert.throws(() => db.exec('DELETE FROM harbor_fixture_revisions'), /Immutable/);
  }));
test('IDP-03-042 diagnostics aggregate bounded route metrics without raw request data', () =>
  fixture(({ svc, accept, advance }) => {
    accept(config(), 0);
    const event = {
      type: 'gateway.request',
      route: 'orders',
      status: 200,
      latencyMs: 20,
      authorization: 'private-value',
      correlationId: 'private-id',
      url: '/secret',
    };
    svc.recordEvent(scope, 1, event);
    svc.recordEvent(scope, 1, { ...event, status: 503, latencyMs: 40 });
    svc.recordEvent(scope, 1, { ...event, route: 'foreign' });
    svc.recordEvent(scope, 0, event);
    const metrics = svc.inventory(scope, viewer).metrics;
    assert.deepEqual(
      metrics.map((r) => ({ ...r })),
      [{ route: 'orders', requests: 2, errors: 1, latencyTotalMs: 60 }],
    );
    assert.ok(!JSON.stringify(metrics).includes('private'));
    advance(3600000);
    assert.deepEqual(svc.inventory(scope, viewer).metrics, []);
  }));
