import type { Store } from '@saplings/sdk';

export interface StoredRow {
  id: string;
  body: string;
}
export interface RecordSession {
  get(collection: string, id: string): Promise<StoredRow | undefined>;
  put(collection: string, id: string, body: string, insertOnly: boolean): Promise<void>;
  scan(collection: string, after: string | undefined, limit: number): Promise<StoredRow[]>;
  delete(collection: string, id: string): Promise<boolean>;
}
export interface TransactionBackend {
  transaction<T>(tenant: string, work: (session: RecordSession) => Promise<T>): Promise<T>;
  health(): Promise<void>;
}
export function storeKey(value: string) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.includes('\0') ||
    Buffer.byteLength(value) > 512
  )
    throw new Error('Invalid store key');
  return value;
}

/** Shared SDK contract. Backends own serialization/atomicity; callbacks must use the scoped handle. */
export class ScopedRecordStore implements Store {
  constructor(private backend: TransactionBackend) {}
  async transaction<T>(tenant: string, work: (tx: Store) => Promise<T>): Promise<T> {
    storeKey(tenant);
    return this.backend.transaction(tenant, async (session) => {
      let active = true;
      const check = (t: string, collection?: string, id?: string) => {
        if (!active) throw new Error('Transaction closed');
        if (t !== tenant) throw new Error('Cross-tenant transaction access');
        if (collection !== undefined) storeKey(collection);
        if (id !== undefined) storeKey(id);
      };
      const decode = <R>(row: StoredRow): R => {
        const value = JSON.parse(row.body);
        if (!value || value.id !== row.id) throw new Error('Invalid stored record');
        return value as R;
      };
      const page = async <R>(t: string, collection: string, limit: number, after?: string) => {
        check(t, collection, after);
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 500)
          throw new Error('Invalid page limit');
        const rows = await session.scan(collection, after, limit + 1);
        if (rows.length > limit + 1) throw new Error('Invalid storage page');
        return {
          items: rows.slice(0, limit).map(decode<R>),
          next: rows.length > limit ? rows[limit - 1].id : undefined,
        };
      };
      const tx: Store = {
        transaction: async (t, fn) => {
          check(t);
          return fn(tx);
        },
        health: async () => check(tenant),
        put: async (t, collection, row) => {
          check(t, collection, row.id);
          storeKey(row.id);
          const body = JSON.stringify(row);
          if (Buffer.byteLength(body) > 1048576) throw new Error('Record too large');
          await session.put(collection, row.id, body, collection === 'audit');
        },
        get: async <R>(t: string, collection: string, id: string) => {
          check(t, collection, id);
          const row = await session.get(collection, id);
          return row ? decode<R>(row) : undefined;
        },
        page,
        list: async <R>(t: string, collection: string) => {
          check(t, collection);
          const records: R[] = [];
          let after: string | undefined;
          do {
            const result = await page<R>(t, collection, 500, after);
            records.push(...result.items);
            if (records.length > 10000) throw new Error('Collection exceeds bounded list limit');
            if (result.next && result.next === after)
              throw new Error('Storage cursor did not advance');
            after = result.next;
          } while (after);
          return records;
        },
        delete: async (t, collection, id) => {
          check(t, collection, id);
          if (collection === 'audit') throw new Error('Audit is append-only');
          return session.delete(collection, id);
        },
      };
      try {
        return await work(tx);
      } finally {
        active = false;
      }
    });
  }
  health() {
    return this.backend.health();
  }
  put<T extends { id: string }>(tenant: string, collection: string, row: T) {
    return this.transaction(tenant, (tx) => tx.put(tenant, collection, row));
  }
  get<T>(tenant: string, collection: string, id: string) {
    return this.transaction(tenant, (tx) => tx.get<T>(tenant, collection, id));
  }
  page<T>(tenant: string, collection: string, limit: number, after?: string) {
    return this.transaction(tenant, (tx) => tx.page!<T>(tenant, collection, limit, after));
  }
  list<T>(tenant: string, collection: string) {
    return this.transaction(tenant, (tx) => tx.list<T>(tenant, collection));
  }
  delete(tenant: string, collection: string, id: string) {
    return this.transaction(tenant, (tx) => tx.delete(tenant, collection, id));
  }
}
