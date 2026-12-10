import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createGenerationClient } from '../packages/ai/dist/index.js';
import {
  createCollaborationService,
  createMemoryRevisionStore,
} from '../packages/sdk/dist/collaboration/index.js';
import { createPluginRegistry } from '../packages/plugins/dist/index.js';

test('generation checks authorization before reservation and reconciles actual usage', async () => {
  const calls = [];
  const result = { text: 'ok', inputTokens: 1, outputTokens: 1 };
  const client = createGenerationClient({
    models: ['model'],
    authorize: (tenant) => tenant === 'a',
    provider: { generate: async () => result },
    budget: {
      reserve: async (tenant, tokens) => {
        calls.push([tenant, tokens]);
        return 'reservation';
      },
      settle: async (id, usage) => calls.push([id, usage]),
    },
  });
  const request = { tenantId: 'a', model: 'model', prompt: 'hi', maxOutputTokens: 4 };
  await assert.rejects(client.generate({ ...request, tenantId: 'b' }), /denied/);
  assert.deepEqual(calls, []);
  assert.deepEqual(await client.generate(request), result);
  assert.deepEqual(calls, [
    ['a', 6],
    ['reservation', result],
  ]);
});

test('collaboration isolates tenants and rejects concurrent stale revisions', async () => {
  const service = createCollaborationService({
    store: createMemoryRevisionStore(),
    authorize: (actor, scope) => actor === scope.tenantId,
    parse: String,
  });
  const a = { tenantId: 'a', documentId: 'draft' };
  const b = { tenantId: 'b', documentId: 'draft' };
  const outcomes = await Promise.allSettled([
    service.save('a', a, 0, 'first'),
    service.save('a', a, 0, 'second'),
  ]);
  assert.equal(outcomes.filter((outcome) => outcome.status === 'fulfilled').length, 1);
  await assert.rejects(service.read('b', a), /denied/);
  assert.equal(await service.read('b', b), undefined);
  assert.equal((await service.read('a', a)).version, 1);
});

test('plugin invocation requires grants and rejects revocation during authorization', async () => {
  let allow = false;
  let release;
  let calls = 0;
  const registry = createPluginRegistry(async (_actor, _plugin, permission) => {
    if (permission === 'invoke') return allow;
    return new Promise((resolve) => {
      release = resolve;
    });
  });
  const actor = { tenantId: 'a', actorId: 'u' };
  registry.register({
    manifest: { id: 'reports', apiVersion: 1, permissions: ['reports.read'] },
    execute: async () => ++calls,
  });
  await assert.rejects(registry.invoke(actor, 'reports', {}), /denied/);
  allow = true;
  const pending = registry.invoke(actor, 'reports', {});
  await Promise.resolve();
  registry.revoke('reports');
  release(true);
  await assert.rejects(pending, /revoked/);
  assert.equal(calls, 0);
});
