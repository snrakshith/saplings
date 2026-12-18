import type { Event, Scope } from '@saplings/sdk/miner';
import { eq, and, gt, asc, sql, or } from 'drizzle-orm';
import { pgTable, text, jsonb, primaryKey, timestamp } from 'drizzle-orm/pg-core';
import type { ResourceCursor, ResourceRecord, Store } from '@saplings/sdk';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
export const saplingRecords = pgTable(
  'sapling_records',
  {
    tenantId: text('tenant_id').notNull(),
    collection: text('collection').notNull(),
    id: text('id').notNull(),
    body: jsonb('body').$type<Record<string, unknown>>().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.collection, t.id] })],
);
/** Use a non-owner, non-BYPASSRLS DB role. Every operation is tenant-scoped in its own transaction or the supplied transaction. */
export class DrizzleStore implements Store {
  constructor(
    private db: NodePgDatabase<any>,
    private scope?: string,
  ) {}
  private active = true;
  private check(tenant: string) {
    if (!this.active) throw Error('Transaction is closed');
    if (!tenant || tenant.length > 200 || (this.scope !== undefined && this.scope !== tenant))
      throw Error('Invalid transaction tenant');
  }
  async transaction<T>(tenantId: string, work: (tx: Store) => Promise<T>): Promise<T> {
    this.check(tenantId);
    if (this.scope !== undefined) return work(this);
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('sapling.tenant_id', ${tenantId}, true)`);
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${tenantId}, 0))`);
      const scoped = new DrizzleStore(tx as unknown as NodePgDatabase<any>, tenantId);
      try {
        return await work(scoped);
      } finally {
        scoped.active = false;
      }
    });
  }
  private async scoped<T>(
    tenant: string,
    work: (db: NodePgDatabase<any>) => Promise<T>,
  ): Promise<T> {
    this.check(tenant);
    if (this.scope !== undefined) return work(this.db);
    return this.transaction(tenant, (tx) => work((tx as DrizzleStore).db));
  }
  private async scopedRead<T>(
    tenant: string,
    work: (db: NodePgDatabase<any>) => Promise<T>,
  ): Promise<T> {
    this.check(tenant);
    if (this.scope !== undefined) return work(this.db);
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('sapling.tenant_id', ${tenant}, true)`);
      return work(tx as unknown as NodePgDatabase<any>);
    });
  }
  async health() {
    if (!this.active) throw Error('Transaction is closed');
    const r = await this.db.execute(
      sql`SELECT NOT (r.rolsuper OR r.rolbypassrls OR pg_has_role(current_user,c.relowner,'MEMBER')) AND c.relrowsecurity AND c.relforcerowsecurity AS safe FROM pg_roles r CROSS JOIN pg_class c WHERE r.rolname=current_user AND c.oid='sapling_records'::regclass`,
    );
    if (r.rows[0]?.safe !== true) throw Error('Unsafe PostgreSQL runtime role or disabled RLS');
  }
  private limit(n: number) {
    if (!Number.isInteger(n) || n < 1 || n > 500) throw Error('Invalid page limit');
  }
  async search<T>(
    tenantId: string,
    collection: string,
    query: string,
    fields: string[],
    limit: number,
  ) {
    this.limit(limit);
    if (!fields.length || fields.length > 12 || query.length > 200) throw Error('Invalid search');
    return this.scopedRead(tenantId, async (db) => {
      const matches = fields.map(
        (f) => sql`strpos(lower(${saplingRecords.body}->>${f}),${query})>0`,
      );
      const rows = await db
        .select({ body: saplingRecords.body })
        .from(saplingRecords)
        .where(
          and(
            eq(saplingRecords.tenantId, tenantId),
            eq(saplingRecords.collection, collection),
            sql`NOT (${saplingRecords.body} ? 'deletedAt')`,
            or(...matches),
          ),
        )
        .orderBy(asc(saplingRecords.id))
        .limit(limit);
      return rows.map((r) => r.body as T);
    });
  }
  /** Explicit public-field search. Caller must authorize the collection and returned records. Migration 0004 required for index acceleration. */
  async fullTextSearch<T>(tenantId: string, collection: string, query: string, limit = 50) {
    this.limit(limit);
    if (typeof query !== 'string' || !query.trim() || query.length > 200)
      throw Error('Invalid full-text query');
    return this.scopedRead(tenantId, async (db) => {
      const vector = sql`to_tsvector('simple'::regconfig, coalesce(${saplingRecords.body}->>'name','') || ' ' || coalesce(${saplingRecords.body}->>'title','') || ' ' || coalesce(${saplingRecords.body}->>'description',''))`;
      const terms = sql`plainto_tsquery('simple'::regconfig, ${query})`;
      const rows = await db
        .select({ body: saplingRecords.body })
        .from(saplingRecords)
        .where(
          and(
            eq(saplingRecords.tenantId, tenantId),
            eq(saplingRecords.collection, collection),
            sql`NOT (${saplingRecords.body} ? 'deletedAt')`,
            sql`${vector} @@ ${terms}`,
          ),
        )
        .orderBy(sql`ts_rank(${vector},${terms}) DESC`, asc(saplingRecords.id))
        .limit(limit);
      return rows.map((r) => r.body as T);
    });
  }
  /** Bounded time-range Scan for Miner's tenant and application partition. */
  async minerEvents(
    scope: Scope,
    collection: string,
    from: number,
    to: number,
    limit: number,
    signal?: AbortSignal,
  ) {
    const expected = 'miner:events:' + JSON.stringify([scope.projectId, scope.environment]);
    if (
      collection !== expected ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 50001 ||
      !Number.isSafeInteger(from) ||
      !Number.isSafeInteger(to)
    )
      throw Error('Invalid Miner query');
    signal?.throwIfAborted();
    try {
      return await this.scopedRead(scope.tenantId, async (db) => {
        signal?.throwIfAborted();
        // Transaction-local server-side cancellation bounds the actual SQL, not just HTTP waiting.
        await db.execute(sql`select set_config('statement_timeout', '3000', true)`);
        signal?.throwIfAborted();
        const time = sql`(body->>'time')::bigint`;
        const rows = await db
          .select({ body: saplingRecords.body })
          .from(saplingRecords)
          .where(
            and(
              eq(saplingRecords.tenantId, scope.tenantId),
              eq(saplingRecords.collection, collection),
              sql`collection LIKE 'miner:events:%' AND jsonb_typeof(body->'time') = 'number'`,
              sql`${time} >= ${from} AND ${time} < ${to}`,
            ),
          )
          .orderBy(asc(time), asc(saplingRecords.id))
          .limit(limit);
        signal?.throwIfAborted();
        return rows.map(({ body }) => body as Event);
      });
    } catch (error) {
      const cause = error as { code?: string; cause?: { code?: string } };
      if (signal?.aborted || cause?.code === '57014' || cause?.cause?.code === '57014') {
        // Preserve the package-neutral error boundary: the Miner budget also observes the signal.
        throw Object.assign(new Error('Miner query deadline exceeded.'), {
          code: 'MINER_QUERY_TIMEOUT',
        });
      }
      throw error;
    }
  }

  async resourcePage(tenantId: string, collection: string, limit: number, after?: ResourceCursor) {
    this.limit(limit);
    const created = sql`coalesce(${saplingRecords.body}->>'createdAt', '') COLLATE "C"`;
    const id = sql`${saplingRecords.id} COLLATE "C"`;
    return this.scopedRead(tenantId, async (db) => {
      const rows = await db
        .select({ body: saplingRecords.body })
        .from(saplingRecords)
        .where(
          and(
            eq(saplingRecords.tenantId, tenantId),
            eq(saplingRecords.collection, collection),
            after ? sql`(${created}, ${id}) > (${after.createdAt}, ${after.id})` : undefined,
          ),
        )
        .orderBy(asc(created), asc(id))
        .limit(limit + 1);
      const items = rows.slice(0, limit).map(({ body }) => body as ResourceRecord);
      if (items.some((item) => typeof item.createdAt !== 'string'))
        throw Error('Resource is missing creation timestamp');
      const last = items.at(-1);
      return {
        items,
        next: rows.length > limit && last ? { createdAt: last.createdAt, id: last.id } : undefined,
      };
    });
  }
  async page<T>(tenantId: string, collection: string, limit: number, after?: string) {
    this.limit(limit);
    return this.scopedRead(tenantId, async (db) => {
      const rows = await db
        .select({ body: saplingRecords.body, id: saplingRecords.id })
        .from(saplingRecords)
        .where(
          and(
            eq(saplingRecords.tenantId, tenantId),
            eq(saplingRecords.collection, collection),
            after ? gt(saplingRecords.id, after) : undefined,
          ),
        )
        .orderBy(asc(saplingRecords.id))
        .limit(limit + 1);
      return {
        items: rows.slice(0, limit).map((r) => r.body as T),
        next: rows.length > limit ? rows[limit - 1].id : undefined,
      };
    });
  }
  async put<T extends { id: string }>(tenantId: string, collection: string, record: T) {
    return this.scoped(tenantId, async (db) => {
      const q = db
        .insert(saplingRecords)
        .values({ tenantId, collection, id: record.id, body: record as Record<string, unknown> });
      if (collection === 'audit' || collection === 'audit-evidence') {
        await q;
        return;
      }
      await q.onConflictDoUpdate({
        target: [saplingRecords.tenantId, saplingRecords.collection, saplingRecords.id],
        set: { body: record as Record<string, unknown>, updatedAt: new Date() },
      });
    });
  }
  async get<T>(tenantId: string, collection: string, id: string): Promise<T | undefined> {
    return this.scopedRead(tenantId, async (db) => {
      const rows = await db
        .select({ body: saplingRecords.body })
        .from(saplingRecords)
        .where(
          and(
            eq(saplingRecords.tenantId, tenantId),
            eq(saplingRecords.collection, collection),
            eq(saplingRecords.id, id),
          ),
        )
        .limit(1);
      return rows[0]?.body as T | undefined;
    });
  }
  async list<T>(tenantId: string, collection: string): Promise<T[]> {
    return this.scopedRead(tenantId, async (db) => {
      const rows = await db
        .select({ body: saplingRecords.body })
        .from(saplingRecords)
        .where(
          and(eq(saplingRecords.tenantId, tenantId), eq(saplingRecords.collection, collection)),
        );
      return rows.map((r) => r.body as T);
    });
  }
  async delete(tenantId: string, collection: string, id: string) {
    if (collection === 'audit' || collection === 'audit-evidence')
      throw Error('Audit is append-only');
    return this.scoped(tenantId, async (db) => {
      const rows = await db
        .delete(saplingRecords)
        .where(
          and(
            eq(saplingRecords.tenantId, tenantId),
            eq(saplingRecords.collection, collection),
            eq(saplingRecords.id, id),
          ),
        )
        .returning({ id: saplingRecords.id });
      return rows.length > 0;
    });
  }
  async claimableJobs<T>(tenantId: string, at: number, limit: number) {
    this.limit(limit);
    return this.scopedRead(tenantId, async (db) => {
      const rows = await db
        .select({ body: saplingRecords.body })
        .from(saplingRecords)
        .where(
          and(
            eq(saplingRecords.tenantId, tenantId),
            eq(saplingRecords.collection, 'durable-jobs'),
            sql`((${saplingRecords.body}->>'status'='queued' AND ${saplingRecords.body}->>'dueAt' <= ${new Date(at).toISOString()}) OR (${saplingRecords.body}->>'status'='running' AND (${saplingRecords.body}->>'leaseUntil')::bigint <= ${at}))`,
          ),
        )
        .orderBy(sql`${saplingRecords.body}->>'dueAt'`)
        .limit(limit);
      return rows.map((r) => r.body as T);
    });
  }
}
