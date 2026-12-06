import assert from 'node:assert/strict';
import { test } from 'vitest';
import { startConsoleFixture } from './index.mjs';

test('customer fixture provides isolated SDK membership, billing and integration data alongside the support API', async () => {
  const fixture = await startConsoleFixture();
  try {
    const sdk = fixture.runtime.sdk;
    const permissions = [
      'memberships:write',
      'memberships:read',
      'plans:write',
      'capabilities:SAAS-035:create',
      'capabilities:SAAS-035:list',
      'capabilities:SAAS-146:create',
      'capabilities:SAAS-146:list',
      'integration-settings:create',
      'integration-settings:read',
    ];
    const alpha = fixture.runtime.context('fixture-alpha', 'fixture-customer-alpha', permissions);
    const beta = fixture.runtime.context('fixture-beta', 'fixture-customer-beta', permissions);
    const member = await sdk.memberships.create(alpha, { userId: alpha.actorId, role: 'member' });
    assert.equal((await sdk.memberships.get(alpha, member.id)).userId, alpha.actorId);
    assert.equal(await sdk.memberships.get(beta, member.id), undefined);
    const plan = await sdk.billing.createPlan(alpha, {
      name: 'Fixture plan',
      priceMinor: 1000,
      currency: 'INR',
      features: [],
    });
    const subscription = {
      planId: plan.id,
      customerId: alpha.actorId,
      idempotencyKey: 'fixture-subscription',
    };
    const created = await sdk.invokeCapability(alpha, 'SAAS-035', 'create', subscription);
    assert.equal(created.status, 'pending');
    assert.equal(
      (await sdk.invokeCapability(alpha, 'SAAS-035', 'create', subscription)).id,
      created.id,
    );
    assert.equal((await sdk.invokeCapability(beta, 'SAAS-035', 'list', {})).items.length, 0);
    await assert.rejects(sdk.invokeCapability(beta, 'SAAS-035', 'create', subscription));
    await sdk.invokeCapability(alpha, 'SAAS-146', 'create', {
      name: 'Fixture integration',
      enabled: false,
    });
    assert.equal((await sdk.invokeCapability(alpha, 'SAAS-146', 'list', {})).items.length, 1);
    assert.equal((await sdk.invokeCapability(beta, 'SAAS-146', 'list', {})).items.length, 0);
    const [customerA, customerB] = fixture.credentials.customers;
    const response = await fixture.request(
      '/customer-api/requests',
      customerA,
      { subject: 'Fixture billing question' },
      { 'idempotency-key': 'fixture-customer-0001' },
    );
    assert.equal(response.status, 201);
    assert.equal(
      (await (await fixture.request('/customer-api/overview', customerA)).json()).requests.length,
      1,
    );
    assert.equal(
      (await (await fixture.request('/customer-api/overview', customerB)).json()).requests.length,
      0,
    );
  } finally {
    await fixture.close();
  }
});

