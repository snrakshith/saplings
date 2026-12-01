import { test } from 'vitest';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { isAbsolute } from 'node:path';
import { exerciseStoreContract } from '../contracts/store-contract.mjs';

// Explicit local/staging invocation only. The module owns real provider clients and migrations.
const enabled = process.env.SAPLINGS_ADAPTER_TEST_CONFIRM === 'disposable-databases';
const fixture = process.env.SAPLINGS_ADAPTER_TEST_MODULE;
if (!enabled || !fixture || !isAbsolute(fixture))
  throw new Error('Explicit disposable-databases confirmation and absolute host module required');
const { default: factories } = await import(pathToFileURL(fixture).href);
for (const provider of ['mysql', 'mongodb', 'dynamodb']) {
  test(provider + ' real store contract (two independent clients)', async () => {
    assert.equal(typeof factories[provider], 'function', 'Missing real provider factory');
    await exerciseStoreContract(async () => {
      const pair = await factories[provider]();
      assert.notEqual(pair.store, pair.replica, 'Independent adapter instances required');
      return pair;
    });
  });
}
