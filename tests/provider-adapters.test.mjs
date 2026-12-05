import { test } from 'vitest';
import assert from 'node:assert/strict';
import { S3StorageAdapter } from '../packages/adapters/dist/aws/index.js';
import { EventEmitter } from 'node:events';
import { createMixpanelAdapter } from '../packages/adapters/dist/analytics/mixpanel.js';
import { createPostHogAdapter } from '../packages/adapters/dist/analytics/posthog.js';
import { createBullMqPublisher } from '../packages/adapters/dist/queues/bullmq.js';
import { createRabbitMqPublisher } from '../packages/adapters/dist/queues/rabbitmq.js';

test('analytics providers do not track or identify until consent and stop after withdrawal', () => {
  for (const [factory, names] of [
    [createMixpanelAdapter, ['track', 'opt_in_tracking', 'opt_out_tracking']],
    [createPostHogAdapter, ['capture', 'opt_in_capturing', 'opt_out_capturing']],
  ]) {
    const calls = [];
    const client = Object.fromEntries(
      [...names, 'identify', 'reset'].map((name) => [
        name,
        (...args) => calls.push([name, ...args]),
      ]),
    );
    const adapter = factory(client);
    adapter.track('created');
    adapter.identify('person');
    assert.deepEqual(calls, []);
    adapter.setConsent(true);
    adapter.identify('person');
    adapter.track('created', { value: 1 });
    adapter.setConsent(false);
    adapter.track('ignored');
    assert.deepEqual(
      calls.map(([name]) => name),
      [names[1], 'identify', names[0], names[2], 'reset'],
    );
  }
});

test('BullMQ publisher maps validated IDs to job IDs and propagates broker errors', async () => {
  const calls = [];
  const publisher = createBullMqPublisher({
    async add(...args) {
      calls.push(args);
    },
  });
  await publisher.publish({ id: 'job_1', type: 'report.generate', payload: { report: 'r1' } });
  assert.deepEqual(calls, [['report.generate', { report: 'r1' }, { jobId: 'job_1' }]]);
  await assert.rejects(
    () => publisher.publish({ id: 'not:allowed', type: 'x', payload: {} }),
    /Invalid message/,
  );
  await assert.rejects(
    () =>
      createBullMqPublisher({
        add: async () => {
          throw Error('offline');
        },
      }).publish({ id: '1', type: 'x', payload: {} }),
    /offline/,
  );
});

test('RabbitMQ publisher awaits backpressure and publisher confirms', async () => {
  class Channel extends EventEmitter {
    sent = [];
    sendToQueue(...args) {
      this.sent.push(args);
      return false;
    }
  }
  const channel = new Channel();
  const publisher = createRabbitMqPublisher(channel, 'tasks');
  const pending = publisher.publish({ id: 'job_1', type: 'task.created', payload: { id: 1 } });
  channel.sent[0][3](null);
  channel.emit('drain');
  await pending;
  assert.equal(channel.sent[0][0], 'tasks');
  assert.deepEqual(JSON.parse(channel.sent[0][1].toString()), { id: 1 });
  assert.deepEqual(channel.sent[0][2], {
    persistent: true,
    contentType: 'application/json',
    messageId: 'job_1',
    type: 'task.created',
  });
  assert.equal(channel.listenerCount('close'), 0);
  const nacked = publisher.publish({ id: 'job_nack', type: 'task.created', payload: {} });
  channel.sent[1][3](Error('broker rejected message'));
  await assert.rejects(nacked, /broker rejected/);
  assert.equal(channel.listenerCount('drain'), 0);
  const interrupted = publisher.publish({ id: 'job_2', type: 'task.created', payload: {} });
  channel.emit('close');
  await assert.rejects(interrupted, /closed before drain/);
});

