import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  createSapling,
  InMemoryStore,
  addSupportComment,
  supportTicketDetail,
  requestSupportEscalation,
  executeSupportEscalation,
} from '../packages/sdk/dist/index.js';
import { RealtimeHub } from '../packages/sdk/dist/realtime/index.js';
import {
  createCollaborationService,
  createMemoryRevisionStore,
  RevisionConflict,
} from '../packages/sdk/dist/collaboration/index.js';
import {
  createOfflineQueue,
  createMemoryOfflineStore,
} from '../packages/sdk/dist/offline/index.js';
import { startConsoleFixture } from '../platforms/podium/tests/fixtures/harness.mjs';

test('support comments are scoped, idempotent, and internal notes never enter customer status', async () => {
  const store = new InMemoryStore();
  const sdk = createSapling({
    app: { id: 'batch36-support', environment: 'test' },
    providers: { store },
    services: { supportSla: { targetMs: 60000 } },
  });
  const manager = {
    tenantId: 'north',
    actorId: 'support',
    permissions: ['console:support-tickets:read', 'tickets:manage'],
  };
  const customer = { tenantId: 'north', actorId: 'north-customer', permissions: [] };
  const createdAt = new Date(Date.now() - 120000).toISOString();
  const ticket = {
    id: 'ticket1',
    requester: customer.actorId,
    status: 'open',
    subject: 'Help',
    body: 'private original',
    createdAt,
  };
  try {
    await store.put('north', 'tickets', ticket);
    const publicInput = {
      id: 'ticket1',
      body: 'Public reply',
      key: 'public-key-00000001',
      internal: false,
    };
    const first = await addSupportComment(sdk, manager, publicInput, true);
    assert.deepEqual(await addSupportComment(sdk, manager, publicInput, true), first);
    await assert.rejects(
      addSupportComment(sdk, manager, { ...publicInput, body: 'changed' }, true),
      { statusCode: 409 },
    );
    await addSupportComment(
      sdk,
      manager,
      { ...publicInput, key: 'internal-key-000001', body: 'Private note', internal: true },
      true,
    );
    await addSupportComment(sdk, customer, {
      ...publicInput,
      key: 'customer-key-000001',
      body: 'Customer reply',
    });
    const view = await supportTicketDetail(sdk, customer, { id: 'ticket1' });
    assert.equal(view.status, 'open');
    assert.deepEqual(view.comments.map((c) => c.body).sort(), ['Customer reply', 'Public reply']);
    assert.ok(!JSON.stringify(view).includes('private original'));
    assert.ok(!JSON.stringify(view).includes('Private note'));
    assert.ok(!('sla' in view));
    await assert.rejects(supportTicketDetail(sdk, customer, { id: 'ticket1', internal: true }), {
      statusCode: 403,
    });
    await assert.rejects(
      supportTicketDetail(sdk, { ...customer, actorId: 'another-user' }, { id: 'ticket1' }),
      { statusCode: 404 },
    );
    await assert.rejects(
      supportTicketDetail(sdk, { ...customer, tenantId: 'south' }, { id: 'ticket1' }),
      { statusCode: 404 },
    );
    await assert.rejects(
      addSupportComment(sdk, customer, {
        ...publicInput,
        key: 'customer-key-000002',
        internal: true,
      }),
      { statusCode: 403 },
    );
    await assert.rejects(
      addSupportComment(sdk, customer, {
        ...publicInput,
        key: 'customer-key-000003',
        body: 'x'.repeat(2001),
      }),
      { statusCode: 400 },
    );
    const internal = await supportTicketDetail(
      sdk,
      manager,
      { id: 'ticket1', internal: true },
      true,
    );
    assert.equal(internal.comments[0].body, 'Private note');
    assert.equal(internal.sla.overdue, true);
    await store.put('north', 'tickets', {
      ...ticket,
      id: 'fresh',
      createdAt: new Date().toISOString(),
    });
    await assert.rejects(requestSupportEscalation(sdk, manager, 'fresh'), { statusCode: 409 });
    const [one, two] = await Promise.all([
      requestSupportEscalation(sdk, manager, 'ticket1'),
      requestSupportEscalation(sdk, manager, 'ticket1'),
    ]);
    assert.equal(one.id, two.id);
    await sdk.automation.work(manager);
    assert.ok((await store.get('north', 'tickets', 'ticket1')).slaEscalatedAt);
    assert.deepEqual(
      await executeSupportEscalation(sdk, manager, { ticketId: 'ticket1', openedAt: createdAt }),
      { escalated: false },
    );
    await store.put('north', 'tickets', { ...ticket, id: 'resolved', status: 'resolved' });
    assert.deepEqual(
      await executeSupportEscalation(sdk, manager, { ticketId: 'resolved', openedAt: createdAt }),
      { escalated: false },
    );
  } finally {
    await sdk.lifecycle.close();
  }
});

