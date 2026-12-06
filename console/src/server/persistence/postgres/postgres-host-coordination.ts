import { pgTransaction, type PgPool, type PgQuery } from './postgres-repository.js';
const key = /^[a-zA-Z0-9][a-zA-Z0-9_.:@-]{0,199}$/;
const ttl = (n: number) => {
  if (!Number.isSafeInteger(n) || n < 1000 || n > 120000)
    throw Error('Invalid worker lease duration');
  return n;
};
const identity = (scope: string, owner: string) => {
  if (!key.test(scope) || !key.test(owner)) throw Error('Invalid worker identity');
};
type Lease = { scope: string; owner: string; fence: string };
function validate(l: Lease) {
  identity(l.scope, l.owner);
  if (!/^[1-9][0-9]{0,18}$/.test(l.fence)) throw Error('Invalid fence');
}
const leaseRow = (scope: string, owner: string, row: Record<string, unknown> | undefined) =>
  row ? { scope, owner, fence: String(row.fence) } : null;
/** Database-clock leases with monotonically increasing fencing tokens.
 * Lease expiry is NOT proof that a former worker stopped an external side effect.
 * Only use fencedTransaction for internal DB writes; external providers require
 * independent native fencing or durable at-most-once dispatch and reconciliation. */
export function postgresWorkerLeases(pool: PgPool) {
  return {
    async acquire(scope: string, owner: string, durationMs: number) {
      identity(scope, owner);
      ttl(durationMs);
      const r = await pool.query(
        `INSERT INTO console_pg_worker_leases(scope,owner,fence,expires_at)
     VALUES($1,$2,1,clock_timestamp()+$3::bigint*interval '1 millisecond')
     ON CONFLICT(scope) DO UPDATE SET owner=excluded.owner,fence=console_pg_worker_leases.fence+1,
       expires_at=clock_timestamp()+$3::bigint*interval '1 millisecond'
     WHERE console_pg_worker_leases.expires_at<=clock_timestamp() RETURNING fence::text AS fence`,
        [scope, owner, durationMs],
      );
      return leaseRow(scope, owner, r.rows[0]);
    },
    async renew(l: Lease, durationMs: number) {
      validate(l);
      ttl(durationMs);
      return (
        (
          await pool.query(
            "UPDATE console_pg_worker_leases SET expires_at=clock_timestamp()+$4::bigint*interval '1 millisecond' WHERE scope=$1 AND owner=$2 AND fence=$3::bigint AND expires_at>clock_timestamp()",
            [l.scope, l.owner, l.fence, durationMs],
          )
        ).rowCount === 1
      );
    },
    async release(l: Lease) {
      validate(l);
      // Keep the row and its monotonic counter; no ABA after release or restart.
      return (
        (
          await pool.query(
            'UPDATE console_pg_worker_leases SET expires_at=clock_timestamp() WHERE scope=$1 AND owner=$2 AND fence=$3::bigint AND expires_at>clock_timestamp()',
            [l.scope, l.owner, l.fence],
          )
        ).rowCount === 1
      );
    },
    async fencedTransaction<T>(l: Lease, write: (c: PgQuery) => Promise<T>) {
      validate(l);
      return pgTransaction(pool, async (c) => {
        const current = (
          await c.query(
            'SELECT owner,fence::text AS fence FROM console_pg_worker_leases WHERE scope=$1 FOR UPDATE',
            [l.scope],
          )
        ).rows[0];
        if (
          !current ||
          current.owner !== l.owner ||
          current.fence !== l.fence ||
          !(
            await c.query(
              'SELECT 1 FROM console_pg_worker_leases WHERE scope=$1 AND expires_at>clock_timestamp()',
              [l.scope],
            )
          ).rows.length
        )
          throw Error('Current worker fence required');
        return write(c);
      });
    },
  };
}
/** One deployment-wide budget across replicas; use DB time, not host time.
 * Different maximums for the same scope are not permitted by the deployment contract. */
export function postgresIngressBudget(pool: PgPool, scope: string, maximum = 600) {
  if (!key.test(scope) || !Number.isSafeInteger(maximum) || maximum < 1 || maximum > 600)
    throw Error('Invalid shared ingress policy');
  return async () => {
    // Bound the count even on denial; calculate the retry window using database time.
    const result = await pool.query(
      `WITH t AS MATERIALIZED (SELECT floor(extract(epoch FROM clock_timestamp())/60)::bigint AS w)
    INSERT INTO console_pg_ingress_budget(scope,"window",hits,maximum) SELECT $1,w,1,$2 FROM t
    ON CONFLICT(scope) DO UPDATE SET "window"=greatest(console_pg_ingress_budget."window",excluded."window"),
      hits=CASE WHEN excluded."window">console_pg_ingress_budget."window" THEN 1 ELSE least(console_pg_ingress_budget.hits+1,$2::bigint+1) END
    WHERE console_pg_ingress_budget.maximum=excluded.maximum
    RETURNING hits, greatest(1,ceil(("window"+1)*60-extract(epoch FROM clock_timestamp()))) AS retry_after`,
      [scope, maximum],
    );
    const row = result.rows[0];
    if (!row) throw Error('Shared ingress budget unavailable');
    return { allowed: Number(row.hits) <= maximum, retryAfter: Number(row.retry_after) };
  };
}

/** Single bounded database-only worker tick. Holds the fence through the write
 * transaction; a losing host performs no work. Do not use for external dispatch. */
export async function runFencedDatabaseTick<T>(
  pool: PgPool,
  scope: string,
  owner: string,
  durationMs: number,
  write: (connection: PgQuery) => Promise<T>,
) {
  const leases = postgresWorkerLeases(pool),
    lease = await leases.acquire(scope, owner, durationMs);
  if (!lease) return { ran: false as const };
  try {
    return {
      ran: true as const,
      result: await leases.fencedTransaction(lease, write),
      fence: lease.fence,
    };
  } finally {
    await leases.release(lease);
  }
}
