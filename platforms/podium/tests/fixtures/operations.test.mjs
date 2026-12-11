import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createLogicalTenantLifecycle } from '@saplings/sdk';
import {
  createSdkFixture,
  createObservabilityFixture,
  createStoreFailoverFixture,
  runLocalLoad,
  runGoldenPathFixture,
  startConsoleFixture,
  createPlatformFixture,
} from './index.mjs';

test('golden-path fixture uses real Console routes and checks release, tenant and deployment evidence', async () => {
  const f = await startConsoleFixture();
  try {
    const result = await runGoldenPathFixture(f);
    assert.equal(result.release.status, 'published');
    assert.equal(result.tenant.mode, 'mock');
    assert.equal(result.tenant.record.status, 'active');
    assert.equal(result.deployment.status, 'deployed');
    assert.equal(result.observed.drifted, false);
    assert.equal(f.platform.deployment.applyCount, 1);
    const load = await runLocalLoad(f);
    assert.equal(load.results.length, 24);
    assert.ok(load.results.every((row) => row.status === (row.valid ? 200 : 401)));
  } finally {
    await f.close();
  }
});

test('database fault fixture preserves committed state and rejects stale connections', async () => {
  const f = createStoreFailoverFixture();
  const old = f.connect();
  await old.put('fixture-alpha', 'items', { id: 'a', value: 1 });
  await assert.rejects(
    old.transaction('fixture-alpha', async (tx) => {
      await tx.put('fixture-alpha', 'items', { id: 'b', value: 2 });
      f.fail();
    }),
  );
  await assert.rejects(old.get('fixture-alpha', 'items', 'a'));
  const next = f.promote();
  assert.deepEqual(await next.get('fixture-alpha', 'items', 'a'), { id: 'a', value: 1 });
  assert.equal(await next.get('fixture-alpha', 'items', 'b'), undefined);
  await assert.rejects(old.put('fixture-alpha', 'items', { id: 'c' }));
  assert.equal(await next.get('fixture-beta', 'items', 'a'), undefined);
});

test('observability fixture has bounded scoped queries and recoverable provider failures', () => {
  const f = createObservabilityFixture();
  for (const kind of ['metric', 'log', 'trace']) {
    f.append('fixture-alpha', kind, 'request.duration', 1);
    f.append('fixture-beta', kind, 'request.duration', 999);
    f.append('fixture-alpha', kind, 'request.duration', 2);
    const first = f.query('fixture-alpha', kind, 0, 1);
    assert.equal(first.items[0].value, 1);
    assert.equal(f.query('fixture-alpha', kind, first.next, 1).items[0].value, 2);
  }
  f.faults.arm('observability.query');
  assert.throws(() => f.query('fixture-alpha', 'trace'));
  assert.equal(f.query('fixture-alpha', 'trace').items.length, 2);
  assert.throws(() => f.query('fixture-alpha', 'trace', 0, 101));
});

test('tenant lifecycle and actual metering fence suspended tenants, with scoped fixture identity', async () => {
  const f = createSdkFixture();
  try {
    const ctx = f.context('fixture-alpha', 'operator', [
      'tenant:lifecycle:read',
      'tenant:lifecycle:write',
      'capabilities:SAAS-019:provision',
      'billing:meter',
      'billing:read',
      'billing:write',
    ]);
    const lifecycle = createLogicalTenantLifecycle(f.sdk);
    const active = await lifecycle.provision(ctx, 'Fixture alpha');
    await f.sdk.billing.ensureQuota(ctx, 'requests', 10);
    await f.sdk.billing.meter(ctx, 'requests', 1, 'monthly', 'fixture-1');
    const paused = await lifecycle.transition(ctx, active.revision, 'suspend');
    f.blockTenant(ctx.tenantId);
    await assert.rejects(f.sdk.billing.meter(ctx, 'requests', 1, 'monthly', 'fixture-2'));
    await lifecycle.transition(ctx, paused.revision, 'activate');
    f.unblockTenant(ctx.tenantId);
    await f.sdk.billing.meter(ctx, 'requests', 1, 'monthly', 'fixture-2');
    assert.equal((await f.sdk.billing.getUsage(ctx, 'requests')).quantity, 2);
    assert.equal(
      (await f.sdk.billing.getUsage({ ...ctx, tenantId: 'fixture-beta' }, 'requests')).quantity,
      0,
    );
  } finally {
    await f.close();
  }
});

test('Infisical observation fixture models lag, failure and recovery without claiming rotation proof', async () => {
  const f = createPlatformFixture();
  try {
    const initial = await f.infisical(f.target);
    f.rotateFixture();
    const pending = await f.infisical(f.target);
    assert.equal(pending.generation, initial.generation + 1);
    assert.equal(pending.observedGeneration, initial.generation);
    assert.equal(pending.rotationVerified, false);
    assert.equal(pending.conditions[0].status, 'False');
    f.faults.arm('secrets.observe');
    assert.equal((await f.infisical(f.target)).available, false);
    f.reconcileFixture();
    const recovered = await f.infisical(f.target);
    assert.equal(recovered.generation, recovered.observedGeneration);
    assert.equal(recovered.rotationVerified, false);
    assert.deepEqual(await f.infisical({ ...f.target, project: 'fixture-other' }), {
      configured: false,
    });
  } finally {
    await f.close();
  }
});
