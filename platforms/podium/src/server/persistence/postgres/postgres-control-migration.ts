import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  inspectConsoleConfigMigration,
  verifyConsoleConfigTarget,
} from '../../postgres-config-migration.js';
import { pgTransaction, type PgPool, type PgQuery } from '../../postgres-repository.js';
type Scalar = string | number | null;
type Row = Record<string, Scalar>;
type Table = { name: string; columns: string[]; keys: string[]; numbers?: string[] };
const tables: Table[] = [
  {
    name: 'console_operator_grants',
    columns: [
      'id',
      'label',
      'role',
      'projects',
      'environments',
      'digest',
      'created_at',
      'expires_at',
      'revoked_at',
    ],
    keys: ['id'],
    numbers: ['created_at', 'expires_at', 'revoked_at'],
  },
  {
    name: 'console_emergency_requests',
    columns: [
      'id',
      'project',
      'environment',
      'requester',
      'reason',
      'expires',
      'approver',
      'grant_id',
      'revoked',
    ],
    keys: ['id'],
    numbers: ['expires', 'revoked'],
  },
  {
    name: 'software_releases',
    columns: [
      'project_id',
      'id',
      'name',
      'version',
      'owner',
      'profile',
      'digest',
      'file_count',
      'revision',
      'status',
      'created_by',
      'created_at',
      'decided_by',
      'decided_at',
    ],
    keys: ['project_id', 'id'],
    numbers: ['file_count', 'revision'],
  },
  {
    name: 'software_release_sources',
    columns: ['project_id', 'release_id', 'plan'],
    keys: ['project_id', 'release_id'],
  },
  {
    name: 'software_release_events',
    columns: ['project_id', 'release_id', 'revision', 'action', 'actor', 'at'],
    keys: ['project_id', 'release_id', 'revision'],
    numbers: ['revision'],
  },
];
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const maxRows = 10000,
  maxBytes = 64 * 1024 * 1024;
const targets = [
  'console_pg_grants',
  'console_pg_emergency_requests',
  'console_pg_releases',
  'console_pg_release_events',
];
function normalize(t: Table, r: Record<string, unknown>): Row {
  const out: Row = {};
  for (const k of t.columns) {
    const v = r[k];
    if (
      v === null &&
      ['revoked_at', 'revoked', 'approver', 'grant_id', 'decided_by', 'decided_at'].includes(k)
    ) {
      out[k] = null;
      continue;
    }
    if (t.numbers?.includes(k)) {
      const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v;
      if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0)
        throw Error('Invalid control snapshot number');
      out[k] = n;
    } else {
      if (typeof v !== 'string') throw Error('Invalid control snapshot field');
      out[k] = v;
    }
  }
  return out;
}
const ordered = (t: Table, rows: Row[]) =>
  rows.sort((a, b) => {
    for (const k of t.keys) {
      if (a[k] !== b[k]) return a[k]! < b[k]! ? -1 : 1;
    }
    return 0;
  });
const manifest = (data: Map<string, Row[]>) =>
  tables.map((t) => ({
    table: t.name,
    count: data.get(t.name)!.length,
    digest: hash(ordered(t, data.get(t.name)!)),
  }));
