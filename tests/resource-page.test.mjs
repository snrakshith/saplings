import { test } from 'vitest';
import assert from 'node:assert/strict';
import { ResourceService } from '../packages/sdk/dist/index.js';
import { MemoryRateLimitStore } from '../packages/sdk/dist/harbor/index.js';

test('bounded resource pages apply record authorization before offset and limit', async () => {
  const rows = ['denied', 'skip', 'result'].map((id) => ({ id, createdAt: '2026-01-01' }));
  let calls = 0;
  const store = {
    resourcePage: async (_tenant, _collection, limit, after) => {
      assert.equal(limit, 250);
      calls++;
      const index = after ? rows.findIndex((row) => row.id === after.id) + 1 : 0;
      return { items: [rows[index]], next: index < rows.length - 1 ? rows[index] : undefined };
    },
    list: async () => {
      throw Error('Unbounded list called');
    },
  };
  const requireService = async () => {};
  const has = async (_ctx, _action, row) => row.id !== 'denied';
  const access = { requireService, has };
  const service = new ResourceService('projects', store, access, {});
  const result = await service.list({ tenantId: 'a' }, { offset: 1, limit: 1 });
  assert.deepEqual(
    result.map((row) => row.id),
    ['result'],
  );
  assert.equal(calls, 3);
});

test('rate limiter rejects invalid configuration and inputs', async () => {
  assert.throws(() => new MemoryRateLimitStore(0), /capacity/);
  const store = new MemoryRateLimitStore(1);
  await assert.rejects(store.check('a', 1, NaN), /request/);
  assert.equal((await store.check('a', 1, 1000)).allowed, true);
  assert.equal((await store.check('a', 1, 1000)).allowed, false);
});
