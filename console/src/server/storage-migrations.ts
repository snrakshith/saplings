import type { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
export type Migration = { version: number; sql: string };
export function migrateSQLite(db: DatabaseSync, migrations: readonly Migration[]) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS console_schema_versions(version INTEGER PRIMARY KEY,digest TEXT NOT NULL,applied_at TEXT NOT NULL) STRICT',
  );
  const sorted = [...migrations].sort((a, b) => a.version - b.version);
  if (sorted.some((m, i) => m.version !== i + 1))
    throw Error('Migration versions must be contiguous.');
  db.exec('BEGIN IMMEDIATE');
  try {
    const applied = db
      .prepare('SELECT version,digest FROM console_schema_versions ORDER BY version')
      .all();
    if (applied.length > sorted.length)
      throw Error('Database downgrade requires restore from backup.');
    for (const [i, row] of applied.entries()) {
      const m = sorted[i];
      if (
        !m ||
        row.version !== m.version ||
        row.digest !== createHash('sha256').update(m.sql).digest('hex')
      )
        throw Error('Migration history mismatch.');
    }
    for (const m of sorted.slice(applied.length)) {
      db.exec(m.sql);
      db.prepare('INSERT INTO console_schema_versions VALUES(?,?,?)').run(
        m.version,
        createHash('sha256').update(m.sql).digest('hex'),
        new Date().toISOString(),
      );
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
export const rateMigration =
  'CREATE TABLE IF NOT EXISTS console_rate_windows(scope TEXT NOT NULL,subject TEXT NOT NULL,window INTEGER NOT NULL,hits INTEGER NOT NULL,PRIMARY KEY(scope,subject,window)) STRICT;';