function source(file: string) {
  // Configuration and operational migration must use the same frozen, independently verified backup.
  const config = inspectConsoleConfigMigration(file),
    db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec('BEGIN');
    const data = new Map<string, Row[]>();
    let count = 0,
      bytes = 0;
    for (const t of tables) {
      const exists = db
        .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?")
        .get(t.name);
      if (!exists && t.name !== 'console_emergency_requests')
        throw Error('Missing source table ' + t.name);
      const rows = exists
        ? db
            .prepare('SELECT ' + t.columns.join(',') + ' FROM ' + t.name + ' LIMIT ?')
            .all(maxRows + 1)
            .map((r) => normalize(t, r))
        : [];
      count += rows.length;
      bytes += Buffer.byteLength(JSON.stringify(rows));
      if (count > maxRows || bytes > maxBytes) throw Error('Control snapshot budget exceeded');
      data.set(t.name, rows);
    }
    const grants = data.get('console_operator_grants')!,
      requests = data.get('console_emergency_requests')!,
      releases = data.get('software_releases')!,
      sources = data.get('software_release_sources')!,
      events = data.get('software_release_events')!;
    for (const g of grants) {
      const projects = JSON.parse(String(g.projects)),
        environments = JSON.parse(String(g.environments));
      if (
        !Array.isArray(projects) ||
        !projects.length ||
        projects.some((p) => typeof p !== 'string') ||
        !Array.isArray(environments) ||
        !environments.length ||
        environments.some((e) => typeof e !== 'string') ||
        !['viewer', 'editor', 'operator'].includes(String(g.role)) ||
        !/^[a-f0-9]{64}$/.test(String(g.digest)) ||
        Number(g.expires_at) <= Number(g.created_at)
      )
        throw Error('Invalid managed grant snapshot');
    }
    if (requests.some((r) => r.grant_id !== null && !grants.some((g) => g.id === r.grant_id)))
      throw Error('Emergency grant reference missing');
    for (const r of releases) {
      const plan = sources.find((s) => s.project_id === r.project_id && s.release_id === r.id);
      if (plan && sha(String(plan.plan)) !== r.digest)
        throw Error('Release source integrity mismatch');
      if (plan) JSON.parse(String(plan.plan));
      if (Number(r.revision) < 1 || !['draft', 'published', 'archived'].includes(String(r.status)))
        throw Error('Invalid release state');
      const history = events
        .filter((e) => e.project_id === r.project_id && e.release_id === r.id)
        .sort((a, b) => Number(a.revision) - Number(b.revision));
      if (
        history.length !== Number(r.revision) ||
        history.some(
          (e, i) =>
            Number(e.revision) !== i + 1 ||
            !['create', 'publish', 'archive'].includes(String(e.action)),
        ) ||
        history[0]?.action !== 'create'
      )
        throw Error('Incomplete release event history');
    }
    const m = manifest(data);
    db.exec('COMMIT');
    return { data, manifest: m, configDigest: config.digest, digest: hash([config.digest, m]) };
  } finally {
    db.close();
  }
}
export function inspectConsoleControlMigration(file: string) {
  const s = source(file);
  return {
    schema: 'console-control-import-v1',
    configDigest: s.configDigest,
    digest: s.digest,
    manifest: s.manifest,
    cutoverReady: false,
  };
}
async function targetManifest(c: PgQuery) {
  const queries = [
    "SELECT id,metadata->>'label' AS label,metadata->>'role' AS role,metadata->>'projectsRaw' AS projects,metadata->>'environmentsRaw' AS environments,digest,metadata->>'createdAt' AS created_at,expires AS expires_at,revoked AS revoked_at FROM console_pg_grants",
    'SELECT id,project,environment,requester,reason,expires,approver,grant_id,revoked FROM console_pg_emergency_requests',
    'SELECT project_id,id,name,version,owner,profile,digest,file_count,revision,status,created_by,created_at_source AS created_at,decided_by,decided_at_source AS decided_at FROM console_pg_releases',
    'SELECT project_id,id AS release_id,plan FROM console_pg_releases WHERE plan IS NOT NULL',
    'SELECT project_id,release_id,revision,action,actor,at_source AS at FROM console_pg_release_events',
  ];
  const data = new Map<string, Row[]>();
  let count = 0,
    bytes = 0;
  for (let i = 0; i < tables.length; i++) {
    const t = tables[i]!,
      rows = (await c.query(queries[i]! + ' LIMIT $1', [maxRows + 1])).rows.map((r) =>
        normalize(t, r),
      );
    count += rows.length;
    bytes += Buffer.byteLength(JSON.stringify(rows));
    if (count > maxRows || bytes > maxBytes) throw Error('Target control snapshot budget exceeded');
    data.set(t.name, rows);
  }
  // Verify metadata used by the future runtime agrees with the exact imported legacy data.
  if (
    (
      await c.query(
        "SELECT 1 FROM console_pg_grants WHERE metadata->>'id' IS DISTINCT FROM id OR metadata->'projects' IS DISTINCT FROM (metadata->>'projectsRaw')::jsonb OR metadata->'environments' IS DISTINCT FROM (metadata->>'environmentsRaw')::jsonb OR revision<>1 LIMIT 1",
      )
    ).rows.length
  )
    throw Error('Grant projection mismatch');
  if (
    (
      await c.query(
        'SELECT 1 FROM console_pg_release_events WHERE at_source IS NULL OR at<>at_source::timestamptz LIMIT 1',
      )
    ).rows.length
  )
    throw Error('Release event timestamp mismatch');
  return manifest(data);
}
/** Reconcile a previously imported control snapshot while holding the migration
 * advisory lock in the caller's transaction. Never use an import marker alone. */
