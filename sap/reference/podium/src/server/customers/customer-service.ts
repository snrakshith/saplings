import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { CustomerSession } from '../../contracts.js';
import { InputError } from '../input.js';

export class CustomerService {
  constructor(private readonly db: DatabaseSync) {}

  overview(ctx: CustomerSession, after?: string) {
    const preferences = this.db
      .prepare('SELECT name, revision FROM customer_preferences WHERE tenant_id = ?')
      .get(ctx.tenantId) ?? { name: '', revision: 0 };
    const cursor =
      after &&
      this.db
        .prepare('SELECT created_at FROM customer_requests WHERE tenant_id = ? AND id = ?')
        .get(ctx.tenantId, after);
    if (after && !cursor) throw new InputError('Unknown request cursor.');
    const requests = this.db
      .prepare(
        'SELECT id, subject, status, created_at AS createdAt FROM customer_requests WHERE tenant_id = ? ' +
          (cursor ? 'AND (created_at, id) < (?, ?) ' : '') +
          'ORDER BY created_at DESC, id DESC LIMIT 101',
      )
      .all(ctx.tenantId, ...(cursor && after ? [cursor.created_at, after] : []));
    const page = requests.slice(0, 100);
    return {
      preferences,
      requests: page,
      ...(requests.length > page.length && { nextCursor: String(page[99].id) }),
    };
  }

  auditHistory(ctx: CustomerSession, after?: number) {
    if (
      after !== undefined &&
      !this.db
        .prepare('SELECT id FROM customer_audit WHERE tenant_id = ? AND actor_id = ? AND id = ?')
        .get(ctx.tenantId, ctx.actorId, after)
    )
      throw new InputError('Unknown audit cursor.');
    const rows = this.db
      .prepare(
        'SELECT id, action, at FROM customer_audit WHERE tenant_id = ? AND actor_id = ? ' +
          (after === undefined ? '' : 'AND id < ? ') +
          'ORDER BY id DESC LIMIT 51',
      )
      .all(ctx.tenantId, ctx.actorId, ...(after === undefined ? [] : [after]));
    return {
      items: rows.slice(0, 50).map(({ id, action, at }) => ({ id: String(id), action, at })),
      ...(rows.length > 50 && { nextCursor: String(rows[49].id) }),
    };
  }

  private mutate(
    ctx: CustomerSession,
    operation: string,
    key: string,
    input: unknown,
    run: () => unknown,
  ) {
    const digest = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const previous = this.db
        .prepare(
          'SELECT digest, response FROM customer_operations WHERE tenant_id = ? AND actor_id = ? AND operation = ? AND key = ?',
        )
        .get(ctx.tenantId, ctx.actorId, operation, key) as
        { digest: string; response: string } | undefined;
      if (previous) {
        if (previous.digest !== digest) throw new InputError('Operation key conflict.', 409);
        this.db.exec('COMMIT');
        return JSON.parse(previous.response) as unknown;
      }
      const result = run();
      this.db
        .prepare(
          'INSERT INTO customer_operations (tenant_id, actor_id, operation, key, digest, response) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(ctx.tenantId, ctx.actorId, operation, key, digest, JSON.stringify(result));
      this.db
        .prepare('INSERT INTO customer_audit (tenant_id, actor_id, action, at) VALUES (?, ?, ?, ?)')
        .run(ctx.tenantId, ctx.actorId, operation, new Date().toISOString());
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  savePreferences(ctx: CustomerSession, key: string, name: string, revision: number) {
    return this.mutate(ctx, 'preferences.updated', key, [name, revision], () => {
      const current = this.db
        .prepare('SELECT revision FROM customer_preferences WHERE tenant_id = ?')
        .get(ctx.tenantId);
      if ((current?.revision ?? 0) !== revision)
        throw new InputError('Settings changed; reload and retry.', 409);
      this.db
        .prepare(
          'INSERT INTO customer_preferences (tenant_id, name, revision) VALUES (?, ?, ?) ON CONFLICT(tenant_id) DO UPDATE SET name = excluded.name, revision = excluded.revision',
        )
        .run(ctx.tenantId, name, revision + 1);
      return { name, revision: revision + 1 };
    });
  }

  createRequest(ctx: CustomerSession, key: string, subject: string) {
    return this.mutate(ctx, 'request.created', key, subject, () => {
      const count = this.db
        .prepare(
          "SELECT count(*) AS total FROM customer_requests WHERE tenant_id = ? AND status = 'submitted'",
        )
        .get(ctx.tenantId);
      if (Number(count?.total) >= 1000)
        throw new InputError('Open support request limit reached.', 429);
      const result = {
        id: randomUUID(),
        subject,
        status: 'submitted',
        createdAt: new Date().toISOString(),
      };
      this.db
        .prepare(
          'INSERT INTO customer_requests (tenant_id, id, subject, status, created_at) VALUES (?, ?, ?, ?, ?)',
        )
        .run(ctx.tenantId, result.id, subject, result.status, result.createdAt);
      return result;
    });
  }

  withdrawRequest(ctx: CustomerSession, key: string, id: string) {
    return this.mutate(ctx, 'request.withdrawn', key, id, () => {
      const row = this.db
        .prepare(
          'SELECT id, subject, status, created_at AS createdAt FROM customer_requests WHERE tenant_id = ? AND id = ?',
        )
        .get(ctx.tenantId, id);
      if (!row) throw new InputError('Request not found.', 404);
      if (row.status !== 'submitted') throw new InputError('Request is not open.', 409);
      this.db
        .prepare("UPDATE customer_requests SET status = 'withdrawn' WHERE tenant_id = ? AND id = ?")
        .run(ctx.tenantId, id);
      return { ...row, status: 'withdrawn' };
    });
  }
}