test('realtime presence and disconnect reasons are tenant scoped and aggregate only', async () => {
  const hub = new RealtimeHub({ authenticate: () => undefined, authorize: () => true });
  try {
    const p = { tenantId: 'north', userId: 'north-private-user' };
    const a = hub.connect(
        p,
        () => {},
        () => {},
      ),
      b = hub.connect(
        p,
        () => {},
        () => {},
      );
    const foreign = hub.connect(
      { tenantId: 'south', userId: 'south-private-user' },
      () => {},
      () => {},
    );
    await a.subscribe('private-channel');
    await foreign.subscribe('foreign-channel');
    let d = hub.tenantDiagnostics('north');
    assert.equal(d.activeConnections, 2);
    assert.equal(d.activeUsers, 1);
    assert.equal(d.activeSubscriptions, 1);
    await foreign.close('delivery');
    await a.close('heartbeat');
    await a.close('heartbeat');
    d = hub.tenantDiagnostics('north');
    assert.equal(d.activeConnections, 1);
    assert.equal(d.activeSubscriptions, 0);
    assert.equal(d.disconnects.heartbeat, 1);
    assert.equal(d.disconnects.delivery, 0);
    assert.equal(hub.tenantDiagnostics('south').disconnects.delivery, 1);
    assert.doesNotMatch(JSON.stringify(d), /private-user|private-channel|foreign-channel/);
    await b.close();
  } finally {
    await hub.close();
  }
});

test('collaboration diagnostics count authorized stale writes without content or identity', async () => {
  const service = createCollaborationService({
    store: createMemoryRevisionStore(),
    authorize: (actor, scope) => actor.tenantId === scope.tenantId,
    parse: (v) => v,
  });
  const actor = { tenantId: 'north', id: 'secret-actor' },
    scope = { tenantId: 'north', documentId: 'secret-doc' };
  await service.save(actor, scope, 0, { text: 'secret-content' });
  await assert.rejects(service.save(actor, scope, 0, { text: 'replacement' }), RevisionConflict);
  await assert.rejects(
    service.save(actor, { ...scope, tenantId: 'south' }, 0, {}),
    /access denied/,
  );
  assert.equal(service.tenantDiagnostics('north').conflicts, 1);
  assert.equal(service.tenantDiagnostics('south').conflicts, 0);
  assert.doesNotMatch(JSON.stringify(service.tenantDiagnostics('north')), /secret-|replacement/);
  assert.deepEqual(await service.read(actor, scope), {
    version: 1,
    value: { text: 'secret-content' },
  });
});

