import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { consoleSchema } from '../dist/server/schema.js';
import {
  inspectConsoleConfigMigration,
  importConsoleConfigSnapshot,
} from '../dist/server/persistence/postgres/postgres-config-migration.js';
import {
  migratePostgres,
  createPostgresConsoleRepository,
} from '../dist/server/persistence/postgres/postgres-repository.js';

/** Requires a fresh, dedicated disposable PostgreSQL database. No production credentials. */
export async function runConfigMigrationContract(pool) {
  const dir = mkdtempSync(join(tmpdir(), 'console-config-migration-')),
    file = join(dir, 'snapshot.sqlite');
  const db = new DatabaseSync(file);
  try {
    db.exec(consoleSchema);
    db.prepare('INSERT INTO projects VALUES(?,?)').run('p', 'Project');
    db.prepare('INSERT INTO tenants(project_id,id,name,revision,config) VALUES(?,?,?,?,?)').run(
      'p',
      't',
      'Tenant',
      7,
      '{"z": 1, "a": 2}',
    );
    db.prepare('INSERT INTO sample_imports VALUES(?,?,?)').run('p', 't', '{"discovery":1}');
    db.prepare('INSERT INTO tenant_setup VALUES(?,?,?,?,?)').run(
      'p',
      't',
      'identity',
      3,
      '{"mode":"fixture"}',
    );
    db.prepare('INSERT INTO environment_setup VALUES(?,?,?,?,?,?)').run(
      'p',
      't',
      'test',
      'identity',
      4,
      '{"enabled":true}',
    );
    db.prepare('INSERT INTO environment_platform VALUES(?,?,?,?,?)').run(
      'p',
      't',
      'test',
      5,
      '{"z": 1, "a": 2}',
    );
    db.prepare('INSERT INTO platform_reviews VALUES(?,?,?,?,?,?,?,?,?,?)').run(
      'p',
      't',
      'test',
      'a'.repeat(64),
      5,
      'author',
      '2026-01-01',
      'approved',
      'reviewer',
      '2026-01-02',
    );
    db.prepare('INSERT INTO platform_promotions VALUES(?,?,?,?,?,?,?,?,?)').run(
      'p',
      't',
      'test',
      5,
      'development',
      3,
      'b'.repeat(64),
      'author',
      '2026-01-03',
    );
    db.prepare('INSERT INTO customer_preferences VALUES(?,?,?)').run(
      't',
      'Existing customer preference',
      1,
    );
  } finally {
    db.close();
  }
  try {
    await migratePostgres(pool);
    const plan = inspectConsoleConfigMigration(file);
    assert.equal(plan.manifest.length, 8);
    assert.equal(
      plan.manifest.every((t) => t.count === 1),
      true,
    );
    assert.equal(plan.pendingTables.find((t) => t.table === 'customer_preferences').count, 1);
    assert.equal(JSON.stringify(plan).includes('Existing customer preference'), false);
    assert.equal(plan.cutoverReady, false);
    await assert.rejects(
      importConsoleConfigSnapshot(pool, file, '0'.repeat(64)),
      /digest mismatch/,
    );
    assert.equal(
      (await pool.query('SELECT count(*) AS n FROM console_pg_projects')).rows[0].n.toString(),
      '0',
    );
    const first = await importConsoleConfigSnapshot(pool, file, plan.digest);
    assert.equal(first.replayed, false);
    assert.equal(first.cutoverReady, false);
    assert.equal(
      (
        await pool.query(
          'SELECT config_source,revision FROM console_pg_tenants WHERE project_id=$1 AND id=$2',
          ['p', 't'],
        )
      ).rows[0].config_source,
      '{"z": 1, "a": 2}',
    );
    assert.equal(
      Number((await pool.query('SELECT revision FROM console_pg_tenants')).rows[0].revision),
      7,
    );
    assert.equal((await importConsoleConfigSnapshot(pool, file, plan.digest)).replayed, true);
    await pool.query(
      "UPDATE console_pg_tenants SET config='{}'::jsonb WHERE project_id='p' AND id='t'",
    );
    await assert.rejects(
      importConsoleConfigSnapshot(pool, file, plan.digest),
      /projection mismatch/,
    );
    await pool.query(
      "UPDATE console_pg_tenants SET config=config_source::jsonb WHERE project_id='p' AND id='t'",
    );
    const repo = createPostgresConsoleRepository(pool);
    assert.equal((await repo.listProjects(['other'])).items.length, 0);
    assert.equal((await repo.listProjects(['p'])).items[0].id, 'p');
    assert.equal((await repo.listTenants('other')).items.length, 0);
    assert.equal((await repo.listTenants('p')).items[0].id, 't');
    assert.equal(await repo.renameProject('p', 1, 'Blocked discovery rename'), false);
    assert.equal(await repo.renameTenant('p', 't', 7, 'Blocked discovery rename'), false);
    assert.equal(
      await repo.updateTenant(
        { project: 'p', id: 't', name: 'Blocked discovery rename', config: {} },
        7,
      ),
      false,
    );
    const saves = await Promise.all([
      repo.saveTenantConfig('p', 't', 7, { a: 1 }),
      repo.saveTenantConfig('p', 't', 7, { a: 2 }),
    ]);
    assert.equal(saves.filter(Boolean).length, 1);
    assert.equal(Number((await repo.getTenant('p', 't')).revision), 8);
    await assert.rejects(importConsoleConfigSnapshot(pool, file, plan.digest), /differs/);
    await pool.query("UPDATE console_pg_projects SET name='Changed' WHERE id='p'");
    await assert.rejects(importConsoleConfigSnapshot(pool, file, plan.digest), /differs/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
