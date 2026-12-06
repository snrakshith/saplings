import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { pgTransaction, type PgPool, type PgQuery } from '../../postgres-repository.js';

const columns = 'id,at,actor,method,action,project,tenant,environment,status,request_id';
const maxRows = 100000,
  maxBytes = 64 * 1024 * 1024;
type Event = {
  id: number;
  at: string;
  actor: string;
  method: string;
  action: string;
  project: string | null;
  tenant: string | null;
  environment: string | null;
  status: number | null;
  request_id: string;
};
type Checkpoint = { destination: string; cursor: number };
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
function number(v: unknown): number {
  const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0)
    throw Error('Invalid audit integer');
  return n;
}
function str(v: unknown): string {
  if (typeof v !== 'string' || v.includes('\0')) throw Error('Invalid audit text');
  return v;
}
function nullable(v: unknown): string | null {
  return v === null ? null : str(v);
}
function event(r: Record<string, unknown>): Event {
  const id = number(r.id),
    status = r.status === null ? null : number(r.status);
  if (id < 1 || (status !== null && (status < 100 || status > 599)))
    throw Error('Invalid audit event');
  return {
    id,
    at: str(r.at),
    actor: str(r.actor),
    method: str(r.method),
    action: str(r.action),
    project: nullable(r.project),
    tenant: nullable(r.tenant),
    environment: nullable(r.environment),
    status,
    request_id: str(r.request_id),
  };
}
function checkpoint(r: Record<string, unknown>): Checkpoint {
  const destination = str(r.destination);
  if (!/^[a-zA-Z0-9_.-]{1,64}$/.test(destination)) throw Error('Invalid audit destination');
  return { destination, cursor: number(r.cursor) };
}
function snapshot(events: Event[], checkpoints: Checkpoint[]) {
  if (
    events.length > maxRows ||
    checkpoints.length > maxRows ||
    events.some((r, i) => r.id !== i + 1) ||
    checkpoints.some((r) => r.cursor > events.length)
  )
    throw Error('Audit history is not contiguous or checkpoint exceeds history');
  checkpoints.sort((a, b) =>
    a.destination < b.destination ? -1 : a.destination > b.destination ? 1 : 0,
  );
  if (new Set(checkpoints.map((r) => r.destination)).size !== checkpoints.length)
    throw Error('Duplicate audit destination');
  const manifest = {
    eventCount: events.length,
    lastId: events.length,
    eventsDigest: hash(events),
    checkpointCount: checkpoints.length,
    checkpointsDigest: hash(checkpoints),
  };
  return { events, checkpoints, manifest, digest: hash(['console-audit-import-v1', manifest]) };
}
function readSource(file: string) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec('BEGIN');
    const events: Event[] = [],
      checkpoints: Checkpoint[] = [];
    let bytes = 0;
    for (const row of db
      .prepare('SELECT ' + columns + ' FROM console_audit ORDER BY id LIMIT ?')
      .iterate(maxRows + 1)) {
      const e = event(row);
      events.push(e);
      bytes += Buffer.byteLength(JSON.stringify(e));
      if (events.length > maxRows || bytes > maxBytes)
        throw Error('Audit snapshot budget exceeded');
    }
    if (
      db
        .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='console_audit_delivery'")
        .get()
    ) {
      for (const row of db
        .prepare('SELECT destination,cursor FROM console_audit_delivery LIMIT ?')
        .iterate(maxRows + 1)) {
        const c = checkpoint(row);
        checkpoints.push(c);
        bytes += Buffer.byteLength(JSON.stringify(c));
        if (checkpoints.length > maxRows || bytes > maxBytes)
          throw Error('Audit snapshot budget exceeded');
      }
    }
    const s = snapshot(events, checkpoints);
    db.exec('COMMIT');
    return s;
  } finally {
    db.close();
  }
}
function projection(s: ReturnType<typeof snapshot>) {
  return {
    schema: 'console-audit-import-v1',
    manifest: s.manifest,
    digest: s.digest,
    cutoverReady: false,
  };
}
/** The source must be a frozen, offline backup. This function exports only digests/counts. */
export function inspectAuditMigration(file: string) {
  return projection(readSource(file));
}
async function verify(c: PgQuery, s: ReturnType<typeof snapshot>) {
  // The caller holds the sequence and table locks. Compare in bounded pages
  // rather than transferring an unbounded audit history from PostgreSQL.
  const events: Event[] = [],
    checkpoints: Checkpoint[] = [];
  let bytes = 0;
  for (let after: number | null = null; ;) {
    const rows = (
      await c.query(
        'SELECT ' +
          columns +
          ' FROM console_pg_audit WHERE ($1::bigint IS NULL OR id>$1) ORDER BY id LIMIT 500',
        [after],
      )
    ).rows;
    if (!rows.length) break;
    for (const row of rows) {
      const e = event(row);
      events.push(e);
      bytes += Buffer.byteLength(JSON.stringify(e));
      if (events.length > maxRows || bytes > maxBytes) throw Error('Audit target budget exceeded');
      after = e.id;
    }
  }
  for (let after: string | null = null; ;) {
    const rows = (
      await c.query(
        'SELECT destination,cursor FROM console_pg_audit_delivery WHERE ($1::text IS NULL OR destination COLLATE "C">$1) ORDER BY destination COLLATE "C" LIMIT 500',
        [after],
      )
    ).rows;
    if (!rows.length) break;
    for (const row of rows) {
      const d = checkpoint(row);
      checkpoints.push(d);
      bytes += Buffer.byteLength(JSON.stringify(d));
      if (checkpoints.length > maxRows || bytes > maxBytes)
        throw Error('Audit target budget exceeded');
      after = d.destination;
    }
  }
  const seq = (await c.query('SELECT last_id FROM console_pg_audit_sequence WHERE singleton=true'))
    .rows[0];
  if (
    number(seq?.last_id) !== s.manifest.lastId ||
    snapshot(events, checkpoints).digest !== s.digest
  )
    throw Error('Audit target reconciliation mismatch');
}
/** Preserve original IDs, delivery cursors and sink idempotency keys. An
 * unchanged replay is allowed; a live/advanced target is never overwritten.
 * No runtime switch, source mutation or reset of append-only audit tables. */