test('offline replay preserves order and stable ids after a lost acknowledgement', async () => {
  const store = createMemoryOfflineStore(),
    effects = new Set(),
    attempts = [];
  let lose = true;
  const queue = createOfflineQueue(store, async (op) => {
    attempts.push(op.id);
    effects.add(op.id);
    if (op.id === 'secret-b' && lose) {
      lose = false;
      throw Error('private error');
    }
  });
  for (const id of ['secret-a', 'secret-b', 'secret-c'])
    await queue.enqueue({ id, payload: 'private content' });
  assert.equal((await queue.flush()).stopped, 'failed');
  assert.deepEqual(
    (await store.list()).map((op) => op.id),
    ['secret-b', 'secret-c'],
  );
  let health = await queue.diagnostics();
  assert.equal(health.pending, 2);
  assert.equal(health.acknowledged, 1);
  assert.equal(health.failures, 1);
  assert.equal((await queue.flush()).stopped, 'empty');
  assert.deepEqual(attempts, ['secret-a', 'secret-b', 'secret-b', 'secret-c']);
  assert.equal(effects.size, 3);
  health = await queue.diagnostics();
  assert.equal(health.pending, 0);
  assert.equal(health.attempted, 4);
  assert.equal(health.acknowledged, 3);
  assert.deepEqual(
    health.events.filter((e) => e.outcome === 'attempt').map((e) => e.sequence),
    [1, 2, 2, 3],
  );
  assert.doesNotMatch(JSON.stringify(health), /secret-|private/);
  const conflict = createOfflineQueue(store, async () => {
    throw { status: 409 };
  });
  await conflict.enqueue({ id: 'conflict', payload: 1 });
  assert.equal((await conflict.flush()).stopped, 'failed');
  assert.equal((await conflict.diagnostics()).conflicts, 1);
  assert.equal((await conflict.diagnostics()).pending, 1);
});

test('customer HTTP account reads and review requests deny foreign tenants and billing owners', async () => {
  const fixture = await startConsoleFixture();
  try {
    const { sdk } = fixture.runtime;
    const [north, south] = fixture.credentials.customers;
    for (const [tenant, owner, tag] of [
      ['fixture-alpha', 'fixture-customer-alpha', 'alpha'],
      ['fixture-beta', 'fixture-customer-beta', 'beta'],
    ]) {
      await sdk.store.put(tenant, 'memberships', {
        id: tag + '-member',
        userId: tag + ' member',
        status: 'active',
        role: 'member',
        secret: 'hidden',
      });
      await sdk.store.put(tenant, 'plans', { id: tag + '-plan', name: tag + ' plan' });
      await sdk.store.put(tenant, 'subscriptions', {
        id: tag + '-sub',
        customerId: owner,
        planId: tag + '-plan',
        status: 'active',
        secret: 'hidden',
      });
      await sdk.store.put(tenant, 'tickets', {
        id: tag + '-ticket',
        requester: owner,
        subject: tag + ' ticket',
        status: 'open',
      });
    }
    await sdk.store.put('fixture-alpha', 'subscriptions', {
      id: 'other-owner',
      customerId: 'another',
      status: 'active',
    });
    for (const section of ['team', 'billing', 'tickets']) {
      const response = await fixture.request('/customer-api/' + section, north);
      assert.equal(response.status, 200);
      const page = await response.json();
      assert.equal(page.items.length, 1);
      assert.match(page.items[0].id, /^alpha-/);
      assert.doesNotMatch(JSON.stringify(page), /beta-|hidden|other-owner/);
      const second = await fixture.request('/customer-api/' + section, south);
      assert.equal(second.status, 200);
      assert.match((await second.json()).items[0].id, /^beta-/);
    }
    const headers = { 'idempotency-key': 'batch36-review-0001' };
    assert.equal(
      (await fixture.request('/customer-api/team/review', north, { id: 'beta-member' }, headers))
        .status,
      404,
    );
    assert.equal(
      (await fixture.request('/customer-api/billing/review', north, { id: 'other-owner' }, headers))
        .status,
      404,
    );
    assert.equal(
      (await fixture.request('/customer-api/team?tenantId=fixture-beta', north)).status,
      400,
    );
    const valid = await fixture.request(
      '/customer-api/team/review',
      north,
      { id: 'alpha-member' },
      headers,
    );
    assert.equal(valid.status, 201);
    const record = await valid.json();
    const retry = await fixture.request(
      '/customer-api/team/review',
      north,
      { id: 'alpha-member' },
      headers,
    );
    assert.equal(retry.status, 201);
    assert.deepEqual(await retry.json(), record);
    assert.equal((await fixture.request('/customer-api/ticket?id=beta-ticket', north)).status, 404);
    assert.equal(
      (await fixture.request('/customer-api/team', fixture.credentials.admin)).status,
      401,
    );
    assert.equal((await fixture.request('/api/projects', north)).status, 401);
    assert.equal(
      (await sdk.store.get('fixture-alpha', 'memberships', 'alpha-member')).status,
      'active',
    );
  } finally {
    await fixture.close();
  }
});
