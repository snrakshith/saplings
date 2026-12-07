import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { pgTransaction, type PgPool, type PgQuery } from '../../postgres-repository.js';

type Scalar = string | number | null;
type Row = Record<string, Scalar>;
type Table = {
  name: string;
  columns: readonly string[];
  keys: readonly string[];
  numbers?: readonly string[];
  json?: readonly string[];
};
const tables: readonly Table[] = [
  { name: 'projects', columns: ['id', 'name'], keys: ['id'] },
  {
    name: 'tenants',
    columns: ['project_id', 'id', 'name', 'revision', 'config'],
    keys: ['project_id', 'id'],
    numbers: ['revision'],
    json: ['config'],
  },
  {
    name: 'sample_imports',
    columns: ['project_id', 'tenant_id', 'revisions'],
    keys: ['project_id', 'tenant_id'],
    json: ['revisions'],
  },
  {
    name: 'tenant_setup',
    columns: ['project_id', 'tenant_id', 'domain', 'revision', 'settings'],
    keys: ['project_id', 'tenant_id', 'domain'],
    numbers: ['revision'],
    json: ['settings'],
  },
  {
    name: 'environment_setup',
    columns: ['project_id', 'tenant_id', 'environment', 'domain', 'revision', 'settings'],
    keys: ['project_id', 'tenant_id', 'environment', 'domain'],
    numbers: ['revision'],
    json: ['settings'],
  },
  {
    name: 'environment_platform',
    columns: ['project_id', 'tenant_id', 'environment', 'revision', 'config'],
    keys: ['project_id', 'tenant_id', 'environment'],
    numbers: ['revision'],
    json: ['config'],
  },
  {
    name: 'platform_reviews',
    columns: [
      'project_id',
      'tenant_id',
      'environment',
      'digest',
      'revision',
      'requested_by',
      'requested_at',
      'status',
      'decided_by',
      'decided_at',
    ],
    keys: ['project_id', 'tenant_id', 'environment', 'digest'],
    numbers: ['revision'],
  },
  {
    name: 'platform_promotions',
    columns: [
      'project_id',
      'tenant_id',
      'environment',
      'target_revision',
      'source_environment',
      'source_revision',
      'source_digest',
      'actor',
      'created_at',
    ],
    keys: ['project_id', 'tenant_id', 'environment', 'target_revision'],
    numbers: ['target_revision', 'source_revision'],
  },
];
const maxRows = 5000,
  maxBytes = 32 * 1024 * 1024;
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const target = (t: Table) => 'console_pg_' + t.name;
function normalize(t: Table, raw: Record<string, unknown>): Row {
  const row: Row = {};
  for (const column of t.columns) {
    const value = raw[column];
    if (t.numbers?.includes(column)) {
      if (typeof value !== 'number' && typeof value !== 'string')
        throw Error('Invalid migration revision');
      const n = Number(value);
      if (!Number.isSafeInteger(n) || n < 1) throw Error('Invalid migration revision');
      row[column] = n;
    } else {
      if (
        typeof value !== 'string' &&
        !(value === null && ['decided_by', 'decided_at'].includes(column))
      )
        throw Error('Invalid migration column');
      row[column] = value;
    }
    if (t.json?.includes(column)) {
      const parsed = JSON.parse(String(row[column]));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        throw Error('Invalid migration JSON document');
    }
  }
  return row;
}
const ordered = (t: Table, rows: Row[]) =>
  rows.sort((a, b) => {
    for (const k of t.keys) {
      const x = a[k]!,
        y = b[k]!;
      if (x === y) continue;
      return x < y ? -1 : 1;
    }
    return 0;
  });
const manifest = (rows: Map<string, Row[]>) =>
  tables.map((t) => ({
    table: t.name,
    count: rows.get(t.name)!.length,
    digest: hash(ordered(t, rows.get(t.name)!)),
  }));
