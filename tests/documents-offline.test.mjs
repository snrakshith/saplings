import { test } from 'vitest';
import assert from 'node:assert/strict';
import { exportCsv } from '../packages/sdk/dist/documents/index.js';
import {
  createMemoryOfflineStore,
  createOfflineQueue,
} from '../packages/sdk/dist/offline/index.js';

test('CSV escapes quotes, multiline values and formula-like headers and cells', () => {
  assert.equal(
    exportCsv(
      [{ name: 'a,"b"\nc', value: '=1+1' }],
      [
        { header: '+Name', value: (row) => row.name },
        { header: 'Value', value: (row) => row.value },
      ],
    ),
    '\'+Name,Value\r\n"a,""b""\nc",\'=1+1\r\n',
  );
});

test('CSV limits rows and UTF-8 bytes and rejects nonfinite numeric values', () => {
  const columns = [{ header: 'x', value: (row) => row }];
  assert.throws(() => exportCsv([1], columns, { maxRows: 0 }), /row limit/);
  assert.throws(() => exportCsv(['é'], columns, { maxBytes: 6 }), /byte limit/);
  assert.throws(() => exportCsv([Infinity], columns), /Non-finite/);
  assert.equal(exportCsv([-3], columns), 'x\r\n-3\r\n');
});

test('offline queue retains failed and subsequent operations, then retries in order', async () => {
  const store = createMemoryOfflineStore();
  const calls = [];
  let fail = true;
  const queue = createOfflineQueue(store, async ({ id }) => {
    calls.push(id);
    if (id === 'b' && fail) throw Error('offline');
  });
  for (const id of ['a', 'b', 'c']) await queue.enqueue({ id, payload: id });
  assert.equal((await queue.flush()).stopped, 'failed');
  assert.deepEqual(
    (await store.list()).map((item) => item.id),
    ['b', 'c'],
  );
  fail = false;
  assert.deepEqual(await queue.flush(), { delivered: 2, stopped: 'empty' });
  assert.deepEqual(calls, ['a', 'b', 'b', 'c']);
});

test('offline queue coalesces flush, respects cancellation and bounds pending writes', async () => {
  const store = createMemoryOfflineStore(1);
  let release;
  const deliver = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  const queue = createOfflineQueue(store, deliver);
  await queue.enqueue({ id: 'a', payload: 1 });
  await assert.rejects(queue.enqueue({ id: 'a', payload: 2 }), /Duplicate/);
  await assert.rejects(queue.enqueue({ id: 'b', payload: 2 }), /full/);
  const controller = new AbortController();
  controller.abort();
  assert.deepEqual(await queue.flush(controller.signal), { delivered: 0, stopped: 'aborted' });
  const first = queue.flush();
  assert.equal(queue.flush(), first);
  await Promise.resolve();
  release();
  assert.deepEqual(await first, { delivered: 1, stopped: 'empty' });
});
