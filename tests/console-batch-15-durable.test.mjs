import assert from 'node:assert/strict';
import { test } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { SQLiteStore } from '../packages/adapters/src/database/sqlite.ts';
import { createMockTenantRuntime } from '../platforms/podium/src/server/runtime-tenant.ts';

test('IDP-03-009/013 SDK fixture status, audit and revision survive restart with existing SQLite adapter', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'batch15-tenant-')),
    path = join(dir, 'runtime.sqlite');
  const scope = { projectId: 'alpha', tenantId: 'north', environment: 'development' };
  let storage = new SQLiteStore(path),
    fixture = createMockTenantRuntime(storage);
  try {
    const first = await fixture.provider.provision(scope, 'operator', 'North', {
      operationKey: 'create-north',
      reason: 'Fixture provision',
      region: 'default',
    });
    const suspended = await fixture.provider.transition(
      scope,
      'operator',
      first.revision,
      'suspend',
      { operationKey: 'pause-north', reason: 'Fixture suspension' },
    );
    assert.equal(suspended.status, 'suspended');
    await fixture.close();
    await storage.close();
    storage = new SQLiteStore(path);
    fixture = createMockTenantRuntime(storage);
    assert.deepEqual(await fixture.provider.status(scope, 'operator'), suspended);
    assert.equal(await fixture.provider.status({ ...scope, projectId: 'beta' }, 'operator'), null);
    assert.equal(
      await fixture.provider.status({ ...scope, environment: 'test' }, 'operator'),
      null,
    );
    const history = await fixture.provider.history(scope, 'operator');
    assert.ok(history.items.length >= 2);
    await assert.rejects(
      fixture.provider.transition(scope, 'operator', first.revision, 'activate', {
        operationKey: 'stale',
        reason: 'Stale revision',
      }),
    );
    const active = await fixture.provider.transition(
      scope,
      'operator',
      suspended.revision,
      'activate',
      { operationKey: 'resume-north', reason: 'Fixture reactivation' },
    );
    assert.equal(active.status, 'active');
    assert.equal(active.revision, suspended.revision + 1);
  } finally {
    await fixture.close();
    await storage.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
