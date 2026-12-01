import { ScopedRecordStore, type RecordSession, type StoredRow } from './scoped.js';

/** mysql2/promise pool-compatible transport. Apply schema as a separate migration identity. */
export interface MySqlConnection {
  execute(sql: string, values?: (string | number | Uint8Array)[]): Promise<[unknown, unknown]>;
  beginTransaction(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  release(): void;
  destroy(): void;
}
export interface MySqlPool {
  getConnection(): Promise<MySqlConnection>;
}
function rows(value: unknown): StoredRow[] {
  if (!Array.isArray(value)) throw new Error('Invalid MySQL rows');
  return value.map((row) => {
    if (!row || typeof row !== 'object' || typeof row.body !== 'string')
      throw new Error('Invalid MySQL row');
    const id = Buffer.isBuffer(row.id) ? row.id.toString('utf8') : row.id;
    if (typeof id !== 'string') throw new Error('Invalid MySQL record ID');
    return { id, body: row.body };
  });
}
/** Tenant serialization uses a permanent lock row and InnoDB row locks. No automatic callback retry. */
export class MySqlStore extends ScopedRecordStore {
  constructor(pool: MySqlPool) {
    super({
      async health() {
        const db = await pool.getConnection();
        try {
          await db.execute('SELECT tenant_id FROM sapling_tenant_locks LIMIT 0');
          await db.execute('SELECT id FROM sapling_records LIMIT 0');
        } finally {
          db.release();
        }
      },
      async transaction(tenant, work) {
        const db = await pool.getConnection();
        const t = Buffer.from(tenant);
        let started = false;
        let broken = false;
        try {
          await db.beginTransaction();
          started = true;
          await db.execute(
            'INSERT INTO sapling_tenant_locks (tenant_id) VALUES (?) ON DUPLICATE KEY UPDATE tenant_id = tenant_id',
            [t],
          );
          await db.execute(
            'SELECT tenant_id FROM sapling_tenant_locks WHERE tenant_id = ? FOR UPDATE',
            [t],
          );
          const session: RecordSession = {
            async get(collection, id) {
              const [result] = await db.execute(
                'SELECT id, body FROM sapling_records WHERE tenant_id = ? AND collection = ? AND id = ?',
                [t, Buffer.from(collection), Buffer.from(id)],
              );
              return rows(result)[0];
            },
            async put(collection, id, body, insertOnly) {
              const insert =
                'INSERT INTO sapling_records (tenant_id, collection, id, body) VALUES (?, ?, ?, ?)';
              await db.execute(insert + (insertOnly ? '' : ' ON DUPLICATE KEY UPDATE body = ?'), [
                t,
                Buffer.from(collection),
                Buffer.from(id),
                body,
                ...(insertOnly ? [] : [body]),
              ]);
            },
            async scan(collection, after, limit) {
              const sql =
                'SELECT id, body FROM sapling_records WHERE tenant_id = ? AND collection = ?';
              const [result] = await db.execute(
                sql + (after === undefined ? '' : ' AND id > ?') + ' ORDER BY id LIMIT ?',
                [
                  t,
                  Buffer.from(collection),
                  ...(after === undefined ? [] : [Buffer.from(after)]),
                  limit,
                ],
              );
              return rows(result);
            },
            async delete(collection, id) {
              const [result] = await db.execute(
                'DELETE FROM sapling_records WHERE tenant_id = ? AND collection = ? AND id = ?',
                [t, Buffer.from(collection), Buffer.from(id)],
              );
              if (!result || typeof result !== 'object' || !('affectedRows' in result))
                throw new Error('Invalid MySQL delete result');
              return Number(result.affectedRows) > 0;
            },
          };
          const result = await work(session);
          await db.commit();
          started = false;
          return result;
        } catch (error) {
          if (started) {
            try {
              await db.rollback();
            } catch {
              broken = true;
            }
          } else broken = true;
          throw error;
        } finally {
          if (broken) db.destroy();
          else db.release();
        }
      },
    });
  }
}
