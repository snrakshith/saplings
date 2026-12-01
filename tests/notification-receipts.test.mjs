import { test } from 'vitest';
import assert from 'node:assert/strict';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import {
  createDeliveryReceiptHandler,
  normalizeResendReceipt,
  normalizeSendGridReceipts,
  normalizeTwilioReceipt,
} from '../packages/adapters/dist/notifications/receipts.js';

test('receipt handler requires verified events, mapped tenant and durable deduplication', async () => {
  const store = new InMemoryStore();
  let valid = false;
  let mapped = true;
  const receive = createDeliveryReceiptHandler({
    store,
    verify: async (raw) => {
      if (!valid) throw Error('signature rejected');
      return JSON.parse(Buffer.from(raw).toString());
    },
    resolveTenant: async () => (mapped ? 'tenant-a' : undefined),
  });
  const event = {
    provider: 'resend',
    messageId: 'email-1',
    eventId: 'event-1',
    state: 'delivered',
    occurredAt: Date.now(),
  };
  const send = (item) => receive(Buffer.from(JSON.stringify([item])), new Headers());
  await assert.rejects(send(event), /signature rejected/);
  valid = true;
  mapped = false;
  await assert.rejects(send(event), /Unknown delivery mapping/);
  mapped = true;
  assert.equal((await send(event)).processed, 1);
  assert.equal((await send(event)).processed, 0);
  await send({ ...event, state: 'queued', eventId: 'older', occurredAt: event.occurredAt - 1 });
  assert.equal((await store.list('tenant-a', 'delivery-receipts'))[0].state, 'delivered');
  assert.deepEqual(await store.list('tenant-b', 'delivery-receipts'), []);
});

test('provider normalizers map only recognized authenticated delivery events', () => {
  assert.equal(
    normalizeResendReceipt(
      {
        type: 'email.delivered',
        created_at: new Date(0).toISOString(),
        data: { email_id: 'id' },
      },
      'event',
    )[0].state,
    'delivered',
  );
  assert.deepEqual(normalizeResendReceipt({ type: 'email.opened' }, 'event'), []);
  assert.equal(
    normalizeSendGridReceipts([
      {
        event: 'bounce',
        sg_event_id: 'event',
        sg_message_id: 'id',
        timestamp: 10,
      },
    ])[0].state,
    'failed',
  );
  assert.equal(
    normalizeTwilioReceipt(
      new URLSearchParams({
        MessageSid: 'SMid',
        MessageStatus: 'delivered',
      }),
      1000,
    )[0].state,
    'delivered',
  );
});
