import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createResendAdapter } from '../packages/adapters/dist/notifications/resend.js';
import { createSendGridAdapter } from '../packages/adapters/dist/notifications/sendgrid.js';
import { createTwilioSmsAdapter } from '../packages/adapters/dist/notifications/twilio.js';
import { createNodemailerAdapter } from '../packages/adapters/dist/notifications/nodemailer.js';
import { createFirebasePushAdapter } from '../packages/adapters/dist/notifications/firebase.js';

const message = {
  tenantId: 'a',
  channel: 'email',
  to: 'recipient@example.test',
  body: 'Example',
  metadata: { idempotencyKey: 'event-1' },
};
const base = {
  authorize: (input) => input.tenantId === 'a',
  from: 'sender@example.test',
  apiKey: () => 'fixture',
};

test('Resend and SendGrid authorize and return provider acceptance without claiming delivery', async () => {
  const calls = [];
  const resend = createResendAdapter({
    ...base,
    fetch: async (url, init) => {
      calls.push({ url, init });
      return Response.json({ id: 'email-1' });
    },
  });
  await assert.rejects(resend.send({ ...message, tenantId: 'b' }), /denied/);
  assert.equal(calls.length, 0);
  assert.deepEqual(await resend.send(message), { id: 'email-1', status: 'queued' });
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  assert.equal(calls[0].init.redirect, 'error');
  assert.match(calls[0].init.headers['idempotency-key'], /^[a-f0-9]{64}$/);
  await resend.send(message);
  assert.equal(calls[0].init.headers['idempotency-key'], calls[1].init.headers['idempotency-key']);
  const sendgrid = createSendGridAdapter({
    ...base,
    fetch: async () => new Response(null, { status: 202, headers: { 'x-message-id': 'sg-1' } }),
  });
  assert.deepEqual(await sendgrid.send(message), { id: 'sg-1', status: 'queued' });
  await assert.rejects(sendgrid.send({ ...message, to: 'a@b.test,c@d.test' }), /email/);
});

test('SMS, SMTP and Firebase accept only supported channels and verified destinations', async () => {
  const twilio = createTwilioSmsAdapter({
    ...base,
    accountSid: 'AC' + 'a'.repeat(32),
    from: '+12025550123',
    authToken: () => 'fixture',
    fetch: async (_url, init) => {
      assert.equal(init.body.get('To'), '+12025550124');
      return Response.json({ sid: 'SMfixture', status: 'queued' });
    },
  });
  await assert.rejects(twilio.send(message), /Invalid notification/);
  assert.equal(
    (await twilio.send({ ...message, channel: 'sms', to: '+12025550124' })).id,
    'SMfixture',
  );
  const smtp = createNodemailerAdapter(
    { sendMail: async () => ({ messageId: 'smtp-1', accepted: [message.to] }) },
    base,
  );
  assert.equal((await smtp.send(message)).status, 'queued');
  const push = createFirebasePushAdapter({ send: async () => 'fcm-1' }, base);
  assert.equal((await push.send({ ...message, channel: 'push', to: 'device-token' })).id, 'fcm-1');
  await assert.rejects(push.send({ ...message, channel: 'push', tenantId: 'b' }), /denied/);
});

import { createKafkaPublisher } from '../packages/adapters/dist/queues/kafka.js';
import { createJetStreamPublisher } from '../packages/adapters/dist/queues/nats.js';
import { createVaultSecrets } from '../packages/adapters/dist/secrets/vault.js';
import { createOpenSearchAdapter } from '../packages/adapters/dist/search/opensearch.js';
import { createElasticsearchAdapter } from '../packages/adapters/dist/search/elasticsearch.js';
import { createAlgoliaAdapter } from '../packages/adapters/dist/search/algolia.js';

test('Kafka and JetStream require acknowledgements and preserve stable event IDs', async () => {
  const event = { id: 'event-1', type: 'created', payload: { name: 'Example' } };
  const kafka = createKafkaPublisher(
    { send: async (input) => {
      assert.equal(input.acks, -1);
      assert.equal(input.messages[0].key, event.id);
      return [{ errorCode: 0 }];
    } },
    'events',
  );
  await kafka.publish(event);
  const jet = createJetStreamPublisher(
    { publish: async (_subject, data, options) => {
      assert.deepEqual(JSON.parse(Buffer.from(data).toString()), event);
      assert.equal(options.msgID, event.id);
      return { stream: 'events', seq: 1, duplicate: false };
    } },
    'events.created',
  );
  await jet.publish(event);
  await assert.rejects(jet.publish({ ...event, id: 'bad/id' }), /Invalid message/);
  await assert.rejects(
    createKafkaPublisher({ send: async () => [] }, 'events').publish(event),
    /acknowledge/,
  );
});

test('Vault reads allowlisted KV v2 fields only', async () => {
  let calls = 0;
  const vault = createVaultSecrets({
    origin: 'https://vault.example.test',
    mount: 'secret',
    token: () => 'fixture',
    secrets: { mail: { path: 'app/email', field: 'key' } },
    fetch: async (url) => {
      calls++;
      assert.equal(url, 'https://vault.example.test/v1/secret/data/app/email');
      return Response.json({ data: { data: { key: 'fixture-value', other: 'hidden' } } });
    },
  });
  await assert.rejects(vault.read('../secret'), /Unknown secret/);
  assert.equal(calls, 0);
  assert.equal(await vault.read('mail'), 'fixture-value');
});

test('search scopes indexes by verified tenant and projects allowed fields', async () => {
  const actor = { tenantId: 'a', actorId: 'owner', permissions: [] };
  const options = {
    origin: 'https://search.example.test',
    authorization: () => 'Basic fixture',
    indexPrefix: 'projects',
    fields: ['name'],
    authorize: (input) => input.tenantId === 'a',
  };
  for (const factory of [createOpenSearchAdapter, createElasticsearchAdapter]) {
    const adapter = factory({
      ...options,
      fetch: async (url, init) => {
        const index = new URL(url).pathname.split('/')[1];
        assert.match(index, /^projects-[a-f0-9]{64}$/);
        assert.deepEqual(JSON.parse(init.body)._source, ['name']);
        return Response.json({
          hits: { hits: [{ _index: index, _id: '1', _source: { name: 'A', secret: 'no' } }] },
        });
      },
    });
    assert.deepEqual(await adapter.search({ actor, query: 'A' }), [
      { id: '1', document: { name: 'A' } },
    ]);
    await assert.rejects(adapter.search({ actor: { ...actor, tenantId: 'b' }, query: 'A' }), /denied/);
  }
  const algolia = createAlgoliaAdapter({
    ...options,
    applicationId: 'Example123',
    apiKey: () => 'fixture',
    fetch: async (url) => {
      assert.match(url, /projects-[a-f0-9]{64}\/query$/);
      return Response.json({ hits: [{ objectID: '1', name: 'A', secret: 'no' }] });
    },
  });
  assert.deepEqual(await algolia.search({ actor, query: 'A' }), [
    { id: '1', document: { name: 'A' } },
  ]);
});
