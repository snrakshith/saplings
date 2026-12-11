import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migratePostgres } from '../dist/server/persistence/postgres/postgres-repository.js';
import {
  inspectAuditMigration,
  importAuditSnapshot,
} from '../dist/server/persistence/postgres/postgres-audit-migration.js';
import { postgresAuditRepository } from '../dist/server/persistence/postgres/postgres-audit-repository.js';
import { durableAuditDelivery, mockAuditSink } from '../dist/server/audit-delivery.js';

// Use a fresh dedicated disposable database. Never clear audit history.
export async function runAuditMigrationContract(pool, secondPool) {
  const dir = mkdtempSync(join(tmpdir(), 'console-audit-import-')),
    file = join(dir, 'snapshot.sqlite');
  try {
    const db = new DatabaseSync(file);
    try {
      db.exec(
        'CREATE TABLE console_audit(id INTEGER PRIMARY KEY,at TEXT,actor TEXT,method TEXT,action TEXT,project TEXT,tenant TEXT,environment TEXT,status INTEGER,request_id TEXT); CREATE TABLE console_audit_delivery(destination TEXT PRIMARY KEY,cursor INTEGER);',
      );
      const insert = db.prepare('INSERT INTO console_audit VALUES(?,?,?,?,?,?,?,?,?,?)');
      for (const [id, status] of [
        [1, null],
        [2, 200],
      ])
        insert.run(
          id,
          '2026-01-01T00:00:00.000Z',
          'operator',
          'POST',
          'fixture.audit',
          'project',
          'tenant',
          'test',
          status,
          'request-1',
        );
      db.exec("INSERT INTO console_audit_delivery VALUES('fixture',1);");
    } finally {
      db.close();
    }
    const reviewed = inspectAuditMigration(file);
    assert.equal(reviewed.manifest.eventCount, 2);
    await migratePostgres(pool);
    await assert.rejects(importAuditSnapshot(pool, file, '0'.repeat(64)), /digest mismatch/);
    assert.equal((await importAuditSnapshot(pool, file, reviewed.digest)).replayed, false);
    assert.equal((await importAuditSnapshot(secondPool, file, reviewed.digest)).replayed, true);
    const repo = postgresAuditRepository(secondPool),
      events = await repo.consoleAudit({ actor: 'operator' });
    assert.deepEqual(
      events.map((e) => [e.id, e.requestId, e.status]),
      [
        [2, 'request-1', 200],
        [1, 'request-1', null],
      ],
    );
    assert.equal(await repo.checkpoint('fixture'), 1);
    const receiver = mockAuditSink(),
      delivery = durableAuditDelivery(repo, receiver.sink, 'fixture');
    assert.equal(await delivery.flush(), 1);
    assert.equal(await repo.checkpoint('fixture'), 2);
    assert.deepEqual([...receiver.events.keys()], ['request-1:outcome']);
    await repo.appendConsoleAudit({
      actor: 'operator',
      method: 'POST',
      action: 'fixture.after',
      project: null,
      tenant: null,
      environment: null,
      status: 200,
      requestId: 'request-2',
    });
    assert.equal((await repo.consoleAudit({ actor: 'operator' }))[0].id, 3);
    await assert.rejects(
      importAuditSnapshot(pool, file, reviewed.digest),
      /reconciliation mismatch/,
    );
    await assert.rejects(pool.query('DELETE FROM console_pg_audit WHERE id=1'), /append-only/);
    const broken = new DatabaseSync(file);
    try {
      broken.exec('DELETE FROM console_audit WHERE id=1');
    } finally {
      broken.close();
    }
    assert.throws(() => inspectAuditMigration(file), /not contiguous/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