test('queue consumers acknowledge successful work and reject malformed or failed deliveries', async () => {
  const { createBullMqProcessor } = await import('../packages/adapters/dist/queues/bullmq.js');
  const { startRabbitMqConsumer } = await import('../packages/adapters/dist/queues/rabbitmq.js');
  const handled = [];
  const worker = createBullMqProcessor(async (message) => {
    handled.push(message);
  });
  await worker({ id: 'job_1', name: 'report', data: { ok: true } });
  assert.deepEqual(handled, [{ id: 'job_1', type: 'report', payload: { ok: true } }]);
  await assert.rejects(worker({ name: 'report', data: {} }), /Invalid message/);
  let listener;
  const actions = [],
    errors = [];
  const channel = {
    async consume(_queue, callback, options) {
      assert.deepEqual(options, { noAck: false });
      listener = callback;
      return { consumerTag: 'worker' };
    },
    ack(message) {
      actions.push(['ack', message]);
    },
    nack(message, multiple, requeue) {
      actions.push(['nack', message, multiple, requeue]);
    },
    async cancel(tag) {
      actions.push(['cancel', tag]);
    },
  };
  const stop = await startRabbitMqConsumer(
    channel,
    'tasks',
    async (message) => {
      if (message.type === 'fail') throw Error('failed');
    },
    (error) => errors.push(error),
  );
  const valid = { content: Buffer.from('{}'), properties: { messageId: '1', type: 'ok' } };
  const invalid = { content: Buffer.from('bad json'), properties: { messageId: '2', type: 'ok' } };
  const failing = { content: Buffer.from('{}'), properties: { messageId: '3', type: 'fail' } };
  listener(valid);
  listener(invalid);
  listener(failing);
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(actions.some(([action, delivery]) => action === 'ack' && delivery === valid));
  assert.ok(
    actions.some(
      ([action, delivery, , requeue]) =>
        action === 'nack' && delivery === invalid && requeue === false,
    ),
  );
  assert.ok(
    actions.some(
      ([action, delivery, , requeue]) =>
        action === 'nack' && delivery === failing && requeue === false,
    ),
  );
  assert.equal(errors.length, 2);
  await stop();
  assert.deepEqual(actions.at(-1), ['cancel', 'worker']);
});

test('S3 storage pagination sends one bounded tenant-prefixed request per page', async () => {
  const requests = [];
  const base = 'tenants/' + Buffer.from('tenant-a').toString('base64url') + '/';
  const provider = new S3StorageAdapter(
    {
      async send(command) {
        requests.push(command.input);
        return {
          Contents: [
            { Key: base + 'files/a', Size: 4 },
            { Key: base + 'files/b', Size: 5 },
          ],
          IsTruncated: true,
        };
      },
    },
    'fixture-bucket',
  );
  const page = await provider.page('tenant-a', 'files/', 2, 'files/0');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].MaxKeys, 2);
  assert.equal(requests[0].Prefix, base + 'files/');
  assert.equal(requests[0].StartAfter, base + 'files/0');
  assert.equal(page.next, 'files/b');
});

test('S3 inventory can traverse more than ten thousand objects in independent domain batches', async () => {
  const base = 'tenants/' + Buffer.from('large-tenant').toString('base64url') + '/';
  let calls = 0;
  const provider = new S3StorageAdapter(
    {
      async send({ input }) {
        calls++;
        assert.equal(input.MaxKeys, 100);
        assert.ok(input.Prefix.startsWith(base));
        const start = input.StartAfter ? Number(input.StartAfter.split('/').at(-1)) + 1 : 0;
        const count = Math.min(100, 10050 - start);
        return {
          Contents: Array.from({ length: count }, (_, i) => ({
            Key: input.Prefix + String(start + i).padStart(5, '0'),
            Size: 1,
          })),
          IsTruncated: start + count < 10050,
        };
      },
    },
    'fixture-bucket',
  );
  for (const domain of ['documents/', 'reports/']) {
    let after;
    let count = 0;
    do {
      const page = await provider.page('large-tenant', domain, 100, after);
      assert.ok(page.items.every((item) => item.key.startsWith(domain)));
      count += page.items.length;
      after = page.next;
    } while (after);
    assert.equal(count, 10050);
  }
  assert.equal(calls, 202);
});
