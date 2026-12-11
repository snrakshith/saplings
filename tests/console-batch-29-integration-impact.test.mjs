import assert from 'node:assert/strict';
import { test } from 'vitest';
import { integrationBindings } from '../platforms/podium/templates/starter/backend/src/services/integration-bindings.ts';
const ctx = { tenantId: 'tenant-a', actorId: 'operator' };
const host = integrationBindings([
  {
    provider: 'mail',
    adapter: 'resend',
    compatibleAdapters: ['ses'],
    dependencies: ['notifications:dispatch'],
  },
]);
function sdk(pages) {
  return {
    config: { app: { environment: 'development' } },
    access: {
      requireService: async (c, p) => {
        assert.equal(c.tenantId, ctx.tenantId);
        assert.equal(p, 'console:integration-inventory:read');
      },
    },
    domains: { hasPolicy: () => false },
    store: {
      page: async (tenant, collection, limit, after) => {
        assert.equal(tenant, ctx.tenantId);
        assert.equal(collection, 'integration-settings');
        assert.equal(limit, 100);
        return pages[after ?? 'start'];
      },
    },
  };
}
test('replacement impact traverses scoped canonical pages and identifies unresolved metadata', async () => {
  const result = await host.preview(
    sdk({
      start: { items: [{ id: 'a', name: 'Mail', provider: 'mail', revision: 2 }], next: 'a' },
      a: { items: [{ id: 'b', name: 'Legacy', provider: 'other' }] },
    }),
    ctx,
    'resend',
    'ses',
  );
  assert.deepEqual(result.affected, [
    {
      id: 'a',
      name: 'Mail',
      provider: 'mail',
      revision: 2,
      dependencies: ['notifications:dispatch'],
    },
  ]);
  assert.equal(result.inventoryComplete, true);
  assert.equal(result.complete, false);
  assert.equal(result.unresolved[0].id, 'b');
  assert.equal(result.readOnly, true);
  await assert.rejects(host.preview(sdk({}), ctx, 'resend', 'unknown'), /not compatible/);
});
test('unmapped and duplicate bindings fail closed; repeated inventory records reject', async () => {
  assert.throws(() =>
    integrationBindings([
      { provider: 'unknown', adapter: 'resend', compatibleAdapters: [], dependencies: [] },
    ]),
  );
  await assert.rejects(
    host.preview(
      sdk({
        start: { items: [{ id: 'a', provider: 'mail' }], next: 'a' },
        a: { items: [{ id: 'a', provider: 'mail' }] },
      }),
      ctx,
      'resend',
      'ses',
    ),
    /changed/,
  );
});
