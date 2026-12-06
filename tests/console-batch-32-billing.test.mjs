import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createSapling, InMemoryStore, RecurringBilling } from '../packages/sdk/dist/index.js';

const actor = {
  tenantId: 'batch32-a',
  actorId: 'operator',
  permissions: ['billing:read', 'billing:write', 'billing:meter'],
};

test('expiring entitlement is audited, tenant scoped and treated as absent after expiry', async () => {
  const store = new InMemoryStore();
  const sdk = createSapling({
    app: { id: 'batch32', environment: 'test' },
    audit: { enabled: true },
    providers: { store },
  });
  try {
    const expiresAt = new Date(Date.now() + 60000).toISOString();
    await sdk.billing.updateEntitlement(actor, 'reports', null, true, expiresAt);
    assert.equal(await sdk.billing.hasEntitlement(actor, 'reports'), true);
    assert.equal(
      await sdk.billing.hasEntitlement({ ...actor, tenantId: 'batch32-b' }, 'reports'),
      false,
    );
    assert.ok(
      (await sdk.audit.list(actor)).some(
        (row) => row.action === 'entitlement.changed' && row.detail.expiresAt === expiresAt,
      ),
    );
    await assert.rejects(sdk.billing.updateEntitlement(actor, 'reports', 1, false, 'invalid'));
    await store.put(actor.tenantId, 'entitlements', {
      id: 'reports',
      enabled: true,
      expiresAt: new Date(0).toISOString(),
    });
    assert.equal(await sdk.billing.hasEntitlement(actor, 'reports'), false);
    await sdk.billing.updateEntitlement(actor, 'reports', 0, true);
    assert.equal(await sdk.billing.hasEntitlement(actor, 'reports'), true);
  } finally {
    await sdk.lifecycle.close();
  }
});

test('concurrent usage replay is counted once and quota rejection leaves counters unchanged', async () => {
  const sdk = createSapling({ app: { id: 'batch32-meter', environment: 'test' } });
  try {
    await sdk.billing.setQuota(actor, 'requests', 2, '2026-12');
    const results = await Promise.all([
      sdk.billing.meter(actor, 'requests', 2, '2026-12', 'one'),
      sdk.billing.meter(actor, 'requests', 2, '2026-12', 'one'),
    ]);
    assert.equal(results.filter((row) => row.replayed === true).length, 1);
    await assert.rejects(sdk.billing.meter(actor, 'requests', 1, '2026-12', 'two'), {
      code: 'QUOTA_EXCEEDED',
    });
    assert.equal((await sdk.billing.getUsage(actor, 'requests', '2026-12')).quantity, 2);
    assert.equal(
      (await sdk.billing.getUsage({ ...actor, tenantId: 'batch32-b' }, 'requests', '2026-12'))
        .quantity,
      0,
    );
    await assert.rejects(sdk.billing.meter(actor, 'requests', 1, '2026-12', 'one'), {
      code: 'CONFLICT',
    });
  } finally {
    await sdk.lifecycle.close();
  }
});

test('recurring mock distinguishes pending, decline and recovery; retries retain correct keys', async () => {
  const store = new InMemoryStore();
  const outcomes = ['pending', 'declined', 'paid'],
    keys = [];
  const billing = new RecurringBilling(store, {
    retryDays: [1],
    gateway: {
      async charge(input) {
        keys.push(input.idempotencyKey);
        return { status: outcomes.shift(), reference: 'fixture-reference' };
      },
    },
  });
  await store.put(actor.tenantId, 'subscriptions', {
    id: 'sub',
    status: 'active',
    customerId: 'c',
  });
  await store.put(actor.tenantId, 'invoices', {
    id: 'inv',
    subscriptionId: 'sub',
    customerId: 'c',
    currency: 'USD',
    totalMinor: 100,
    status: 'open',
  });
  await store.put(actor.tenantId, 'billing-attempts', {
    id: 'inv',
    attempt: 0,
    status: 'due',
    nextAttemptAt: 0,
  });
  assert.equal((await billing.chargeDue(actor, 'inv')).status, 'pending');
  async function due() {
    const row = await store.get(actor.tenantId, 'billing-attempts', 'inv');
    await store.put(actor.tenantId, 'billing-attempts', { ...row, nextAttemptAt: 0 });
  }
  await due();
  assert.equal((await billing.chargeDue(actor, 'inv')).status, 'due');
  assert.equal((await store.get(actor.tenantId, 'subscriptions', 'sub')).status, 'past_due');
  assert.equal((await store.get(actor.tenantId, 'invoices', 'inv')).status, 'open');
  await due();
  assert.equal((await billing.chargeDue(actor, 'inv')).status, 'paid');
  assert.equal((await store.get(actor.tenantId, 'subscriptions', 'sub')).status, 'active');
  assert.equal((await store.get(actor.tenantId, 'invoices', 'inv')).status, 'paid');
  assert.equal(keys[0], keys[1]);
  assert.notEqual(keys[1], keys[2]);
});
