import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createGridController } from '../packages/data-grid/dist/index.js';

test('rejects unsafe page offsets before invoking the provider', async () => {
  let calls = 0;
  const grid = createGridController({
    load: async () => {
      calls++;
      return { rows: [], total: 0 };
    },
  });
  await assert.rejects(grid.load({ page: Number.MAX_SAFE_INTEGER, pageSize: 2 }), /pagination/);
  await assert.rejects(grid.load({ page: Number.MAX_SAFE_INTEGER, pageSize: 1 }), /pagination/);
  assert.equal(calls, 0);
});

test('rejects inconsistent remote metadata and accepts empty out-of-range pages', async () => {
  let result;
  const grid = createGridController({ load: async () => result });
  const query = { page: 2, pageSize: 5 };
  for (const page of [
    { rows: ['a'], total: 10 },
    { rows: ['a', 'b'], total: 11 },
    { rows: [], total: -1 },
    { rows: [], total: 10, unfilteredTotal: 9 },
    { rows: [], total: 10, unfilteredTotal: NaN },
  ]) {
    result = page;
    await assert.rejects(grid.load(query), /response/);
  }
  result = { rows: ['a'], total: 11, unfilteredTotal: 20 };
  assert.deepEqual(await grid.load(query), result);
  result = { rows: [], total: 9 };
  assert.deepEqual(await grid.load(query), result);
});

test('superseded response does not validate or commit', async () => {
  let release;
  const grid = createGridController({
    load: (query) =>
      query.page === 0
        ? new Promise((resolve) => {
            release = resolve;
          })
        : Promise.resolve({ rows: ['new'], total: 11 }),
  });
  const old = grid.load({ page: 0, pageSize: 10 });
  assert.deepEqual(await grid.load({ page: 1, pageSize: 10 }), { rows: ['new'], total: 11 });
  release({ rows: ['old'], total: -1 });
  assert.equal(await old, undefined);
});
