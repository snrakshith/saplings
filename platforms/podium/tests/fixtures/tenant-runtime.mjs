import { SQLiteStore } from '../../../../packages/adapters/dist/database/sqlite.js';
import { createMockTenantRuntime } from '../../src/server/runtime-tenant.ts';

/** Explicit single-host persistence for logical fixtures, never a live runtime. */
export function createDurableTenantFixture(filename) {
  const store = new SQLiteStore(filename);
  const runtime = createMockTenantRuntime(store);
  return {
    mode: 'mock',
    provider: runtime.provider,
    async close() {
      try {
        await runtime.close();
      } finally {
        await store.close();
      }
    },
  };
}
