import assert from 'node:assert/strict';
import { test } from 'vitest';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import { consoleAI } from '../platforms/podium/templates/starter/backend/src/services/console-ai.ts';

test('live AI ledger reserves atomically, settles usage, and rejects duplicate requests', async () => {
  const store = new InMemoryStore();
  const actor = { tenantId: 'tenant-a', actorId: 'author' };
  let calls = 0;
  const ai = consoleAI(store, {
    models: ['approved-model'],
    monthlyTokens: 20,
    provider: {
      async generate() {
        calls++;
        return { text: 'fixture', inputTokens: 3, outputTokens: 2 };
      },
    },
  });
  const input = {
    model: 'approved-model',
    prompt: 'hello',
    maxOutputTokens: 8,
    key: 'request-key-00001',
  };
  const results = await Promise.allSettled([ai.generate(actor, input), ai.generate(actor, input)]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(calls, 1);
  assert.equal((await ai.status(actor)).used, 5);
  assert.equal((await ai.status(actor)).reserved, 0);
  assert.equal((await ai.status({ ...actor, tenantId: 'other' })).used, 0);
  await assert.rejects(
    () => ai.generate(actor, { ...input, key: 'request-key-00002', maxOutputTokens: 20 }),
    /budget exceeded/,
  );
  await assert.rejects(
    () => ai.generate(actor, { ...input, model: 'unapproved' }),
    /Invalid AI request/,
  );
});
test('ambiguous AI failures retain reservations across service recreation', async () => {
  const store = new InMemoryStore();
  const ctx = { tenantId: 'tenant-a', actorId: 'author' };
  const options = {
    models: ['approved-model'],
    monthlyTokens: 20,
    provider: {
      async generate() {
        throw Error('private provider error');
      },
    },
  };
  const input = {
    model: 'approved-model',
    prompt: 'hello',
    maxOutputTokens: 8,
    key: 'request-key-00003',
  };
  await assert.rejects(
    () => consoleAI(store, options).generate(ctx, input),
    /outcome is ambiguous/,
  );
  const reopened = consoleAI(store, options);
  assert.equal((await reopened.status(ctx)).reserved, 13);
  await assert.rejects(() => reopened.generate(ctx, input), /already recorded/);
});

test('independent AI reconciliation conservatively settles old reservations without refunding unknown usage', async () => {
  const store = new InMemoryStore();
  const ctx = { tenantId: 'tenant-a', actorId: 'author' };
  const reviewer = { ...ctx, actorId: 'reviewer', permissions: ['console:ai:reconcile'] };
  const ai = consoleAI(store, {
    models: ['approved-model'],
    monthlyTokens: 20,
    provider: {
      async generate() {
        throw Error('fixture failure');
      },
    },
  });
  await assert.rejects(() =>
    ai.generate(ctx, {
      model: 'approved-model',
      prompt: 'hello',
      maxOutputTokens: 8,
      key: 'fixture-request-12345',
    }),
  );
  const [reservation] = await store.list(ctx.tenantId, 'console-ai-requests');
  const input = { id: reservation.id, evidenceRef: 'INC-001' };
  await assert.rejects(() => ai.reconcile(reviewer, input), /too recent/);
  await store.put(ctx.tenantId, 'console-ai-requests', {
    ...reservation,
    createdAt: new Date(Date.now() - 301000).toISOString(),
  });
  await assert.rejects(
    () => ai.reconcile({ ...reviewer, actorId: ctx.actorId }, input),
    /Independent/,
  );
  await assert.rejects(() => ai.reconcile({ ...reviewer, tenantId: 'other' }, input), /not found/);
  const result = await ai.reconcile(reviewer, input);
  assert.equal(result.actual, 13);
  assert.deepEqual(await ai.reconcile(reviewer, input), result);
  assert.equal((await ai.status(ctx)).reserved, 0);
  assert.equal((await ai.status(ctx)).used, 13);
  assert.equal((await ai.status(ctx)).remaining, 7);
});
