import type { OfflineOperation, OfflineStore } from './index.js';

export interface IndexedDbOfflineStore<T> extends OfflineStore<T> {
  clear(): Promise<void>;
  close(): void;
}

function completed(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Offline transaction aborted'));
    tx.onerror = () => reject(tx.error ?? new Error('Offline transaction failed'));
  });
}

function openDatabase(name: string, factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(name, 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('operations', {
        keyPath: 'sequence',
        autoIncrement: true,
      });
      store.createIndex('operationId', 'id', { unique: true });
    };
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Offline database upgrade blocked'));
    };
    request.onerror = () => reject(request.error ?? new Error('Offline database unavailable'));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      if (blocked) db.close();
      else resolve(db);
    };
  });
}

/** One durable browser queue per opaque account scope. Never store credentials. */
export async function createIndexedDbOfflineStore<T>(
  scope: string,
  options: { maxPending?: number; factory?: IDBFactory } = {},
): Promise<IndexedDbOfflineStore<T>> {
  const maxPending = options.maxPending ?? 1000;
  if (
    typeof scope !== 'string' ||
    !/^[A-Za-z0-9_.-]{1,128}$/.test(scope) ||
    !Number.isSafeInteger(maxPending) ||
    maxPending < 1 ||
    maxPending > 10000
  )
    throw new Error('Invalid offline database settings');
  const factory = options.factory ?? globalThis.indexedDB;
  if (!factory) throw new Error('IndexedDB unavailable');
  const databaseName = 'saplings-offline:' + scope;
  const db = await openDatabase(databaseName, factory);
  return {
    async runExclusive<R>(operation: () => Promise<R>, signal?: AbortSignal): Promise<R> {
      const locks = globalThis.navigator?.locks;
      if (!locks) throw new Error('Web Locks are required for coordinated offline replay');
      return locks.request(databaseName + ':replay', { mode: 'exclusive', signal }, operation);
    },
    async list() {
      const tx = db.transaction('operations', 'readonly');
      const done = completed(tx);
      const request = tx.objectStore('operations').getAll();
      await done;
      return request.result.map(({ id, payload }) => ({ id, payload }) as OfflineOperation<T>);
    },
    async add(operation) {
      if (typeof operation.id !== 'string' || !operation.id.trim() || operation.id.length > 256)
        throw new Error('Invalid operation ID');
      const value = structuredClone({ id: operation.id, payload: operation.payload });
      const tx = db.transaction('operations', 'readwrite');
      const done = completed(tx);
      const store = tx.objectStore('operations');
      let full = false;
      const count = store.count();
      count.onsuccess = () => {
        if (count.result >= maxPending) {
          full = true;
          tx.abort();
          return;
        }
        store.add(value);
      };
      try {
        await done;
      } catch (error) {
        if (full) throw new Error('Offline queue full');
        throw error;
      }
    },
    async remove(id) {
      const tx = db.transaction('operations', 'readwrite');
      const done = completed(tx);
      const store = tx.objectStore('operations');
      const request = store.index('operationId').getKey(id);
      request.onsuccess = () => {
        if (request.result !== undefined) store.delete(request.result);
      };
      await done;
    },
    async clear() {
      const tx = db.transaction('operations', 'readwrite');
      const done = completed(tx);
      tx.objectStore('operations').clear();
      await done;
    },
    close() {
      db.close();
    },
  };
}
