import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  inspectConsoleControlMigration,
  verifyConsoleControlTarget,
} from '../../postgres-control-migration.js';
import { pgTransaction, type PgPool, type PgQuery } from '../../postgres-repository.js';
type Row = Record<string, string | null>;
const tables = [
  {
    source: 'developer_teams',
    target: 'console_pg_release_teams',
    columns: ['project_id', 'id'],
    keys: ['project_id', 'id'],
  },
  {
    source: 'catalog_components',
    target: 'console_pg_release_components',
    columns: ['project_id', 'id', 'name', 'owner', 'status'],
    keys: ['project_id', 'id'],
  },
  {
    source: 'catalog_dependencies',
    target: 'console_pg_release_dependencies',
    columns: ['project_id', 'source_id', 'target_id'],
    keys: ['project_id', 'source_id', 'target_id'],
  },
  {
    source: 'idp_applications',
    target: 'console_pg_release_apps',
    columns: ['project_id', 'id', 'release_id', 'state'],
    sourceColumns: ['project_id', 'id', 'release AS release_id', 'state'],
    keys: ['project_id', 'id'],
  },
  {
    source: 'idp_operations',
    target: 'console_pg_release_operations',
    columns: ['project_id', 'id', 'app_id', 'state'],
    sourceColumns: ['project_id', 'id', 'app AS app_id', 'state'],
    keys: ['project_id', 'id'],
  },
] as const;
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const maxRows = 20000,
  maxBytes = 32 * 1024 * 1024;
function normalize(columns: readonly string[], r: Record<string, unknown>): Row {
  const result: Row = {};
  for (const k of columns) {
    const v = r[k];
    if (typeof v !== 'string' && !(k === 'release_id' && v === null))
      throw Error('Invalid release reference field');
    result[k] = v as string | null;
  }
  return result;
}
function order(rows: Row[], keys: readonly string[]) {
  return rows.sort((a, b) => {
    for (const k of keys) {
      const x = a[k],
        y = b[k];
      if (x !== y) return String(x) < String(y) ? -1 : 1;
    }
    return 0;
  });
}
const projection = (data: Map<string, Row[]>) =>
  tables.map((t) => ({
    table: t.source,
    count: data.get(t.source)!.length,
    digest: hash(order(data.get(t.source)!, t.keys)),
  }));
function readSource(file: string) {
  const control = inspectConsoleControlMigration(file),
    db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec('BEGIN');
    const projects = db
      .prepare('SELECT id FROM projects ORDER BY id LIMIT ?')
      .all(maxRows + 1)
      .map((r) => String(r.id));
    if (projects.length > maxRows) throw Error('Project budget exceeded');
    const data = new Map<string, Row[]>();
    let count = 0,
      bytes = 0;
    for (const t of tables) {
      if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t.source))
        throw Error('Missing source release reference table ' + t.source);
      const cols = 'sourceColumns' in t ? t.sourceColumns : t.columns;
      const rows = db
        .prepare('SELECT ' + cols.join(',') + ' FROM ' + t.source + ' LIMIT ?')
        .all(maxRows + 1)
        .map((r) => normalize(t.columns, r));
      count += rows.length;
      bytes += Buffer.byteLength(JSON.stringify(rows));
      if (
        count > maxRows ||
        bytes > maxBytes ||
        rows.some((r) => !projects.includes(r.project_id!))
      )
        throw Error('Release reference snapshot exceeds budget or project scope');
      data.set(t.source, rows);
    }
    const manifest = projection(data),
      digest = hash([control.configDigest, control.digest, projects, manifest]);
    db.exec('COMMIT');
    return {
      data,
      projects,
      manifest,
      configDigest: control.configDigest,
      controlDigest: control.digest,
      digest,
    };
  } finally {
    db.close();
  }
}
export function inspectReleaseReferences(file: string) {
  const s = readSource(file);
  return {
    schema: 'console-release-reference-import-v1',
    configDigest: s.configDigest,
    controlDigest: s.controlDigest,
    digest: s.digest,
    projectCount: s.projects.length,
    manifest: s.manifest,
    cutoverReady: false,
  };
}
async function targetProjection(c: PgQuery) {
  const data = new Map<string, Row[]>();
  let count = 0,
    bytes = 0;
  for (const t of tables) {
    const rows = (
      await c.query('SELECT ' + t.columns.join(',') + ' FROM ' + t.target + ' LIMIT $1', [
        maxRows + 1,
      ])
    ).rows.map((r) => normalize(t.columns, r));
    count += rows.length;
    bytes += Buffer.byteLength(JSON.stringify(rows));
    if (count > maxRows || bytes > maxBytes) throw Error('Target reference budget exceeded');
    data.set(t.source, rows);
  }
  const authorities = (
    await c.query(
      'SELECT project_id,state FROM console_pg_release_authorities ORDER BY project_id LIMIT $1',
      [maxRows + 1],
    )
  ).rows;
  if (authorities.length > maxRows || authorities.some((r) => r.state !== 'staged'))
    throw Error('Release authority target is not staged');
  return {
    manifest: projection(data),
    projects: authorities.map((r) => String(r.project_id)).sort(),
  };
}
/** Migrate safety projections only, not full team/catalog/application domains.
 * A staged import cannot authorize publishing/archival. Never turn it into a
 * runtime flag without migrating and fencing every authoritative writer. */
