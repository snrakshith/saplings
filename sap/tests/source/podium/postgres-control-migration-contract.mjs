import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { consoleSchema } from '../dist/server/schema.js';
import {
  migratePostgres,
  createPostgresConsoleRepository,
} from '../dist/server/persistence/postgres/postgres-repository.js';
import {
  inspectConsoleConfigMigration,
  importConsoleConfigSnapshot,
} from '../dist/server/persistence/postgres/postgres-config-migration.js';
import {
  inspectConsoleControlMigration,
  importConsoleControlSnapshot,
} from '../dist/server/persistence/postgres/postgres-control-migration.js';
/** Fresh, disposable database only. */
export async function runControlMigrationContract(pool) {
  const dir = mkdtempSync(join(tmpdir(), 'console-control-')),
    file = join(dir, 'source.sqlite'),
    db = new DatabaseSync(file);
  const at = '2026-01-01T00:00:00.000Z',
    plan = '{"files":[]}',
    digest = createHash('sha256').update(plan).digest('hex');
  try {
    db.exec(consoleSchema);
    db.prepare('INSERT INTO projects VALUES(?,?)').run('p', 'Project');
    db.prepare('INSERT INTO console_operator_grants VALUES(?,?,?,?,?,?,?,?,?)').run(
      'g',
      'Emergency fixture',
      'operator',
      '["p"]',
      '["test"]',
      'a'.repeat(64),
      1,
      10000,
      null,
    );
    db.exec(
      'CREATE TABLE console_emergency_requests(id TEXT PRIMARY KEY,project TEXT NOT NULL,environment TEXT NOT NULL,requester TEXT NOT NULL,reason TEXT NOT NULL,expires INTEGER NOT NULL,approver TEXT,grant_id TEXT,revoked INTEGER) STRICT',
    );
    db.prepare('INSERT INTO console_emergency_requests VALUES(?,?,?,?,?,?,?,?,?)').run(
      'e',
      'p',
      'test',
      'requester',
      'fixture',
      10000,
      'reviewer',
      'g',
      null,
    );
    db.prepare('INSERT INTO software_releases VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'p',
      'r',
      'release',
      '1.0.0',
      'team',
      'starter',
      digest,
      0,
      1,
      'draft',
      'author',
      at,
      null,
      null,
    );
    db.prepare('INSERT INTO software_release_sources VALUES(?,?,?)').run('p', 'r', plan);
    db.prepare('INSERT INTO software_release_events VALUES(?,?,?,?,?,?)').run(
      'p',
      'r',
      1,
      'create',
      'author',
      at,
    );
  } finally {
    db.close();
  }
  try {
    await migratePostgres(pool);
    const cfg = inspectConsoleConfigMigration(file),
      control = inspectConsoleControlMigration(file);
    await assert.rejects(
      importConsoleControlSnapshot(pool, file, control.digest),
      /configuration import/,
    );
    await importConsoleConfigSnapshot(pool, file, cfg.digest);
    await assert.rejects(
      importConsoleControlSnapshot(pool, file, '0'.repeat(64)),
      /digest mismatch/,
    );
    const result = await importConsoleControlSnapshot(pool, file, control.digest);
    assert.equal(result.cutoverReady, false);
    assert.equal(result.replayed, false);
    assert.equal((await importConsoleControlSnapshot(pool, file, control.digest)).replayed, true);
    assert.equal(
      await createPostgresConsoleRepository(pool).findGrant('a'.repeat(64), 2),
      undefined,
    );
    assert.equal((await pool.query('SELECT plan FROM console_pg_releases')).rows[0].plan, plan);
    await pool.query("UPDATE console_pg_releases SET file_count=1 WHERE id='r'");
    await assert.rejects(importConsoleControlSnapshot(pool, file, control.digest), /differs/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
