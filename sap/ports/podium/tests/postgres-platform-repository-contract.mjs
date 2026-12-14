import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  migratePostgres,
  createPostgresConsoleRepository,
} from '../dist/server/persistence/postgres/postgres-repository.js';
import { createPostgresPlatformRepository } from '../dist/server/persistence/postgres/postgres-platform-repository.js';
/** Disposable PG only. Provide actual canonical ConfigPair fixtures for development/test. */
export async function runPlatformRepositoryContract(pool, secondPool, development, test) {
  await migratePostgres(pool);
  const core = createPostgresConsoleRepository(pool),
    projectId = 'test-' + randomUUID(),
    tenantId = 'tenant';
  const a = createPostgresPlatformRepository(pool),
    b = createPostgresPlatformRepository(secondPool);
  const source = { projectId, tenantId, environment: 'development' },
    target = { ...source, environment: 'test' };
  await core.createProject({ id: projectId, name: 'Fixture' });
  await core.createTenant({
    project: projectId,
    id: tenantId,
    name: 'Tenant',
    config: development,
  });
  try {
    assert.equal(await a.read(source).then((r) => r.draft), null);
    const created = await Promise.allSettled([
      a.save(source, 0, development),
      b.save(source, 0, development),
    ]);
    assert.equal(created.filter((r) => r.status === 'fulfilled').length, 1);
    const draft = await a.read(source);
    await a.review(source, 'author', draft.digest, 'request');
    await assert.rejects(b.review(source, 'author', draft.digest, 'approve'), /Independent/);
    const decisions = await Promise.allSettled([
      a.review(source, 'reviewer', draft.digest, 'approve'),
      b.review(source, 'other-reviewer', draft.digest, 'approve'),
    ]);
    assert.equal(decisions.filter((r) => r.status === 'fulfilled').length, 1);
    const promoted = await a.promote(target, 'development', draft.digest, 0, test, 'author');
    assert.equal(promoted.applied, false);
    assert.equal(promoted.revision, 1);
    assert.equal(
      (
        await pool.query(
          'SELECT source_digest FROM console_pg_platform_promotions WHERE project_id=$1 AND tenant_id=$2',
          [projectId, tenantId],
        )
      ).rows[0].source_digest,
      draft.digest,
    );
    await b.save(source, 1, development);
    await assert.rejects(
      a.promote(target, 'development', draft.digest, 1, test, 'author'),
      /source revision changed/,
    );
    await assert.rejects(a.read({ ...source, tenantId: 'foreign' }), /Tenant not found/);
  } finally {
    for (const table of [
      'console_pg_platform_promotions',
      'console_pg_platform_reviews',
      'console_pg_environment_platform',
      'console_pg_tenants',
    ])
      await pool.query('DELETE FROM ' + table + ' WHERE project_id=$1', [projectId]);
    await pool.query('DELETE FROM console_pg_projects WHERE id=$1', [projectId]);
  }
}
