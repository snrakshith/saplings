import type { IdentityStore } from './types.js';
import { IdentityError } from './config.js';

const immutable = new Set(['organization-admin-audit', 'runtime-admin-audit']);

/**
 * Restrict a reused transactional record store to a single dedicated platform
 * realm. The deployment must use a separate platform database/runtime role.
 * The wrapper is not a replacement for database RLS or credential isolation.
 * Audit mutations are rejected transactionally before they reach the adapter.
 */
export function platformRealmStore(store: IdentityStore, realm: string): IdentityStore {
  if (!/^[a-zA-Z0-9_.-]{1,128}$/.test(realm))
    throw new IdentityError('INVALID_SCOPE', 'Invalid platform realm');
  const guard = (tenant: string) => {
    if (tenant !== realm)
      throw new IdentityError('INVALID_SCOPE', 'Cross-realm access denied', 403);
  };
  const scope = (backend: IdentityStore, scoped: boolean): IdentityStore => ({
    async get<T>(tenant: string, collection: string, id: string) {
      guard(tenant);
      return backend.get<T>(tenant, collection, id);
    },
    async list<T>(tenant: string, collection: string) {
      guard(tenant);
      return backend.list<T>(tenant, collection);
    },
    async put<T extends { id: string }>(tenant: string, collection: string, row: T) {
      guard(tenant);
      if (!scoped)
        return backend.transaction(realm, (tx) => scope(tx, true).put(tenant, collection, row));
      if (immutable.has(collection) && (await backend.get(tenant, collection, row.id)))
        throw new IdentityError('CONFLICT', 'Platform audit is append-only', 409);
      await backend.put(tenant, collection, row);
    },
    async delete(tenant: string, collection: string, id: string) {
      guard(tenant);
      if (immutable.has(collection))
        throw new IdentityError('FORBIDDEN', 'Platform audit is append-only', 403);
      if (!scoped)
        return backend.transaction(realm, (tx) => scope(tx, true).delete(tenant, collection, id));
      return backend.delete(tenant, collection, id);
    },
    async transaction<T>(tenant: string, work: (tx: IdentityStore) => Promise<T>) {
      guard(tenant);
      return backend.transaction(realm, async (tx) => {
        let active = true;
        const wrapped = scope(tx, true);
        const check = () => {
          if (!active) throw new IdentityError('TRANSACTION_SCOPE', 'Transaction closed', 403);
        };
        const fenced: IdentityStore = {
          get: async (t, c, id) => {
            check();
            return wrapped.get(t, c, id);
          },
          list: async (t, c) => {
            check();
            return wrapped.list(t, c);
          },
          put: async (t, c, row) => {
            check();
            return wrapped.put(t, c, row);
          },
          delete: async (t, c, id) => {
            check();
            return wrapped.delete(t, c, id);
          },
          transaction: async (t, fn) => {
            check();
            guard(t);
            return fn(fenced);
          },
        };
        try {
          return await work(fenced);
        } finally {
          active = false;
        }
      });
    },
  });
  return scope(store, false);
}
