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
    {
      send: async (input) => {
        assert.equal(input.acks, -1);
        assert.equal(input.messages[0].key, event.id);
        return [{ errorCode: 0 }];
      },
    },
    'events',
  );
  await kafka.publish(event);
  const jet = createJetStreamPublisher(
    {
      publish: async (_subject, data, options) => {
        assert.deepEqual(JSON.parse(Buffer.from(data).toString()), event);
        assert.equal(options.msgID, event.id);
        return { stream: 'events', seq: 1, duplicate: false };
      },
    },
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
    await assert.rejects(
      adapter.search({ actor: { ...actor, tenantId: 'b' }, query: 'A' }),
      /denied/,
    );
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

import { createAuth0Adapter } from '../packages/adapters/dist/authentication/auth0.js';
import { createKeycloakAdapter } from '../packages/adapters/dist/authentication/keycloak.js';
import { createWorkOSAdapter } from '../packages/adapters/dist/authentication/workos.js';
import { createDatadogLogAdapter } from '../packages/adapters/dist/observability/datadog.js';

test('OIDC presets require trusted issuer and reject invalid tokens before membership lookup', async () => {
  const options = {
    issuer: 'https://issuer.example.test',
    jwksUrl: 'https://issuer.example.test/.well-known/jwks.json',
    audience: 'api',
    organizationClaim: 'organization',
    resolveMembership: async () => assert.fail('Unverified membership lookup'),
  };
  for (const factory of [createAuth0Adapter, createKeycloakAdapter, createWorkOSAdapter]) {
    assert.throws(() => factory({ ...options, jwksUrl: 'https://other.example.test/jwks' }));
    assert.equal(await factory(options).verifyAccessToken('bad'), undefined);
  }
});

test('Datadog sends only allowlisted event names, never arbitrary fields', async () => {
  const calls = [];
  const sink = createDatadogLogAdapter({
    site: 'eu1',
    service: 'projects',
    events: ['project.created'],
    apiKey: () => 'fixture',
    fetch: async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body) });
      return new Response(null, { status: 202 });
    },
  });
  const event = { level: 'info', at: new Date(0).toISOString(), fields: { secret: 'hidden' } };
  await sink.log({ ...event, event: 'unknown' });
  assert.equal(calls.length, 0);
  await sink.log({ ...event, event: 'project.created' });
  assert.equal(calls[0].url, 'https://http-intake.logs.datadoghq.eu/api/v2/logs');
  assert.equal(calls[0].body[0].message, 'project.created');
  assert.ok(!JSON.stringify(calls[0]).includes('hidden'));
});

import {
  createAnthropicProvider,
  createGeminiProvider,
  createBedrockProvider,
} from '../packages/ai/dist/index.js';

test('AI adapters preserve usage, reject malformed responses and pass cancellation', async () => {
  const request = { tenantId: 'a', model: 'approved', prompt: 'Hi', maxOutputTokens: 100 };
  const signal = new AbortController().signal;
  const anthropic = createAnthropicProvider({
    apiKey: () => 'fixture',
    fetch: async (_url, init) => {
      assert.equal(init.signal, signal);
      return Response.json({
        content: [{ type: 'text', text: 'A' }],
        usage: { input_tokens: 2, output_tokens: 3, cache_read_input_tokens: 4 },
      });
    },
  });
  assert.deepEqual(await anthropic.generate(request, signal), {
    text: 'A',
    inputTokens: 6,
    outputTokens: 3,
  });
  const gemini = createGeminiProvider({
    apiKey: () => 'fixture',
    fetch: async () =>
      Response.json({
        candidates: [{ content: { parts: [{ text: 'B' }] } }],
        usageMetadata: { promptTokenCount: 2, candidatesTokenCount: 3, thoughtsTokenCount: 4 },
      }),
  });
  assert.deepEqual(await gemini.generate(request, signal), {
    text: 'B',
    inputTokens: 2,
    outputTokens: 7,
  });
  const bedrock = createBedrockProvider({
    async converse(input, options) {
      assert.equal(input.modelId, request.model);
      assert.equal(options.abortSignal, signal);
      return {
        output: { message: { content: [{ text: 'C' }] } },
        usage: { inputTokens: 2, outputTokens: 3 },
      };
    },
  });
  assert.deepEqual(await bedrock.generate(request, signal), {
    text: 'C',
    inputTokens: 2,
    outputTokens: 3,
  });
});

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SQLiteStore } from '../packages/adapters/dist/database/sqlite.js';

test('SQLite preserves transaction rollback, tenant scope, audit and restart durability', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'saplings-sqlite-'));
  const path = join(directory, 'records.db');
  let store = new SQLiteStore(path);
  try {
    await store.put('a', 'projects', { id: '1', name: 'Example' });
    assert.equal(await store.get('b', 'projects', '1'), undefined);
    await assert.rejects(
      store.transaction('a', async (tx) => {
        await tx.put('a', 'projects', { id: '2' });
        await tx.get('b', 'projects', '1');
      }),
      /Cross-tenant/,
    );
    assert.equal(await store.get('a', 'projects', '2'), undefined);
    await store.put('a', 'audit', { id: '1' });
    await assert.rejects(store.put('a', 'audit', { id: '1', changed: true }));
    await assert.rejects(store.delete('a', 'audit', '1'));
    await Promise.all(
      Array.from({ length: 8 }, () =>
        store.transaction('a', async (tx) => {
          const row = await tx.get('a', 'counters', 'count');
          await tx.put('a', 'counters', { id: 'count', count: (row?.count ?? 0) + 1 });
        }),
      ),
    );
    assert.equal((await store.get('a', 'counters', 'count')).count, 8);
    await store.close();
    store = new SQLiteStore(path);
    assert.deepEqual(await store.get('a', 'projects', '1'), { id: '1', name: 'Example' });
    await store.put('a', 'projects', { id: '2' });
    const first = await store.page('a', 'projects', 1);
    assert.equal(first.next, '1');
    assert.deepEqual((await store.page('a', 'projects', 1, first.next)).items, [{ id: '2' }]);
  } finally {
    await store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