export async function importReleaseReferences(pool: PgPool, file: string, expectedDigest: string) {
  const s = readSource(file);
  if (!/^[a-f0-9]{64}$/.test(expectedDigest) || s.digest !== expectedDigest)
    throw Error('Reviewed release reference digest mismatch');
  return pgTransaction(pool, async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(1800513)');
    await verifyConsoleControlTarget(c, s.configDigest, s.controlDigest);
    const targets = [...tables.map((t) => t.target), 'console_pg_release_authorities'];
    await c.query('LOCK TABLE ' + targets.join(',') + ' IN SHARE ROW EXCLUSIVE MODE');
    const assertProjection = async () => {
      const p = await targetProjection(c);
      if (hash([s.configDigest, s.controlDigest, p.projects, p.manifest]) !== s.digest)
        throw Error('Release reference projection mismatch');
    };
    const marker = (
      await c.query(
        "SELECT source_digest FROM console_pg_migration_imports WHERE id='release-references-v1'",
      )
    ).rows[0];
    if (marker) {
      if (marker.source_digest !== s.digest)
        throw Error('Different release reference import exists');
      await assertProjection();
      return { ...inspectProjection(s), replayed: true };
    }
    for (const table of targets)
      if ((await c.query('SELECT 1 FROM ' + table + ' LIMIT 1')).rows.length)
        throw Error('Release reference target must be empty');
    for (const p of s.projects)
      await c.query("INSERT INTO console_pg_release_authorities VALUES($1,'staged')", [p]);
    for (const t of tables)
      for (const row of s.data.get(t.source)!) {
        await c.query(
          'INSERT INTO ' +
            t.target +
            '(' +
            t.columns.join(',') +
            ') VALUES(' +
            t.columns.map((_, i) => '$' + (i + 1)).join(',') +
            ')',
          t.columns.map((k) => row[k]),
        );
      }
    await assertProjection();
    await c.query(
      "INSERT INTO console_pg_migration_imports(id,source_digest,manifest) VALUES('release-references-v1',$1,$2::jsonb)",
      [s.digest, JSON.stringify(s.manifest)],
    );
    return { ...inspectProjection(s), replayed: false };
  });
}
function inspectProjection(s: ReturnType<typeof readSource>) {
  return {
    schema: 'console-release-reference-import-v1',
    configDigest: s.configDigest,
    controlDigest: s.controlDigest,
    digest: s.digest,
    projectCount: s.projects.length,
    manifest: s.manifest,
    cutoverReady: false,
  };
}
