import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createAsyncDocumentStore } from '../packages/uikit/src/state/document-store.ts';

test('document writes publish only after storage accepts the new snapshot', async () => {
  let raw = null;
  let rejectWrite = false;
  const store = createAsyncDocumentStore({
    key: 'test',
    seed: { count: 0 },
    parse(value) {
      if (!Number.isInteger(value.count)) throw new Error('Invalid document');
      return value;
    },
    storage: {
      getItem: async () => raw,
      setItem: async (_key, value) => {
        if (rejectWrite) throw new Error('Storage unavailable');
        raw = value;
      },
    },
  });
  await store.load();
  await Promise.all([
    store.update((d) => ({ count: d.count + 1 })),
    store.update((d) => ({ count: d.count + 1 })),
  ]);
  assert.deepEqual(store.getSnapshot(), { count: 2 });
  rejectWrite = true;
  await assert.rejects(
    store.update(() => ({ count: 3 })),
    /Storage unavailable/,
  );
  assert.deepEqual(store.getSnapshot(), { count: 2 });
  assert.equal(raw, '{"count":2}');
});
