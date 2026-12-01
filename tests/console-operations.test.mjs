import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { afterAll, beforeAll, test } from 'vitest';
import { createSapling } from '../packages/sdk/dist/index.js';
import { createLocalLogin, createServiceAuth } from '../starter/backend/src/services/auth.ts';
import { operationRoutes } from '../starter/backend/src/services/operations-routes.ts';
import { serviceErrors } from '../starter/backend/src/services/routes.ts';
import { starterScope } from '../starter/backend/src/services/runtime.ts';
import { createConsoleApp } from '../console/src/server/app.ts';
import { ConsoleStore } from '../console/src/server/store.ts';

const sdk = createSapling({ app: { id: 'console-operations-test', environment: 'test' } });
const { login, credentials } = createLocalLogin(starterScope.tenantId);
const auth = createServiceAuth(login, 'x'.repeat(32), false);
const author = credentials.find((item) => item.label === 'author').token;
const reviewer = credentials.find((item) => item.label === 'reviewer').token;
const member = credentials.find((item) => item.label === 'member').token;
const consoleToken = 'console-operations-token-123456789';
let server, proxy, store, origin, proxyOrigin;
const prefix = '/api/services/operations/';
const proxyPath =
  '/api/projects/' +
  starterScope.projectId +
  '/tenants/' +
  starterScope.tenantId +
  '/services/operations/';

beforeAll(async () => {
  const app = express();
  app.use(
    express.json(),
    operationRoutes(async () => sdk, auth, starterScope),
    serviceErrors,
  );
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
  store = new ConsoleStore(':memory:');
  proxy = createConsoleApp({
    store,
    token: consoleToken,
    serviceTargets: [
      { origin, projectId: starterScope.projectId, tenantId: starterScope.tenantId },
      {
        origin,
        projectId: starterScope.projectId,
        tenantId: starterScope.tenantId,
        environment: 'development',
      },
      {
        origin,
        projectId: starterScope.projectId,
        tenantId: starterScope.tenantId,
        environment: 'production',
      },
    ],
  }).listen(0, '127.0.0.1');
  await once(proxy, 'listening');
  proxyOrigin = 'http://127.0.0.1:' + proxy.address().port;
});
afterAll(async () => {
  for (const listener of [proxy, server]) {
    if (listener) await new Promise((resolve) => listener.close(resolve));
  }
  store?.close();
  await sdk.lifecycle.close();
});
function direct(section, token = author, input, tenant = starterScope.tenantId) {
  return fetch(origin + prefix + section, {
    method: input === undefined ? 'GET' : 'POST',
    headers: {
      authorization: 'Bearer ' + token,
      'x-saplings-project': starterScope.projectId,
      'x-saplings-tenant': tenant,
      'content-type': 'application/json',
    },
    body: input === undefined ? undefined : JSON.stringify(input),
  });
}
function throughConsole(section, token = author, input) {
  return fetch(proxyOrigin + proxyPath + section, {
    method: input === undefined ? 'GET' : 'POST',
    headers: {
      authorization: 'Bearer ' + consoleToken,
      'x-saplings-operator': token,
      'content-type': 'application/json',
    },
    body: input === undefined ? undefined : JSON.stringify(input),
  });
}

test('operator permissions and explicit target scope are mandatory', async () => {
  assert.equal((await direct('health', member)).status, 403);
  assert.equal((await direct('health', author, undefined, 'another-tenant')).status, 403);
  assert.equal((await fetch(origin + prefix + 'health')).status, 401);
  assert.equal((await throughConsole('health', reviewer)).status, 200);
  assert.equal((await throughConsole('unknown')).status, 404);
});

test('job and receipt pages are scoped and omit payload and provider identifiers', async () => {
  await sdk.store.put(starterScope.tenantId, 'durable-jobs', {
    id: 'job-a',
    status: 'queued',
    payload: { secret: 'do-not-expose' },
  });
  await sdk.store.put('other-tenant', 'durable-jobs', { id: 'job-b', status: 'queued' });
  await sdk.store.put(starterScope.tenantId, 'delivery-receipts', {
    id: 'receipt-a',
    provider: 'resend',
    state: 'delivered',
    messageId: 'private-provider-id',
  });
  const jobs = await (await throughConsole('jobs')).json();
  assert.deepEqual(
    jobs.items.map((row) => row.id),
    ['job-a'],
  );
  assert.equal(JSON.stringify(jobs).includes('do-not-expose'), false);
  const receipts = await (await throughConsole('notifications')).json();
  assert.equal(receipts.items[0].state, 'delivered');
  assert.equal(JSON.stringify(receipts).includes('private-provider-id'), false);
});

test('billing updates actual SDK state and rejects reviewer and invalid inputs', async () => {
  assert.equal((await throughConsole('billing', reviewer, { limit: 25 })).status, 403);
  assert.equal((await throughConsole('billing', author, { limit: -1 })).status, 400);
  const response = await throughConsole('billing', author, { limit: 25 });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).limit, 25);
  assert.equal((await (await throughConsole('billing', reviewer)).json()).limit, 25);
});

test('legal hold uses SDK revision and independent release', async () => {
  const held = await throughConsole('governance', author, { action: 'hold', reason: 'regression' });
  assert.equal(held.status, 200);
  const { revision } = await held.json();
  assert.equal(
    (await throughConsole('governance', author, { action: 'release', revision })).status,
    403,
  );
  assert.equal(
    (await throughConsole('governance', reviewer, { action: 'release', revision: revision + 1 }))
      .status,
    409,
  );
  assert.equal(
    (await throughConsole('governance', reviewer, { action: 'release', revision })).status,
    200,
  );
  assert.equal((await (await throughConsole('governance', author)).json()).active, false);
});

test('explicit environment target selection is allowlisted and verified by the application', async () => {
  const headers = { authorization: 'Bearer ' + consoleToken, 'x-saplings-operator': author };
  const targets = await fetch(proxyOrigin + proxyPath.replace(/operations\/$/, 'targets'), {
    headers,
  });
  assert.deepEqual((await targets.json()).environments, ['default', 'development', 'production']);
  const get = (environment) =>
    fetch(proxyOrigin + proxyPath + 'health', {
      headers: { ...headers, 'x-saplings-environment': environment },
    });
  assert.equal((await get('development')).status, 200);
  assert.equal((await get('production')).status, 403);
  assert.equal((await get('unknown')).status, 404);
});