export async function verifyConsoleControlTarget(
  c: PgQuery,
  configDigest: string,
  controlDigest: string,
) {
  await c.query(
    'LOCK TABLE ' +
      [...targets, 'console_pg_migration_imports'].join(',') +
      ' IN SHARE ROW EXCLUSIVE MODE',
  );
  await verifyConsoleConfigTarget(c, configDigest);
  const marker = (
    await c.query("SELECT source_digest FROM console_pg_migration_imports WHERE id='control-v1'")
  ).rows[0];
  if (
    marker?.source_digest !== controlDigest ||
    hash([configDigest, await targetManifest(c)]) !== controlDigest
  )
    throw Error('Matching unchanged control import required');
}
/** Offline stage only. No emergency credential is activated and no release publication is enabled.
 * Requires the configuration import from the same frozen backup and an empty operational target. */
export async function importConsoleControlSnapshot(
  pool: PgPool,
  file: string,
  expectedDigest: string,
) {
  const s = source(file);
  if (s.digest !== expectedDigest || !/^[a-f0-9]{64}$/.test(expectedDigest))
    throw Error('Reviewed control snapshot digest mismatch');
  return pgTransaction(pool, async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(1800513)');
    await c.query(
      'LOCK TABLE ' +
        [...targets, 'console_pg_migration_imports'].join(',') +
        ' IN SHARE ROW EXCLUSIVE MODE',
    );
    await verifyConsoleConfigTarget(c, s.configDigest);
    const previous = (
      await c.query("SELECT source_digest FROM console_pg_migration_imports WHERE id='control-v1'")
    ).rows[0];
    if (previous) {
      if (
        previous.source_digest !== s.digest ||
        hash([s.configDigest, await targetManifest(c)]) !== s.digest
      )
        throw Error('Existing control import differs');
      return { digest: s.digest, manifest: s.manifest, replayed: true, cutoverReady: false };
    }
    for (const table of targets)
      if ((await c.query('SELECT 1 FROM ' + table + ' LIMIT 1')).rows.length)
        throw Error('Control target must be empty');
    for (const g of s.data.get('console_operator_grants')!) {
      const metadata = {
        id: g.id,
        label: g.label,
        role: g.role,
        projects: JSON.parse(String(g.projects)),
        environments: JSON.parse(String(g.environments)),
        projectsRaw: g.projects,
        environmentsRaw: g.environments,
        createdAt: g.created_at,
      };
      await c.query(
        'INSERT INTO console_pg_grants(id,metadata,digest,expires,revoked) VALUES($1,$2::jsonb,$3,$4,$5)',
        [g.id, JSON.stringify(metadata), g.digest, g.expires_at, g.revoked_at],
      );
    }
    for (const r of s.data.get('console_emergency_requests')!)
      await c.query(
        'INSERT INTO console_pg_emergency_requests(id,project,environment,requester,reason,expires,approver,grant_id,revoked) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
        [
          r.id,
          r.project,
          r.environment,
          r.requester,
          r.reason,
          r.expires,
          r.approver,
          r.grant_id,
          r.revoked,
        ],
      );
    for (const r of s.data.get('software_releases')!) {
      const plan =
        s.data
          .get('software_release_sources')!
          .find((p) => p.project_id === r.project_id && p.release_id === r.id)?.plan ?? null;
      await c.query(
        'INSERT INTO console_pg_releases(project_id,id,name,version,owner,profile,digest,plan,created_by,status,revision,file_count,created_at_source,decided_by,decided_at_source) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)',
        [
          r.project_id,
          r.id,
          r.name,
          r.version,
          r.owner,
          r.profile,
          r.digest,
          plan,
          r.created_by,
          r.status,
          r.revision,
          r.file_count,
          r.created_at,
          r.decided_by,
          r.decided_at,
        ],
      );
    }
    for (const r of s.data.get('software_release_events')!)
      await c.query(
        'INSERT INTO console_pg_release_events(project_id,release_id,revision,action,actor,at,at_source) VALUES($1,$2,$3,$4,$5,$6::text::timestamptz,$6)',
        [r.project_id, r.release_id, r.revision, r.action, r.actor, r.at],
      );
    if (hash([s.configDigest, await targetManifest(c)]) !== s.digest)
      throw Error('Control import reconciliation failed');
    await c.query(
      "INSERT INTO console_pg_migration_imports(id,source_digest,manifest) VALUES('control-v1',$1,$2::jsonb)",
      [s.digest, JSON.stringify(s.manifest)],
    );
    return { digest: s.digest, manifest: s.manifest, replayed: false, cutoverReady: false };
  });
}
