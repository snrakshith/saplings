import {createHash} from 'node:crypto';
import type {Migration} from '../../storage-migrations.js';

export interface PgQuery {
  query(
    sql: string,
    values?: unknown[],
  ): Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
}
export interface PgPool extends PgQuery {
  connect(): Promise<PgQuery & { release(): void }>;
}
export async function pgTransaction<T>(
  pool: PgPool,
  fn: (connection: PgQuery) => Promise<T>,
): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    try {
      const r = await fn(c);
      await c.query('COMMIT');
      return r;
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    }
  } finally {
    c.release();
  }
}
export async function applyPostgresMigrations(pool: PgPool, migrations: readonly Migration[]) {
  await pgTransaction(pool, async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(1800512)');
    await c.query(
      'CREATE TABLE IF NOT EXISTS console_pg_schema_versions(version integer PRIMARY KEY,digest text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())',
    );
    const sorted = [...migrations].sort((a, b) => a.version - b.version);
    if (sorted.some((m, i) => m.version !== i + 1)) throw Error('Noncontiguous migrations.');
    const old = (
      await c.query('SELECT version,digest FROM console_pg_schema_versions ORDER BY version')
    ).rows;
    if (old.length > sorted.length) throw Error('Downgrade requires backup restore.');
    const digest = (sql: string) => createHash('sha256').update(sql).digest('hex');
    for (const [i, row] of old.entries()) {
      const migration = sorted[i];
      if (row.version !== migration?.version || row.digest !== digest(migration!.sql)) {
        if (
          migration &&
          [1, 2].includes(migration.version) &&
          row.version === migration.version &&
          row.digest === digest(migration.sql.replaceAll('"window"', 'window'))
        )
          throw Error(
            'Migration history mismatch: legacy unquoted WINDOW migration; reviewed restore/rehearsal required, never rewrite the ledger.',
          );
        throw Error('Migration history mismatch.');
      }
    }
    for (const m of sorted.slice(old.length)) {
      await c.query(m.sql);
      await c.query('INSERT INTO console_pg_schema_versions(version,digest) VALUES($1,$2)', [
        m.version,
        digest(m.sql),
      ]);
    }
  });
}
