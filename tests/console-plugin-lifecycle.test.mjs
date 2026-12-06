import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createPluginRegistry } from '../packages/plugins/src/index.ts';

test('trusted plugin lifecycle disables invocation and fences in-flight authorization', async () => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const registry = createPluginRegistry(async () => {
    await gate;
    return true;
  });
  let calls = 0;
  registry.register({
    manifest: { id: 'example', apiVersion: 1, permissions: [] },
    async execute() {
      calls++;
    },
  });
  const ctx = { tenantId: 'demo', actorId: 'author' };
  const pending = registry.invoke(ctx, 'example', {});
  registry.setEnabled('example', false);
  assert.equal(registry.list()[0].enabled, false);
  await assert.rejects(() => registry.invoke(ctx, 'example', {}));
  registry.setEnabled('example', true);
  release();
  await assert.rejects(() => pending, /revoked or disabled/);
  assert.equal(calls, 0);
  await registry.invoke(ctx, 'example', {});
  assert.equal(calls, 1);
  assert.equal(registry.revoke('example'), true);
  assert.deepEqual(registry.list(), []);
  await assert.rejects(() => registry.invoke(ctx, 'example', {}));
  assert.equal(calls, 1);
});
