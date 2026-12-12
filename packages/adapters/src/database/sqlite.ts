import { DatabaseSync } from 'node:sqlite';
import type { Store } from '@saplings/sdk';

function key(value: string) {
  if (typeof value !== 'string' || !value.trim() || value.length > 1024 || value.includes('\0'))
    throw new Error('Invalid SQLite record key');
  return value;
}

/** Durable single-host reference. SQLite serializes writers; not an HA or RLS database. */
export class SQLiteStore implements Store {
  private db: DatabaseSync;
  private tail: Promise<void> = Promise.resolve();
  private closed = false;

  constructor(filename: string) {
    if (!filename || filename === ':memory:') throw new Error('Durable SQLite file required');
    this.db = new DatabaseSync(filename);
    try {
      this.db.exec(`
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = FULL;
        PRAGMA busy_timeout = 0;
        CREATE TABLE IF NOT EXISTS sapling_records (
          tenant_id TEXT NOT NULL,
          collection TEXT NOT NULL,
          id TEXT NOT NULL,
          body TEXT NOT NULL,
          PRIMARY KEY (tenant_id, collection, id)
        ) WITHOUT ROWID;
        DROP TRIGGER IF EXISTS sapling_audit_update;
        CREATE TRIGGER sapling_audit_update
        BEFORE UPDATE ON sapling_records WHEN OLD.collection IN ('audit','audit-evidence')
        BEGIN SELECT RAISE(ABORT, 'Audit is append-only'); END;
        DROP TRIGGER IF EXISTS sapling_audit_delete;
        CREATE TRIGGER sapling_audit_delete
        BEFORE DELETE ON sapling_records WHEN OLD.collection IN ('audit','audit-evidence')
        BEGIN SELECT RAISE(ABORT, 'Audit is append-only'); END;
      `);
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  private async exclusive<T>(work: () => Promise<T>): Promise<T> {
    if (this.closed) throw new Error('SQLite store closed');
    const previous = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>((resolve) => (release = resolve));
    await previous;
    try {
      if (this.closed) throw new Error('SQLite store closed');
      return await work();
    } finally {
      release();
    }
  }

  private scoped(tenant: string): { tx: Store; close: () => void } {
    key(tenant);
    let active = true;
    const check = (t: string, collection?: string, id?: string) => {
      if (!active) throw new Error('Transaction is closed');
      if (t !== tenant) throw new Error('Cross-tenant transaction access');
      if (collection !== undefined) key(collection);
      if (id !== undefined) key(id);
    };
    const decode = <T>(row: Record<string, unknown>) => JSON.parse(String(row.body)) as T;
    const tx: Store = {
      transaction: async (t, work) => {
        check(t);
        return work(tx);
      },
      async health() {
        check(tenant);
      },
      put: async (t, collection, record) => {
        check(t, collection, record.id);
        key(record.id);
        const body = JSON.stringify(record);
        if (Buffer.byteLength(body) > 1048576) throw new Error('SQLite record too large');
        const insert =
          'INSERT INTO sapling_records (tenant_id, collection, id, body) VALUES (?, ?, ?, ?)';
        const update = ' ON CONFLICT(tenant_id, collection, id) DO UPDATE SET body = excluded.body';
        this.db
          .prepare(
            insert + (collection === 'audit' || collection === 'audit-evidence' ? '' : update),
          )
          .run(t, collection, record.id, body);
      },
      get: async <T>(t: string, collection: string, id: string) => {
        check(t, collection, id);
        const row = this.db
          .prepare(
            'SELECT body FROM sapling_records WHERE tenant_id = ? AND collection = ? AND id = ?',
          )
          .get(t, collection, id);
        return row ? decode<T>(row) : undefined;
      },
      list: async <T>(t: string, collection: string) => {
        check(t, collection);
        return this.db
          .prepare(
            'SELECT body FROM sapling_records WHERE tenant_id = ? AND collection = ? ORDER BY id',
          )
          .all(t, collection)
          .map(decode<T>);
      },
      page: async <T>(t: string, collection: string, limit: number, after?: string) => {
        check(t, collection, after);
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 500)
          throw new Error('Invalid page limit');
        const base = 'SELECT id, body FROM sapling_records WHERE tenant_id = ? AND collection = ?';
        const rows = this.db
          .prepare(base + (after === undefined ? '' : ' AND id > ?') + ' ORDER BY id LIMIT ?')
          .all(t, collection, ...(after === undefined ? [] : [after]), limit + 1);
        return {
          items: rows.slice(0, limit).map(decode<T>),
          next: rows.length > limit ? String(rows[limit - 1].id) : undefined,
        };
      },
      delete: async (t, collection, id) => {
        check(t, collection, id);
        if (collection === 'audit' || collection === 'audit-evidence')
          throw new Error('Audit is append-only');
        const result = this.db
          .prepare('DELETE FROM sapling_records WHERE tenant_id = ? AND collection = ? AND id = ?')
          .run(t, collection, id);
        return Number(result.changes) > 0;
      },
    };
    return { tx, close: () => (active = false) };
  }

  async transaction<T>(tenant: string, work: (tx: Store) => Promise<T>): Promise<T> {
    key(tenant);
    return this.exclusive(async () => {
      this.db.exec('BEGIN IMMEDIATE');
      const scope = this.scoped(tenant);
      try {
        const result = await work(scope.tx);
        this.db.exec('COMMIT');
        return result;
      } catch (error) {
        this.db.exec('ROLLBACK');
        throw error;
      } finally {
        scope.close();
      }
    });
  }
  private read<T>(tenant: string, work: (tx: Store) => Promise<T>) {
    return this.exclusive(async () => {
      const scope = this.scoped(tenant);
      try {
        return await work(scope.tx);
      } finally {
        scope.close();
      }
    });
  }
  async health() {
    await this.exclusive(async () => {
      this.db.prepare('SELECT 1 FROM sapling_records LIMIT 1').get();
    });
  }
  put<T extends { id: string }>(tenant: string, collection: string, record: T) {
    return this.transaction(tenant, (tx) => tx.put(tenant, collection, record));
  }
  get<T>(tenant: string, collection: string, id: string) {
    return this.read(tenant, (tx) => tx.get<T>(tenant, collection, id));
  }
  list<T>(tenant: string, collection: string) {
    return this.read(tenant, (tx) => tx.list<T>(tenant, collection));
  }
  page<T>(tenant: string, collection: string, limit: number, after?: string) {
    return this.read(tenant, (tx) => tx.page!<T>(tenant, collection, limit, after));
  }
  delete(tenant: string, collection: string, id: string) {
    return this.transaction(tenant, (tx) => tx.delete(tenant, collection, id));
  }
  async close() {
    if (this.closed) return;
    this.closed = true;
    await this.tail;
    this.db.close();
  }
}