export async function importAuditSnapshot(pool: PgPool, file: string, expectedDigest: string) {
  const s = readSource(file);
  if (!/^[a-f0-9]{64}$/.test(expectedDigest) || s.digest !== expectedDigest)
    throw Error('Reviewed audit snapshot digest mismatch');
  return pgTransaction(pool, async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(1800514)');
    // Same ordering as appendConsoleAudit: acquire the sequence row first.
    const seq = (
      await c.query('SELECT last_id FROM console_pg_audit_sequence WHERE singleton=true FOR UPDATE')
    ).rows[0];
    await c.query(
      'LOCK TABLE console_pg_audit,console_pg_audit_delivery IN SHARE ROW EXCLUSIVE MODE',
    );
    const marker = (
      await c.query("SELECT source_digest FROM console_pg_migration_imports WHERE id='audit-v1'")
    ).rows[0];
    if (marker) {
      if (marker.source_digest !== s.digest) throw Error('Different audit import already exists');
      await verify(c, s);
      return { ...projection(s), replayed: true };
    }
    if (
      number(seq?.last_id) !== 0 ||
      (await c.query('SELECT 1 FROM console_pg_audit LIMIT 1')).rows.length ||
      (await c.query('SELECT 1 FROM console_pg_audit_delivery LIMIT 1')).rows.length
    )
      throw Error('Audit import requires an empty target');
    for (const e of s.events)
      await c.query(
        'INSERT INTO console_pg_audit(' + columns + ') VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
        [
          e.id,
          e.at,
          e.actor,
          e.method,
          e.action,
          e.project,
          e.tenant,
          e.environment,
          e.status,
          e.request_id,
        ],
      );
    for (const d of s.checkpoints)
      await c.query('INSERT INTO console_pg_audit_delivery(destination,cursor) VALUES($1,$2)', [
        d.destination,
        d.cursor,
      ]);
    if (
      (
        await c.query('UPDATE console_pg_audit_sequence SET last_id=$1 WHERE singleton=true', [
          s.manifest.lastId,
        ])
      ).rowCount !== 1
    )
      throw Error('Audit sequence unavailable');
    await verify(c, s);
    await c.query(
      "INSERT INTO console_pg_migration_imports(id,source_digest,manifest) VALUES('audit-v1',$1,$2::jsonb)",
      [s.digest, JSON.stringify(s.manifest)],
    );
    return { ...projection(s), replayed: false };
  });
}
