import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { createApp } from './server.mjs';
import { createMockPush } from './mock-push.mjs';
import { InMemoryStore } from '@saplings/sdk';
import * as domain from '../../packages/domain/index.mjs';

const { sample, metered } = domain;

test('authenticated action is isolated, validated and idempotent', async () => {
  const token = () => randomBytes(32).toString('hex');
  const owner = token(),
    viewer = token(),
    other = token();
  const server = createApp({
    grants: [
      { token: owner, tenantId: 'north', actorId: 'owner', canWrite: true },
      { token: viewer, tenantId: 'north', actorId: 'viewer', canWrite: false },
      { token: other, tenantId: 'south', actorId: 'owner', canWrite: true },
    ],
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = (secret, body, key = 'operation-1', headers = {}) =>
    fetch(base + '/api/records', {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        authorization: 'Bearer ' + secret,
        'content-type': 'application/json',
        'idempotency-key': key,
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  try {
    assert.equal((await fetch(base + '/healthz')).status, 200);
    assert.equal((await request('invalid')).status, 401);
    const session = await fetch(base + '/api/session', {
      headers: { authorization: 'Bearer ' + owner },
    });
    assert.deepEqual(await session.json(), { tenantId: 'north', actorId: 'owner' });
    const push = (secret, body) =>
      fetch(base + '/api/push', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + secret, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    const deviceId = randomUUID();
    const register = { action: 'register', deviceId };
    if (domain.mobilePush) {
      const config = (secret) =>
        fetch(base + '/api/mobile-config', { headers: { authorization: 'Bearer ' + secret } });
      assert.equal((await config('invalid')).status, 401);
      assert.deepEqual(await (await config(owner)).json(), {
        taskCapture: true,
        simulatedPush: true,
      });
      assert.deepEqual(await (await config(viewer)).json(), {
        taskCapture: false,
        simulatedPush: false,
      });
      assert.equal((await push(viewer, register)).status, 403);
      assert.equal((await push(owner, { ...register, token: 'real-token' })).status, 400);
      assert.equal((await push(owner, register)).status, 200);
      const send = { action: 'test', deviceId, operationId: randomUUID() };
      assert.equal((await push(other, send)).status, 404);
      const receipt = await (await push(owner, send)).json();
      assert.equal(receipt.status, 'simulated_delivery');
      assert.equal(receipt.simulated, true);
      assert.deepEqual(await (await push(owner, send)).json(), receipt);
      assert.equal((await push(owner, { action: 'revoke', deviceId })).status, 200);
      assert.equal((await push(owner, send)).status, 404);
    } else {
      assert.equal((await push(owner, register)).status, 404);
    }
    assert.equal((await request(viewer, sample)).status, 403);
    assert.equal((await request(owner, sample, 'bad')).status, 400);
    assert.equal((await request(owner, { bogus: true })).status, 400);
    assert.equal(
      (await request(owner, undefined, 'operation-1', { 'x-tenant-id': 'south' })).status,
      400,
    );
    const first = await request(owner, sample);
    assert.equal(first.status, metered ? 200 : 201);
    const a = await first.json();
    const again = await request(owner, sample);
    assert.equal(again.status, first.status);
    const b = await again.json();
    if (metered) assert.equal(a.quantity, b.quantity);
    else assert.equal(a.id, b.id);
    const visible = await (await request(viewer)).json();
    const isolated = await (await request(other)).json();
    assert.equal(visible.length, 1);
    if (metered) assert.equal(isolated[0].quantity, 0);
    else assert.deepEqual(isolated, []);
    const key = Object.keys(sample)[0];
    const changed = {
      ...sample,
      [key]: typeof sample[key] === 'number' ? sample[key] + 1 : sample[key] + ' changed',
    };
    assert.equal((await request(owner, changed)).status, 409);
    if (metered) {
      const limit = await request(owner, { quantity: 1000 }, 'operation-over-limit');
      assert.equal(limit.status, 429);
      assert.equal((await (await request(owner)).json())[0].quantity, sample.quantity);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('mock push receipts survive service recreation and concurrent retries', async () => {
  const store = new InMemoryStore();
  const actor = { tenantId: 'north', actorId: 'owner' };
  const other = { tenantId: 'north', actorId: 'other' };
  const deviceId = randomUUID();
  const register = { action: 'register', deviceId };
  const send = { action: 'test', deviceId, operationId: randomUUID() };
  const initial = createMockPush(store);
  await initial.execute(actor, register);
  const reopened = createMockPush(store);
  const [a, b] = await Promise.all([initial.execute(actor, send), reopened.execute(actor, send)]);
  assert.deepEqual(a, b);
  await assert.rejects(reopened.execute(other, send), { status: 404 });
  await reopened.execute(actor, { action: 'revoke', deviceId });
  await assert.rejects(initial.execute(actor, send), { status: 404 });
  await initial.execute(actor, register);
  assert.deepEqual(await reopened.execute(actor, send), a);
});
