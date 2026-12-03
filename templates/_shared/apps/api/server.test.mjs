import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { createApp } from './server.mjs';
import { sample, metered } from '../../packages/domain/index.mjs';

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
