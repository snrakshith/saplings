import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { test } from 'vitest';
import express from 'express';
import { createSapling, InMemoryStore, StoreRateState } from '@saplings/sdk';
import { categoryRoutes } from '../templates/starter/backend/src/features/category.ts';
import { serviceRoutes, serviceErrors } from '../templates/starter/backend/src/services/routes.ts';
import { starterScope } from '../templates/starter/backend/src/services/runtime.ts';

test('starter category routes use verified session, private records and transactional replay', async () => {
  const store = new InMemoryStore();
  const sdk = createSapling({
    app: { id: 'category-test', environment: 'test' },
    providers: { store },
  });
  const users = new Map();
  const issue = (tenantId, userId, canWrite) => {
    const token = randomBytes(32).toString('hex');
    users.set(token, {
      tenantId,
      userId,
      roles: [],
      permissions: ['category-records:read', ...(canWrite ? ['category-records:write'] : [])],
    });
    return token;
  };
  const owner = issue('local', 'owner', true);
  const other = issue('local', 'other', true);
  const tenant = issue('other-tenant', 'owner', true);
  const reviewer = issue('local', 'reviewer', false);
  const verify = async (token) => users.get(token);
  const { router, auth } = serviceRoutes({
    store,
    scope: starterScope,
    rateState: new StoreRateState(store),
    secret: randomBytes(32).toString('hex'),
    login: {
      session: verify,
      bearer: verify,
      async signIn({ token }) {
        if (!(await verify(token))) throw Error('Invalid credential');
        return token;
      },
    },
  });
  const app = express();
  app.use(express.json({ limit: '1mb' }), router);
  app.use(
    categoryRoutes(async () => sdk, auth, {
      title: 'Test category',
      transitions: { submitted: ['withdrawn'] },
      fields: [{ key: 'name', label: 'Name', type: 'text', sample: 'Demo' }],
      prepare(input) {
        if (Object.keys(input).length !== 1 || typeof input.name !== 'string' || !input.name.trim())
          throw Error('Invalid name');
        return { name: input.name.trim(), status: 'submitted' };
      },
    }),
  );
  app.use(serviceErrors);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const path = '/api/starter/category';
  const request = (token, suffix = '/records', body, key = 'record-operation-one', extra = {}) =>
    fetch(origin + path + suffix, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(token ? { cookie: 'saplings-starter-session=' + token } : {}),
        'content-type': 'application/json',
        'idempotency-key': key,
        ...extra,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  try {
    assert.equal((await request(undefined)).status, 401);
    assert.equal((await request(owner, '/schema')).status, 200);
    assert.equal((await (await request(reviewer, '/schema')).json()).canWrite, false);
    assert.equal((await request(reviewer, '/records', { name: 'No' })).status, 403);
    assert.equal(
      (await request(owner, '/records', { name: 'Bad', tenantId: 'other' })).status,
      400,
    );
    assert.equal((await request(owner, '/records', { name: 'Bad' }, 'short')).status, 400);
    assert.equal(
      (
        await request(owner, '/records', { name: 'Bad' }, 'record-operation-one', {
          origin: 'https://untrusted.example',
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await request(owner, '/records', undefined, 'record-operation-one', {
          'x-saplings-tenant': 'other-tenant',
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await request(undefined, '/records', undefined, 'record-operation-one', {
          authorization: 'Bearer ' + owner,
        })
      ).status,
      401,
    );
    const created = await request(owner, '/records', { name: 'Demo' });
    assert.equal(created.status, 201);
    const first = await created.json();
    const replay = await request(owner, '/records', { name: 'Demo' });
    assert.equal(replay.status, 201);
    assert.deepEqual(await replay.json(), first);
    assert.equal((await request(owner, '/records', { name: 'Changed' })).status, 409);
    assert.deepEqual(await (await request(other)).json(), []);
    assert.deepEqual(await (await request(tenant)).json(), []);
    assert.deepEqual(await (await request(reviewer)).json(), []);
    assert.deepEqual(await (await request(owner)).json(), [first]);
    const move = { id: first.id, from: 'submitted', to: 'withdrawn' };
    assert.equal((await request(other, '/transition', move, 'transition-operation')).status, 404);
    assert.equal(
      (await request(reviewer, '/transition', move, 'transition-operation')).status,
      403,
    );
    assert.equal(
      (await request(owner, '/transition', { ...move, to: 'approved' }, 'transition-operation'))
        .status,
      409,
    );
    const updated = await request(owner, '/transition', move, 'transition-operation');
    assert.equal(updated.status, 200);
    const changedRecord = await updated.json();
    assert.equal(changedRecord.result.status, 'withdrawn');
    assert.deepEqual(
      await (await request(owner, '/transition', move, 'transition-operation')).json(),
      changedRecord,
    );
    assert.equal((await request(owner, '/transition', move, 'another-operation')).status, 409);
    assert.equal((await store.list('local', 'category-records')).length, 1);
    const audit = await store.list('local', 'audit');
    assert.equal(audit.filter((event) => event.action === 'category-records.created').length, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await sdk.lifecycle.close();
  }
});
