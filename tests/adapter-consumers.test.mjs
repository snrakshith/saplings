import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createKafkaConsumerHandler } from '../packages/adapters/dist/queues/kafka.js';
import { createJetStreamConsumerHandler } from '../packages/adapters/dist/queues/nats.js';

const data = Buffer.from(JSON.stringify({ id: 'event-1', type: 'created', payload: {} }));

test('Kafka commits next offset only after handler success, even beyond safe integer range', async () => {
  const calls = [];
  let fail = true;
  const handle = createKafkaConsumerHandler({
    handle: async () => {
      if (fail) throw Error('handler failure');
      calls.push('handled');
    },
    commitOffsets: async (offsets) => calls.push(offsets[0].offset),
  });
  const delivery = {
    topic: 'events',
    partition: 0,
    message: { value: data, offset: '9007199254740993' },
    heartbeat: async () => {},
  };
  await assert.rejects(handle(delivery), /handler failure/);
  assert.deepEqual(calls, []);
  fail = false;
  await handle(delivery);
  assert.deepEqual(calls, ['handled', '9007199254740994']);
});

test('JetStream retries failures and acknowledges poison only after durable dead letter', async () => {
  const calls = [];
  let fail = true;
  let deadFail = true;
  const handle = createJetStreamConsumerHandler({
    maxDeliveries: 2,
    handle: async () => {
      if (fail) throw Error('handler failure');
      calls.push('handled');
    },
    deadLetter: async (input) => {
      if (deadFail) throw Error('dead letter unavailable');
      calls.push(input.reason);
    },
  });
  const delivery = {
    data,
    subject: 'events.created',
    info: { deliveryCount: 1, streamSequence: 10 },
    ackAck: async () => {
      calls.push('ack');
      return true;
    },
    nak: () => calls.push('retry'),
  };
  await handle(delivery);
  assert.deepEqual(calls, ['retry']);
  delivery.info.deliveryCount = 2;
  await assert.rejects(handle(delivery), /dead letter unavailable/);
  assert.deepEqual(calls, ['retry']);
  deadFail = false;
  await handle(delivery);
  assert.deepEqual(calls, ['retry', 'exhausted', 'ack']);
  fail = false;
  await handle(delivery);
  assert.deepEqual(calls.slice(-2), ['handled', 'ack']);
  await handle({ ...delivery, data: Buffer.from('invalid') });
  assert.deepEqual(calls.slice(-2), ['invalid', 'ack']);
});
