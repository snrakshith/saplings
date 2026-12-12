import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { test } from 'vitest';
import express from 'express';
import { createSapling, InMemoryStore, StoreRateState } from '@saplings/sdk';
import { categoryRoutes } from '../platforms/podium/templates/starter/backend/src/features/category.ts';
import {
  serviceRoutes,
  serviceErrors,
} from '../platforms/podium/templates/starter/backend/src/services/routes.ts';
import { starterScope } from '../platforms/podium/templates/starter/backend/src/services/runtime.ts';

test('starter category routes use verified session, private records and transactional replay', async () => {
  const store = new InMemoryStore();
  const sdk = createSapling({
    app: { id: 'category-test', environment: 'test' },
    providers: { store },
  });
  const users = new Map();
  const issue = (tenantId, userId, canWrite, canReview = false) => {
    const token = randomBytes(32).toString('hex');
    users.set(token, {
      tenantId,
      userId,
      roles: [],
      permissions: [
        'category-records:read',
        ...(canWrite ? ['category-records:write'] : []),
        ...(canReview ? ['category-records:review'] : []),
      ],
    });
    return token;
  };
  const owner = issue('local', 'owner', true);
  const other = issue('local', 'other', true);
  const tenant = issue('other-tenant', 'owner', true);
  const reviewer = issue('local', 'reviewer', false, true);
  const dualRole = issue('local', 'owner', true, true);
  const externalReviewer = issue('other-tenant', 'reviewer', false, true);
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
      reviewTransitions: { submitted: ['approved', 'rejected'] },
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
    // A Starter runtime is bound to one tenant; foreign sessions fail closed.
    const foreignRecords = await request(tenant);
    assert.equal(foreignRecords.status, 403);
    assert.deepEqual(await foreignRecords.json(), { error: 'Tenant is not active.' });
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
      403,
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
    const next = await (
      await request(owner, '/records', { name: 'Review' }, 'review-create')
    ).json();
    const decision = { id: next.id, from: 'submitted', to: 'approved' };
    assert.equal((await request(owner, '/reviews')).status, 403);
    assert.deepEqual(await (await request(reviewer, '/reviews')).json(), [next]);
    const foreignReviews = await request(externalReviewer, '/reviews');
    assert.equal(foreignReviews.status, 403);
    assert.deepEqual(await foreignReviews.json(), { error: 'Tenant is not active.' });
    assert.equal((await request(dualRole, '/transition', decision, 'review-decision')).status, 403);
    assert.equal(
      (await request(externalReviewer, '/transition', decision, 'review-decision')).status,
      403,
    );
    const accepted = await request(reviewer, '/transition', decision, 'review-decision');
    assert.equal(accepted.status, 200);
    const approved = await accepted.json();
    assert.equal(approved.result.status, 'approved');
    assert.deepEqual(
      await (await request(reviewer, '/transition', decision, 'review-decision')).json(),
      approved,
    );
    assert.equal(
      (await request(reviewer, '/transition', { ...decision, to: 'rejected' }, 'review-other'))
        .status,
      409,
    );
    assert.deepEqual(await (await request(reviewer, '/reviews')).json(), []);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await sdk.lifecycle.close();
  }
});

test('category limits reject excessive requests before auth and before SDK resource access', async () => {
  let identities = 0;
  let peerExceeded = true;
  let resourceAccess = 0;
  const app = express();
  app.use(
    categoryRoutes(
      async () => {
        resourceAccess++;
        throw Error('Rate-limited request reached SDK');
      },
      {
        async identity() {
          identities++;
          return { tenantId: 'tenant', userId: 'actor', permissions: [] };
        },
      },
      {
        title: 'Limited category',
        fields: [],
        prepare: () => ({}),
      },
      {
        async increment(key) {
          const [, scope] = JSON.parse(key);
          return {
            count: scope === 'peer' ? (peerExceeded ? 601 : 1) : 121,
            resetAt: Date.now() + 60_000,
          };
        },
      },
    ),
  );
  app.use(serviceErrors);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/api/starter/category/schema';
  try {
    assert.equal((await fetch(url)).status, 429);
    assert.equal(identities, 0);
    peerExceeded = false;
    assert.equal((await fetch(url)).status, 429);
    assert.equal(identities, 1);
    assert.equal(resourceAccess, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
