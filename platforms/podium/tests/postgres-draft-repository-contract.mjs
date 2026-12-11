import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migratePostgres } from '../dist/server/persistence/postgres/postgres-repository.js';
import { postgresDraftRepository } from '../dist/server/persistence/postgres/postgres-draft-repository.js';
/** Opt-in disposable PostgreSQL database. Requires canonical ConfigPair and setup fixture. */
export async function runDraftRepositoryContract(pool, secondPool, config, domain, values) {
  await migratePostgres(pool);
  const a = postgresDraftRepository(pool),
    b = postgresDraftRepository(secondPool),
    p = 'test-' + randomUUID().slice(0, 20),
    t = 'tenant';
  await a.addProject({ id: p, name: 'Fixture' });
  try {
    await a.addTenant(p, { id: t, name: 'Tenant' }, config);
    assert.equal((await b.tenant(p, t)).revision, 1);
    const changes = await Promise.allSettled([
      a.renameTenant(p, t, 1, 'A'),
      b.renameTenant(p, t, 1, 'B'),
    ]);
    assert.equal(changes.filter((x) => x.status === 'fulfilled').length, 1);
    await assert.rejects(a.tenant(p, 'foreign'), /not found/i);
    const saves = await Promise.allSettled([
      a.saveSetup(p, t, domain, 0, values),
      b.saveSetup(p, t, domain, 0, values),
    ]);
    assert.equal(saves.filter((x) => x.status === 'fulfilled').length, 1);
    assert.equal((await b.setup(p, t))[domain].revision, 1);
    await a.saveEnvironmentSetup(p, t, 'test', domain, 0, values);
    assert.equal((await b.environmentSetup(p, t, 'test'))[domain].revision, 1);
    assert.deepEqual(await b.environmentSetup(p, t, 'development'), {});
    await a.renameProject(p, 'Fixture', 'Renamed');
    await assert.rejects(b.renameProject(p, 'Fixture', 'Stale'), /changed/i);
  } finally {
    for (const table of [
      'console_pg_environment_setup',
      'console_pg_tenant_setup',
      'console_pg_tenants',
    ])
      await pool.query('DELETE FROM ' + table + ' WHERE project_id=$1', [p]);
    await pool.query('DELETE FROM console_pg_projects WHERE id=$1', [p]);
  }
}
