import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  InMemoryStore,
  NotificationGovernance,
  WebhookEndpointRegistry,
  MockNotificationDelivery,
  NotificationRetry,
  retryJobKey,
  createSapling,
} from '../packages/sdk/dist/index.js';
import { publicWebhookAddress } from '../packages/sdk/dist/domains/webhook-transport.js';

const author = {
  tenantId: 'batch33-tenant',
  actorId: 'author',
  permissions: [
    'console:notification-templates:read',
    'console:notification-templates:write',
    'console:notification-deliveries:read',
    'console:integration-inventory:read',
    'console:integration-inventory:write',
  ],
};
const reviewer = {
  ...author,
  actorId: 'reviewer',
  permissions: ['console:notification-channels:approve'],
};
const other = { ...author, tenantId: 'another-tenant' };

test('published template revisions are immutable and channel approval is independent and fenced', async () => {
  const store = new InMemoryStore();
  const service = new NotificationGovernance(store, ['host:mail']);
  await store.put(author.tenantId, 'notification-templates', {
    id: 'template',
    revision: 1,
    name: 'Welcome',
    body: 'Hello',
  });
  const first = await service.publish(author, 'template', 1);
  await store.put(author.tenantId, 'notification-templates', {
    id: 'template',
    revision: 2,
    name: 'Welcome',
    body: 'Changed',
  });
  await assert.rejects(service.publish(author, 'template', 1));
  await service.publish(author, 'template', 2);
  assert.equal(
    (await store.get(author.tenantId, 'notification-template-versions', first.id)).body,
    'Hello',
  );
  await assert.rejects(service.publish(other, 'template', 2));
  await assert.rejects(service.configure(author, 'channel', 'email', 'host:unknown', 0));
  await service.configure(author, 'channel', 'email', 'host:mail', 0);
  await assert.rejects(service.approve(author, 'channel', 1));
  await assert.rejects(
    service.approve(
      { ...author, permissions: ['console:notification-channels:approve'] },
      'channel',
      1,
    ),
  );
  await service.configure(author, 'channel', 'email', 'host:mail', 1);
  await assert.rejects(service.approve(reviewer, 'channel', 1));
  assert.equal((await service.approve(reviewer, 'channel', 2)).status, 'active');
});

test('mock delivery handles timeout, bounce, exhaustion, concurrent duplicate and tenant isolation', async () => {
  const store = new InMemoryStore(),
    service = new MockNotificationDelivery(store);
  assert.equal((await service.deliver(author, 'delivery', 'timeout')).status, 'failed');
  await Promise.all(
    Array.from({ length: 8 }, () => service.deliver(author, 'delivery', 'success')),
  );
  assert.equal((await store.list(author.tenantId, 'notification-mock-effects')).length, 1);
  assert.equal((await service.detail(author, 'delivery')).attempts, 2);
  await assert.rejects(service.detail(other, 'delivery'));
  assert.equal((await service.deliver(author, 'bounce', 'bounce')).status, 'bounced');
  for (let i = 0; i < 5; i++) await service.deliver(author, 'timeout', 'timeout');
  assert.equal((await service.inventory(author, true)).items.length, 2);
  await assert.rejects(service.deliver(author, 'timeout', 'success'));
});

test('retry preserves the same provider idempotency key after an ambiguous timeout and redacts receipts', async () => {
  const store = new InMemoryStore(),
    keys = [],
    effects = new Set();
  const driver = async (input) => {
    keys.push(input.idempotencyKey);
    effects.add(input.idempotencyKey);
    if (keys.length === 1) throw Error('ambiguous timeout');
    return { id: 'new-provider-receipt', status: 'sent' };
  };
  const service = new NotificationRetry(store, driver);
  await store.put(author.tenantId, 'notification-deliveries', {
    id: 'delivery',
    channel: 'email',
    subjectId: 'recipient',
    providerId: 'private-receipt',
    status: 'failed',
  });
  const signal = new AbortController().signal;
  await assert.rejects(service.execute(author, 'delivery', signal));
  assert.equal((await service.detail(author, 'delivery')).retryStatus, 'pending-reconciliation');
  await service.execute(author, 'delivery', signal);
  await service.execute(author, 'delivery', signal);
  assert.equal(effects.size, 1);
  assert.equal(keys.length, 2);
  assert.equal(keys[0], keys[1]);
  const detail = await service.detail(author, 'delivery');
  assert.equal(detail.retryStatus, 'accepted');
  assert.doesNotMatch(JSON.stringify(detail), /private-receipt|new-provider-receipt|recipient/);
  await assert.rejects(service.detail(other, 'delivery'));
  await store.put(author.tenantId, 'durable-jobs', {
    id: retryJobKey('delivery'),
    type: 'notification.retry',
    status: 'dead',
    attempts: 5,
    payload: { private: 'never expose' },
  });
  const dead = await service.dead(author);
  assert.equal(dead.items.length, 1);
  assert.doesNotMatch(JSON.stringify(dead), /never expose/);
});

