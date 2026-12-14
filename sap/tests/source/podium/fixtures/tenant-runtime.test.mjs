import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { createBoundTenantRuntime } from '../../src/server/runtime-tenant.ts';
import { createDurableTenantFixture } from './tenant-runtime.mjs';

const scope = {
  projectId: 'fixture-portal',
  tenantId: 'fixture-north',
  environment: 'development',
};

test('durable logical fixture persists tenant state, revisions and scoped retry across restart', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'saplings-tenant-fixture-'));
  const path = join(directory, 'tenant.sqlite');
  let fixture = createDurableTenantFixture(path);
  try {
    assert.equal(await fixture.provider.status(scope, 'operator'), null);
    const record = await fixture.provider.provision(scope, 'operator', 'North');
    assert.equal(record.status, 'active');
    assert.deepEqual(await fixture.provider.provision(scope, 'operator', 'North'), record);
    await assert.rejects(fixture.provider.provision(scope, 'operator', 'Other'));
    const paused = await fixture.provider.transition(scope, 'operator', record.revision, 'suspend');
    await fixture.close();
    fixture = createDurableTenantFixture(path);
    assert.deepEqual(await fixture.provider.status(scope, 'operator'), paused);
    await assert.rejects(
      fixture.provider.transition(scope, 'operator', record.revision, 'activate'),
    );
    const active = await fixture.provider.transition(
      scope,
      'operator',
      paused.revision,
      'activate',
    );
    assert.equal(active.status, 'active');
    assert.equal(
      await fixture.provider.status({ ...scope, tenantId: 'fixture-other' }, 'operator'),
      null,
    );
  } finally {
    await fixture.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('bound runtime rejects unregistered targets, foreign responses and malformed status', async () => {
  let calls = 0;
  let response = {
    target: scope,
    record: {
      name: 'North',
      region: 'default',
      status: 'active',
      revision: 1,
      private: 'not exposed',
    },
  };
  const provider = createBoundTenantRuntime([scope], async () => {
    calls++;
    return response;
  });
  assert.deepEqual(await provider.status(scope, 'operator'), {
    name: 'North',
    region: 'default',
    status: 'active',
    revision: 1,
  });
  await assert.rejects(
    provider.status({ ...scope, tenantId: 'foreign' }, 'operator'),
    /not configured/,
  );
  assert.equal(calls, 1);
  response = { ...response, target: { ...scope, projectId: 'foreign' } };
  await assert.rejects(provider.status(scope, 'operator'), /scope mismatch/);
  response = { target: scope, record: { ...response.record, revision: -1 } };
  await assert.rejects(provider.status(scope, 'operator'), /Invalid runtime response/);
  assert.throws(() => createBoundTenantRuntime([scope, scope], async () => null));
});

test('ambiguous tenant provisioning times out and reconciles before retry without duplication', async () => {
  let current = null;
  let writes = 0;
  const provider = createBoundTenantRuntime(
    [scope],
    async (target, _actor, operation, signal) => {
      if (operation.action === 'status') return { target, record: current };
      writes++;
      current = { name: operation.name, region: 'default', status: 'active', revision: 1 };
      await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
      return { target, record: current };
    },
    10,
  );
  await assert.rejects(provider.provision(scope, 'operator', 'North'), /outcome unknown/);
  assert.equal((await provider.status(scope, 'operator')).status, 'active');
  assert.equal((await provider.provision(scope, 'operator', 'North')).revision, 1);
  assert.equal(writes, 1);
  await assert.rejects(provider.provision(scope, 'operator', 'Different'), /conflict/);
});
