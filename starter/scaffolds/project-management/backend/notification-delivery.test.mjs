import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSapling, defineSaplingConfig, InMemoryStore } from '@saplings/sdk';
import { createProjectInbox } from './inbox.mjs';
import { projectDeliveryHandler } from './notification-delivery.mjs';

test('inbox commit queues one durable event and worker retries with a stable delivery key', async () => {
  const store = new InMemoryStore();
  const inbox = createProjectInbox(store, { externalDelivery: true });
  const delivered = [];
  const sdk = createSapling(
    defineSaplingConfig({
      app: { id: 'project-worker', environment: 'development' },
      providers: { store },
      services: {
        worker: {
          eventHandlers: {
            'project.notification': projectDeliveryHandler(async (message) => {
              delivered.push(message);
              if (delivered.length === 1) throw new Error('Provider temporarily unavailable');
            }),
          },
        },
      },
    }),
  );
  const ctx = { tenantId: 'a', actorId: 'worker', permissions: [] };
  const message = await inbox.notifications.send({
    tenantId: 'a',
    channel: 'inapp',
    to: 'owner',
    body: 'Test event',
  });
  assert.equal((await inbox.inboxForActor({ tenantId: 'a', actorId: 'owner' })).length, 1);
  const id = 'project-notification:' + message.id;
  assert.equal((await store.get('a', 'outbox', id)).status, 'pending');
  assert.equal(await sdk.worker.tick([{ ...ctx, tenantId: 'b' }]), 0);
  assert.equal(await sdk.worker.tick([ctx]), 1);
  const job = await store.get('a', 'durable-jobs', 'outbox:' + id);
  assert.equal(job.status, 'queued');
  assert.equal(job.attempts, 1);
  // Advance the persisted retry clock without sleeping.
  await store.put('a', 'durable-jobs', { ...job, dueAt: new Date(0).toISOString() });
  assert.equal(await sdk.worker.tick([ctx]), 1);
  assert.equal((await store.get('a', 'outbox', id)).status, 'delivered');
  assert.equal(delivered.length, 2);
  assert.equal(delivered[0].idempotencyKey, delivered[1].idempotencyKey);
  assert.equal(delivered[1].recipientId, 'owner');
  assert.equal(await sdk.worker.tick([ctx]), 0);
  await sdk.lifecycle.close();
});
