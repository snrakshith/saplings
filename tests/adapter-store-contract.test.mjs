import { test } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SQLiteStore } from '../packages/adapters/dist/database/sqlite.js';
import { exerciseStoreContract } from './contracts/store-contract.mjs';

test('SQLite executes independent persistence and concurrency contract', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'sapling-contract-'));
  const filename = join(directory, 'records.db');
  try {
    await exerciseStoreContract(async () => {
      const store = new SQLiteStore(filename);
      // SQLite is a single-host store; reuse the same serializing instance.
      return { store, replica: store, close: () => store.close() };
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
