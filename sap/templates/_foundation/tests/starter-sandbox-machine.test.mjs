import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'vitest';
import express from 'express';
import { createSapling, InMemoryStore } from '@saplings/sdk';
import {
  sandboxEnabled,
  sandboxActor,
  simulateSubscription,
  simulateCheckout,
  sandboxAI,
} from '../platforms/podium/templates/starter/backend/src/services/sandbox.ts';
import { machineRoutes } from '../platforms/podium/templates/starter/backend/src/features/machine-routes.ts';
import { createServiceAuth } from '../platforms/podium/templates/starter/backend/src/services/auth.ts';
import { serviceErrors } from '../platforms/podium/templates/starter/backend/src/services/routes.ts';

test('mock provider workflows run against isolated SDK ledgers, never real tenant records', async () => {
  assert.equal(sandboxEnabled('local', undefined, {}), false);
  assert.equal(sandboxEnabled('durable', 'staging', { SAPLINGS_SANDBOX: 'true' }), true);
  assert.throws(() => sandboxEnabled('durable', 'production', { SAPLINGS_SANDBOX: 'true' }));
  assert.throws(() =>
    sandboxEnabled('local', undefined, { NODE_ENV: 'production', SAPLINGS_SANDBOX: 'true' }),
  );
  const store = new InMemoryStore();
  const sdk = createSapling({
    app: { id: 'mock-tests', environment: 'test' },
    providers: { store },
  });
  const actor = { tenantId: 'local', actorId: 'author', permissions: [] };
  try {
    for (const outcome of ['paid', 'declined', 'requires_action', 'pending']) {
      const input = { key: 'simulation-key-' + outcome, outcome };
      const result = await simulateSubscription(sdk, actor, input);
      assert.equal(result.invoiceStatus, outcome === 'paid' ? 'paid' : 'open');
      assert.equal(result.subscriptionStatus, outcome === 'declined' ? 'past_due' : 'active');
      assert.deepEqual(await simulateSubscription(sdk, actor, input), result);
      assert.equal(result.mode, 'mock');
    }
    await assert.rejects(
      simulateSubscription(sdk, actor, { key: 'simulation-key-paid', outcome: 'declined' }),
      { status: 409 },
    );
    const ctx = sandboxActor(actor);
    assert.equal((await store.list(ctx.tenantId, 'invoices')).length, 4);
    assert.equal((await store.list('local', 'invoices')).length, 0);
    const checkout = { key: 'checkout-test-key-123', amountMinor: 1200 };
    const order = await simulateCheckout(sdk, actor, checkout);
    assert.equal(order.captured, false);
    assert.deepEqual(await simulateCheckout(sdk, actor, checkout), order);
    assert.deepEqual(await simulateCheckout(sdk, actor, { ...checkout, recover: true }), order);
    assert.equal((await store.list('local', 'payment-orders')).length, 0);
    const ai = sandboxAI(store);
    const result = await ai.generate(ctx, {
      model: 'mock-extractive',
      prompt: 'one two three',
      maxOutputTokens: 2,
      key: 'mock-ai-key-123456',
    });
    assert.equal(result.text, 'one two');
    assert.equal((await ai.status(ctx)).used, 5);
    await assert.rejects(
      ai.generate(ctx, {
        model: 'mock-extractive',
        prompt: 'one two three',
        maxOutputTokens: 2,
        key: 'mock-ai-key-123456',
      }),
    );
    assert.equal((await ai.status(sandboxActor({ ...actor, actorId: 'other' }))).used, 0);
  } finally {
    await sdk.lifecycle.close();
  }
});

test('machine API scopes, quota, revocation and replay are enforced through SDK', async () => {
  const store = new InMemoryStore();
  const sdk = createSapling({
    app: { id: 'machine-test', environment: 'test' },
    providers: { store },
  });
  const token = randomBytes(32).toString('hex');
  const verify = async (value) =>
    value === token
      ? { tenantId: 'local', userId: 'author', roles: [], permissions: ['machine-api:admin'] }
      : undefined;
  const auth = createServiceAuth(
    { session: verify, bearer: verify, signIn: async () => token },
    randomBytes(32).toString('hex'),
    false,
  );
  const app = express();
  app.use(
    express.json(),
    machineRoutes(async () => sdk, auth, { enabled: true, tenantId: 'local' }),
    serviceErrors,
  );
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const call = (path, data, headers = {}) =>
    fetch(origin + path, {
      method: data === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  const admin = { cookie: 'saplings-starter-session=' + token };
  try {
    assert.equal((await call('/api/starter/machine/keys', { name: 'Denied' })).status, 401);
    const created = await call('/api/starter/machine/keys', { name: 'Integration' }, admin);
    assert.equal(created.status, 201);
    const key = await created.json();
    const listed = await (await call('/api/starter/machine', undefined, admin)).json();
    assert.equal(listed.keys.length, 1);
    assert.equal(Object.hasOwn(listed.keys[0], 'digest'), false);
    assert.equal(Object.hasOwn(listed.keys[0], 'secret'), false);
    const machine = {
      authorization: 'Bearer ' + key.secret,
      'idempotency-key': 'machine-operation-1',
    };
    assert.equal(
      (await call('/api/v1/usage', undefined, { ...machine, 'x-tenant-id': 'other' })).status,
      400,
    );
    assert.equal((await call('/api/v1/usage', undefined, admin)).status, 400);
    const first = await call('/api/v1/usage', { quantity: 3 }, machine);
    assert.equal(first.status, 200);
    assert.equal((await first.json()).quantity, 3);
    assert.equal(
      (await (await call('/api/v1/usage', { quantity: 3 }, machine)).json()).quantity,
      3,
    );
    assert.equal((await call('/api/v1/usage', { quantity: 4 }, machine)).status, 409);
    assert.equal(
      (
        await call(
          '/api/v1/usage',
          { quantity: 1000 },
          { ...machine, 'idempotency-key': 'machine-operation-2' },
        )
      ).status,
      429,
    );
    const ctx = {
      tenantId: 'local',
      actorId: 'author',
      permissions: ['billing:read', 'billing:write'],
    };
    const period = new Date().toISOString().slice(0, 7);
    await sdk.billing.setQuota(ctx, 'api.requests', 5, period);
    assert.equal(
      (
        await call(
          '/api/v1/usage',
          { quantity: 3 },
          { ...machine, 'idempotency-key': 'machine-operation-3' },
        )
      ).status,
      429,
    );
    assert.equal((await sdk.billing.getUsage(ctx, 'api.requests', period)).limit, 5);
    // Five authenticated usage requests have already consumed this principal's bucket.
    for (let i = 0; i < 55; i++)
      assert.equal((await call('/api/v1/usage', undefined, machine)).status, 200);
    assert.equal((await call('/api/v1/usage', undefined, machine)).status, 429);
    const second = await call('/api/starter/machine/keys', { name: 'Independent' }, admin);
    assert.equal(second.status, 201);
    const secondKey = await second.json();
    assert.equal(
      (await call('/api/v1/usage', undefined, { authorization: 'Bearer ' + secondKey.secret }))
        .status,
      200,
    );
    assert.equal((await call('/api/starter/machine/revoke', { id: key.id }, admin)).status, 200);
    assert.equal((await call('/api/v1/usage', undefined, machine)).status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await sdk.lifecycle.close();
  }
});