type Snapshot = {
  rows: Map<string, Row[]>;
  manifest: ReturnType<typeof manifest>;
  digest: string;
  pendingTables: { table: string; count: number }[];
};
/** Input must be a frozen, standalone verified SQLite backup, never a running writer DB. */
function readSnapshot(file: string): Snapshot {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec('BEGIN');
    if (
      db.prepare('PRAGMA quick_check').get()?.quick_check !== 'ok' ||
      db.prepare('PRAGMA foreign_key_check').get()
    )
      throw Error('SQLite source integrity check failed');
    const rows = new Map<string, Row[]>();
    let count = 0,
      bytes = 0;
    for (const t of tables) {
      const values = db
        .prepare('SELECT ' + t.columns.join(',') + ' FROM ' + t.name + ' LIMIT ?')
        .all(maxRows + 1);
      count += values.length;
      if (count > maxRows) throw Error('Migration row budget exceeded');
      const normalized = values.map((v) => normalize(t, v));
      bytes += Buffer.byteLength(JSON.stringify(normalized));
      if (bytes > maxBytes) throw Error('Migration byte budget exceeded');
      rows.set(t.name, normalized);
    }
    const existing = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all();
    if (existing.length > 256) throw Error('Too many source tables');
    const pendingTables = existing
      .map((x) => String(x.name))
      .filter((name) => !tables.some((t) => t.name === name))
      .map((name) => {
        // SQLite-controlled identifiers are still quoted, never interpolated unescaped.
        const quoted = '"' + name.replaceAll('"', '""') + '"';
        return {
          table: name,
          count: Number(db.prepare('SELECT count(*) AS n FROM ' + quoted).get()?.n),
        };
      });
    const m = manifest(rows);
    db.exec('COMMIT');
    return { rows, manifest: m, digest: hash(m), pendingTables };
  } finally {
    db.close();
  }
}
export function inspectConsoleConfigMigration(file: string) {
  const { manifest, digest, pendingTables } = readSnapshot(file);
  return {
    schema: 'console-config-import-v1',
    manifest,
    digest,
    pendingTables,
    cutoverReady: false,
  };
}
async function readTarget(c: PgQuery) {
  const rows = new Map<string, Row[]>();
  let count = 0,
    bytes = 0;
  for (const t of tables) {
    const columns = t.columns.map((k) =>
      t.name === 'tenants' && k === 'config' ? 'config_source AS config' : k,
    );
    const values = (
      await c.query('SELECT ' + columns.join(',') + ' FROM ' + target(t) + ' LIMIT $1', [
        maxRows + 1,
      ])
    ).rows;
    count += values.length;
    if (count > maxRows) throw Error('Target row budget exceeded');
    const normalized = values.map((v) => normalize(t, v));
    bytes += Buffer.byteLength(JSON.stringify(normalized));
    if (bytes > maxBytes) throw Error('Target byte budget exceeded');
    rows.set(t.name, normalized);
  }
  return manifest(rows);
}
/** Read-only reconciliation under the caller's transaction and migration lock. */
export async function verifyConsoleConfigTarget(c: PgQuery, expectedDigest: string) {
  await c.query('LOCK TABLE ' + tables.map(target).join(',') + ' IN SHARE ROW EXCLUSIVE MODE');
  const marker = (
    await c.query("SELECT source_digest FROM console_pg_migration_imports WHERE id='config-v1'")
  ).rows[0];
  if (marker?.source_digest !== expectedDigest || hash(await readTarget(c)) !== expectedDigest)
    throw Error('Matching unchanged configuration import required');
  if (
    (
      await c.query(
        'SELECT 1 FROM console_pg_tenants WHERE config_source IS NULL OR config<>config_source::jsonb LIMIT 1',
      )
    ).rows.length ||
    (await c.query('SELECT 1 FROM console_pg_projects WHERE revision<>1 LIMIT 1')).rows.length
  )
    throw Error('Configuration target projection mismatch');
}
/** Import exactly eight configuration/discovery tables, atomically into an empty target.
 * Not a whole Console migration. Never merge into existing data or authorize runtime cutover. */
export async function importConsoleConfigSnapshot(
  pool: PgPool,
  file: string,
  expectedDigest: string,
) {
  const source = readSnapshot(file);
  if (!/^[a-f0-9]{64}$/.test(expectedDigest) || source.digest !== expectedDigest)
    throw Error('Reviewed snapshot digest mismatch');
  return pgTransaction(pool, async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(1800513)');
    await c.query(
      'LOCK TABLE ' +
        [...tables.map(target), 'console_pg_migration_imports'].join(',') +
        ' IN SHARE ROW EXCLUSIVE MODE',
    );
    const assertProjection = async () => {
      if (
        (
          await c.query(
            'SELECT 1 FROM console_pg_tenants WHERE config_source IS NULL OR config<>config_source::jsonb LIMIT 1',
          )
        ).rows.length
      )
        throw Error('Target configuration projection mismatch');
      if (
        (await c.query('SELECT 1 FROM console_pg_projects WHERE revision<>1 LIMIT 1')).rows.length
      )
        throw Error('Target project revisions changed');
    };
    const marker = (
      await c.query("SELECT source_digest FROM console_pg_migration_imports WHERE id='config-v1'")
    ).rows[0];
    if (marker) {
      if (marker.source_digest !== source.digest || hash(await readTarget(c)) !== source.digest)
        throw Error('Existing import or target data differs');
      await assertProjection();
      return {
        digest: source.digest,
        manifest: source.manifest,
        pendingTables: source.pendingTables,
        replayed: true,
        cutoverReady: false,
      };
    }
    for (const t of tables) {
      if ((await c.query('SELECT 1 FROM ' + target(t) + ' LIMIT 1')).rows.length)
        throw Error('Configuration target is not empty');
      for (const row of source.rows.get(t.name)!) {
        const columns = t.name === 'tenants' ? [...t.columns, 'config_source'] : t.columns;
        const values = columns.map((k) => row[k === 'config_source' ? 'config' : k]);
        const params = columns.map(
          (k, i) => '$' + (i + 1) + (t.name === 'tenants' && k === 'config' ? '::jsonb' : ''),
        );
        await c.query(
          'INSERT INTO ' +
            target(t) +
            '(' +
            columns.join(',') +
            ') VALUES(' +
            params.join(',') +
            ')',
          values,
        );
      }
    }
    if (hash(await readTarget(c)) !== source.digest) throw Error('Target reconciliation mismatch');
    // Ensure JSONB and original JSON text agree, while preserving exact text for existing digests.
    await assertProjection();
    await c.query(
      "INSERT INTO console_pg_migration_imports(id,source_digest,manifest) VALUES('config-v1',$1,$2::jsonb)",
      [source.digest, JSON.stringify(source.manifest)],
    );
    return {
      digest: source.digest,
      manifest: source.manifest,
      pendingTables: source.pendingTables,
      replayed: false,
      cutoverReady: false,
    };
  });
}
