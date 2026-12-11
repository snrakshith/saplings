import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { ConsoleStore } from '../../src/server/store.ts';

/** Real local SQLite snapshot/reopen fixture, not PostgreSQL replica failover. */
export async function createDatabaseFixture() {
  const root = mkdtempSync(join(tmpdir(), 'saplings-db-fixture-'));
  const primaryPath = join(root, 'primary.sqlite');
  const backupPath = join(root, 'backup.sqlite');
  const primary = new ConsoleStore(primaryPath);
  const key = randomBytes(32);
  let replica;
  let closed = false;
  return {
    mode: 'mock',
    primary,
    key,
    async snapshot() {
      if (closed || replica) throw Error('Fixture snapshot already created or closed');
      const source = new DatabaseSync(primaryPath);
      try {
        await backup(source, backupPath);
      } finally {
        source.close();
      }
      const digest = createHash('sha256').update(readFileSync(backupPath)).digest('hex');
      const check = new DatabaseSync(backupPath, { readOnly: true });
      try {
        const result = check.prepare('PRAGMA integrity_check').get();
        if (result.integrity_check !== 'ok') throw Error('Fixture backup integrity failure');
      } finally {
        check.close();
      }
      replica = new ConsoleStore(backupPath);
      return { digest, restored: replica };
    },
    close() {
      if (closed) return;
      closed = true;
      try {
        replica?.close();
      } finally {
        try {
          primary.close();
        } finally {
          rmSync(root, { recursive: true, force: true });
        }
      }
    },
  };
}