test('customer application runtime projects own records, fences mutations and denies foreign tenant access', async () => {
  const fixture = await startConsoleFixture();
  try {
    const [a, b] = fixture.credentials.customers;
    const sdk = fixture.runtime.sdk,
      tenant = 'fixture-alpha',
      actor = 'fixture-customer-alpha';
    const put = (collection, row) => sdk.store.put(tenant, collection, row);
    await put('memberships', {
      id: 'member-a',
      userId: 'member-user',
      role: 'member',
      status: 'active',
      revision: 1,
    });
    await put('roles', { id: 'member', permissions: [], createdAt: '', updatedAt: '' });
    await put('plans', { id: 'basic', name: 'Basic', priceMinor: 1000, currency: 'INR' });
    await put('plans', { id: 'pro', name: 'Pro', priceMinor: 2000, currency: 'INR' });
    await put('subscriptions', {
      id: 'sub-a',
      customerId: actor,
      planId: 'basic',
      status: 'active',
    });
    await put('subscriptions', {
      id: 'sub-other',
      customerId: 'another-user',
      planId: 'basic',
      status: 'active',
    });
    await put('billing-schedules', {
      id: 'sub-a',
      customerId: actor,
      status: 'active',
      currency: 'INR',
      amountMinor: 1000,
      intervalDays: 30,
      nextDueAt: Date.now() + 86400000,
    });
    await put('integration-settings', {
      id: 'integration-a',
      name: 'Mail',
      enabled: false,
      revision: 1,
      secret: 'hidden',
    });
    const req = (token, path, body, key = 'customer-operation-001') =>
      fixture.request('/customer-api/runtime/' + path, token, body, { 'idempotency-key': key });
    assert.equal((await (await req(a, 'members')).json()).items.length, 1);
    assert.equal((await (await req(b, 'members')).json()).items.length, 0);
    const subs = await (await req(a, 'subscriptions')).json();
    assert.deepEqual(
      subs.items.map((row) => row.id),
      ['sub-a'],
    );
    assert.equal(subs.items[0].plan.name, 'Basic');
    const integrations = await (await req(a, 'integrations')).json();
    assert.equal(integrations.items[0].secret, undefined);
    assert.equal(
      (await req(b, 'integration-update', { id: 'integration-a', revision: 1, enabled: true }))
        .status,
      404,
    );
    assert.equal(
      (await req(a, 'integration-update', { id: 'integration-a', revision: 1, enabled: true }))
        .status,
      200,
    );
    assert.equal(
      (
        await req(
          a,
          'integration-update',
          { id: 'integration-a', revision: 1, enabled: false },
          'customer-operation-002',
        )
      ).status,
      409,
    );
    const quote = await (await req(a, 'quote', { subscriptionId: 'sub-a', planId: 'pro' })).json();
    assert.equal(quote.planId, 'pro');
    const change = {
      subscriptionId: 'sub-a',
      planId: 'pro',
      effectiveAt: quote.effectiveAt,
      fingerprint: quote.fingerprint,
    };
    const submitted = await req(a, 'subscription-change', change);
    assert.equal(submitted.status, 200);
    assert.equal((await submitted.json()).status, 'pending_review');
    assert.equal((await sdk.store.get(tenant, 'subscriptions', 'sub-a')).planId, 'basic');
    assert.equal((await req(a, 'subscription-change', change)).status, 200);
    assert.equal((await req(b, 'quote', { subscriptionId: 'sub-a', planId: 'pro' })).status, 404);
    const file = await fixture.runtime.providers.storage.put(
      tenant,
      'invoices/a.pdf',
      Buffer.from('%PDF-1.7\nfixture'),
    );
    await put('invoices', {
      id: 'invoice-a',
      customerId: actor,
      status: 'paid',
      currency: 'INR',
      totalMinor: 1000,
      fileKey: 'invoices/a.pdf',
      fileVersion: file.version,
    });
    assert.equal((await req(a, 'invoice-download', { id: 'invoice-a' })).status, 200);
    assert.equal((await req(b, 'invoice-download', { id: 'invoice-a' })).status, 404);
    const invited = await req(a, 'invite', { email: 'member@example.test', role: 'member' });
    assert.equal(invited.status, 200);
    const delivery = await invited.json();
    assert.equal(delivery.status, 'completed');
    assert.equal(delivery.secret, undefined);
    assert.equal(fixture.membershipReceipts.get(delivery.id).email, 'member@example.test');
    assert.equal(
      (await req(a, 'invite', { email: 'member@example.test', role: 'member' })).status,
      200,
    );
    assert.equal((await req(a, 'revoke', { id: 'member-a', revision: 1 })).status, 200);
    assert.equal((await sdk.store.get(tenant, 'memberships', 'member-a')).status, 'revoked');
    assert.ok(await sdk.store.get(tenant, 'tenant-membership-revocations', 'member-user'));
    assert.equal(
      await sdk.access.has(
        { tenantId: tenant, actorId: 'member-user', permissions: ['*'] },
        'memberships:read',
      ),
      false,
    );
  } finally {
    await fixture.close();
  }
});