test('webhook registry rejects unapproved endpoints, secrets, events, stale revisions and disabled dispatch', async () => {
  const store = new InMemoryStore();
  const service = new WebhookEndpointRegistry(
    store,
    ['https://example.com/receive'],
    ['host:one', 'host:two'],
    ['created', 'updated'],
  );
  for (const url of [
    'http://example.com/receive',
    'https://127.0.0.1/receive',
    'https://evil.example.com/receive',
  ])
    await assert.rejects(service.register(author, 'bad', url, 'host:one', ['created']));
  await assert.rejects(
    service.register(author, 'bad', 'https://example.com/receive', 'raw-secret', ['created']),
  );
  await assert.rejects(
    service.register(author, 'bad', 'https://example.com/receive', 'host:one', ['unknown']),
  );
  await service.register(author, 'endpoint', 'https://example.com/receive', 'host:one', [
    'created',
  ]);
  await assert.rejects(service.resolveForDelivery(other, 'endpoint', 'created'));
  await service.change(author, 'endpoint', 1, 'rotate', 'host:two');
  await assert.rejects(service.change(author, 'endpoint', 1, 'disable'));
  await service.change(author, 'endpoint', 2, 'subscribe', ['updated']);
  await assert.rejects(service.resolveForDelivery(author, 'endpoint', 'created'));
  assert.equal(
    (await service.resolveForDelivery(author, 'endpoint', 'updated')).secretReference,
    'host:two',
  );
  assert.doesNotMatch(JSON.stringify(await service.inventory(author)), /host:two/);
  await service.change(author, 'endpoint', 3, 'disable');
  await assert.rejects(service.resolveForDelivery(author, 'endpoint', 'updated'));
});

test('webhook egress rejects private and special-use address families', () => {
  for (const address of [
    '127.0.0.1',
    '10.0.0.1',
    '169.254.169.254',
    '172.16.0.1',
    '192.168.0.1',
    '100.64.0.1',
    '192.0.2.1',
    '198.18.0.1',
    '198.51.100.1',
    '203.0.113.1',
    '224.0.0.1',
    '::1',
    '::ffff:127.0.0.1',
  ])
    assert.equal(publicWebhookAddress(address), false, address);
  assert.equal(publicWebhookAddress('8.8.8.8'), true);
});

test('registered worker denies disabled webhook without network access', async () => {
  const sdk = createSapling({
    app: { id: 'batch33', environment: 'test' },
    services: {
      worker: {
        webhookRegistry: {
          endpoints: ['https://example.com/receive'],
          secrets: { 'host:one': 'x'.repeat(32) },
          events: ['created'],
        },
      },
    },
  });
  try {
    const service = new WebhookEndpointRegistry(
      sdk.store,
      ['https://example.com/receive'],
      ['host:one'],
      ['created'],
    );
    await service.register(author, 'endpoint', 'https://example.com/receive', 'host:one', [
      'created',
    ]);
    await service.change(author, 'endpoint', 1, 'disable');
    await sdk.automation.enqueue(author, {
      type: 'webhook.deliver',
      payload: { destination: 'endpoint', event: 'created', payload: {} },
      idempotencyKey: 'disabled-webhook',
      maxAttempts: 1,
    });
    await sdk.automation.work(author);
    assert.equal(
      (await sdk.store.get(author.tenantId, 'durable-jobs', 'disabled-webhook')).status,
      'dead',
    );
  } finally {
    await sdk.lifecycle.close();
  }
});

test('registered retry worker processes one durable delivery and duplicate enqueue is harmless', async () => {
  const keys = new Set();
  const sdk = createSapling({
    app: { id: 'batch33-retry', environment: 'test' },
    services: {
      worker: {
        notificationRetry: async (input) => {
          keys.add(input.idempotencyKey);
          return { id: 'provider-retry', status: 'sent' };
        },
      },
    },
  });
  try {
    await sdk.store.put(author.tenantId, 'notification-deliveries', {
      id: 'retry-original',
      channel: 'email',
      subjectId: 'recipient',
      providerId: 'original',
      status: 'failed',
    });
    const input = {
      type: 'notification.retry',
      payload: { deliveryId: 'retry-original' },
      idempotencyKey: retryJobKey('retry-original'),
    };
    await Promise.all([
      sdk.automation.enqueue(author, input),
      sdk.automation.enqueue(author, input),
    ]);
    await sdk.automation.work(author);
    await sdk.automation.work(author);
    assert.equal(keys.size, 1);
    assert.equal(
      (await sdk.store.get(author.tenantId, 'durable-jobs', input.idempotencyKey)).status,
      'completed',
    );
    assert.equal(
      (await sdk.store.get(author.tenantId, 'notification-deliveries', 'retry-original'))
        .retryStatus,
      'accepted',
    );
  } finally {
    await sdk.lifecycle.close();
  }
});
