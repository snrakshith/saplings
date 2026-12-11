import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createSapling, createLogicalTenantLifecycle } from '../packages/sdk/dist/index.js';
import { createTenantScenarioFixture } from '../platforms/podium/tests/fixtures/managed-tenant-scenarios.mjs';

test('deterministic scenario fixture, explicit failed readiness, and scoped history', async () => {
  const f = await createTenantScenarioFixture();
  try {
    assert.equal(await f.provider.status(f.targets.empty, 'operator'), null);
    assert.equal((await f.provider.status(f.targets.active, 'operator')).status, 'active');
    assert.equal((await f.provider.status(f.targets.suspended, 'operator')).status, 'suspended');
    await assert.rejects(
      f.provider.provision(f.targets.failure, 'operator', 'failure'),
      /readiness/,
    );
    assert.equal(await f.provider.status(f.targets.failure, 'operator'), null);
    assert.equal((await f.provider.history(f.targets.suspended, 'operator')).items.length, 2);
  } finally {
    await f.close();
  }
});

test('legacy Kingsman account session and API key cannot authenticate a suspended tenant', async () => {
  const sdk = createSapling({ app: { id: 'test', environment: 'test' } });
  const ctx = { tenantId: 'tenant-a', actorId: 'admin', permissions: ['*'] };
  try {
    const lifecycle = createLogicalTenantLifecycle(sdk);
    await lifecycle.provision(ctx, 'Tenant A');
    const user = await sdk.accounts.register(ctx.tenantId, {
      email: 'fixture@example.invalid',
      password: 'Fixture-password-123',
    });
    const challenge = await sdk.accounts.challenge(ctx.tenantId, user.email, 'verify');
    await sdk.accounts.consume(ctx.tenantId, challenge.secret, 'verify');
    const session = await sdk.accounts.login(ctx.tenantId, {
      email: user.email,
      password: 'Fixture-password-123',
    });
    const apiKey = await sdk.identity.createApiKey(ctx, {
      name: 'fixture',
      scopes: ['projects:read'],
    });
    assert.ok(await sdk.accounts.verify(ctx.tenantId, session.token));
    assert.ok(await sdk.identity.verifyApiKey(ctx.tenantId, apiKey.secret));
    await lifecycle.transition(ctx, 1, 'suspend');
    assert.equal(await sdk.accounts.verify(ctx.tenantId, session.token), undefined);
    assert.equal(await sdk.identity.verifyApiKey(ctx.tenantId, apiKey.secret), undefined);
    await assert.rejects(
      sdk.accounts.login(ctx.tenantId, { email: user.email, password: 'Fixture-password-123' }),
    );
    await assert.rejects(sdk.invokeCapability(ctx, 'SAAS-025', 'create', { name: 'blocked' }), {
      code: 'TENANT_FROZEN',
    });
  } finally {
    await sdk.lifecycle.close();
  }
});