test('membership effects recover ambiguous provider responses and immediately fence revoked identities', async () => {
  const fixture = await startConsoleFixture();
  try {
    const [a, b] = fixture.credentials.customers;
    const sdk = fixture.runtime.sdk,
      tenant = 'fixture-alpha';
    await sdk.store.put(tenant, 'roles', { id: 'member', permissions: [] });
    await sdk.store.put(tenant, 'memberships', {
      id: 'target-member',
      userId: 'target-user',
      role: 'member',
      status: 'active',
      revision: 1,
    });
    await sdk.store.put(tenant, 'users', {
      id: 'target-user',
      verified: true,
      roles: ['member'],
      email: 'target@example.test',
    });
    await sdk.store.put(tenant, 'sessions', {
      id: 'session-a',
      userId: 'target-user',
      revoked: false,
      expires: Date.now() + 60000,
    });
    await sdk.store.put('fixture-beta', 'sessions', {
      id: 'session-a',
      userId: 'target-user',
      revoked: false,
      expires: Date.now() + 60000,
    });
    const req = (token, path, body, key = 'membership-effect-key-01') =>
      fixture.request('/customer-api/runtime/' + path, token, body, { 'idempotency-key': key });
    fixture.membershipFaults.delivery = true;
    const invitation = await (
      await req(a, 'invite', { email: 'target@example.test', role: 'member' })
    ).json();
    assert.equal(invitation.status, 'pending');
    assert.equal(invitation.secret, undefined);
    const recorded = fixture.membershipReceipts.get(invitation.id);
    assert.ok(recorded.code);
    const effect = await sdk.store.get(tenant, 'customer-membership-effects', invitation.id);
    assert.ok(!JSON.stringify(effect).includes(recorded.code));
    assert.equal((await req(b, 'membership-effect-retry', { id: invitation.id })).status, 404);
    fixture.membershipFaults.delivery = false;
    const retry = await (await req(a, 'membership-effect-retry', { id: invitation.id })).json();
    assert.equal(retry.status, 'completed');
    assert.equal(fixture.membershipReceipts.size, 1);
    const effects = await (await req(a, 'membership-effects')).json();
    assert.deepEqual(
      effects.items.map((row) => row.id),
      [invitation.id],
    );
    assert.ok(!JSON.stringify(effects).includes(recorded.code));
    assert.equal((await (await req(b, 'membership-effects')).json()).items.length, 0);
    await sdk.store.put(tenant, 'users', {
      id: 'new-member',
      verified: true,
      roles: [],
      email: 'new@example.test',
    });
    const newInvite = await (
      await req(
        a,
        'invite',
        { email: 'new@example.test', role: 'member' },
        'membership-effect-key-02',
      )
    ).json();
    const newCode = fixture.membershipReceipts.get(newInvite.id).code;
    await sdk.accounts.acceptInvite({ tenantId: tenant, actorId: 'new-member' }, newCode);
    assert.ok(
      (await sdk.store.list(tenant, 'memberships')).some(
        (row) => row.userId === 'new-member' && row.status === 'active',
      ),
    );
    await assert.rejects(
      sdk.accounts.acceptInvite({ tenantId: tenant, actorId: 'new-member' }, newCode),
    );
    fixture.membershipFaults.revocation = true;
    const revoked = await (await req(a, 'revoke', { id: 'target-member', revision: 1 })).json();
    assert.equal(revoked.effect.status, 'pending');
    assert.equal(await sdk.store.get(tenant, 'sessions', 'session-a'), undefined);
    assert.ok(await sdk.store.get('fixture-beta', 'sessions', 'session-a'));
    assert.equal(
      await sdk.access.has(
        { tenantId: tenant, actorId: 'target-user', permissions: ['*'] },
        'memberships:read',
      ),
      false,
    );
    assert.ok(await sdk.store.get(tenant, 'tenant-membership-revocations', 'target-user'));
    fixture.membershipFaults.revocation = false;
    assert.equal(
      (await (await req(a, 'membership-effect-retry', { id: revoked.effect.id })).json()).status,
      'completed',
    );
    assert.equal(fixture.membershipReceipts.size, 3);
  } finally {
    await fixture.close();
  }
});
