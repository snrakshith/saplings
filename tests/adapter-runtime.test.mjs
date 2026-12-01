import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createAdapterRuntime } from '../packages/adapters/dist/index.js';

test('adapter runtime enforces deadlines without releasing an unresolved provider slot', async () => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const runtime = createAdapterRuntime({
    health: async () => {},
    timeoutMs: 15,
    maxConcurrent: 1,
  });
  const hold = runtime.run(async () => gate);
  await assert.rejects(hold, { code: 'timeout' });
  assert.equal(runtime.active, 1);
  await assert.rejects(
    runtime.run(async () => 1),
    { code: 'overloaded' },
  );
  release();
  await gate;
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(runtime.active, 0);
  assert.deepEqual(await runtime.health(), { ready: true });
  await runtime.close();
  await assert.rejects(
    runtime.run(async () => 1),
    { code: 'closed' },
  );
});

test('adapter errors are sanitized and health is fail closed', async () => {
  let closes = 0;
  const runtime = createAdapterRuntime({
    health: async () => {
      throw Error('private credential');
    },
    close: async () => {
      closes++;
    },
  });
  assert.deepEqual(await runtime.health(), { ready: false, reason: 'unavailable' });
  await assert.rejects(
    runtime.run(async () => {
      throw Error('private credential');
    }),
    { message: 'Adapter operation unavailable' },
  );
  await Promise.all([runtime.close(), runtime.close()]);
  assert.equal(closes, 1);
});
