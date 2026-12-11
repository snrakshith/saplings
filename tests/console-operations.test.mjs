import assert from 'node:assert/strict';
import { consoleReadOperations } from '../packages/catalog/src/console-operations.ts';
import { once } from 'node:events';
import express from 'express';
import { afterAll, beforeAll, test } from 'vitest';
import {
  createSapling,
  InMemoryStore,
  managementDomainExport,
} from '../packages/sdk/dist/index.js';
import {
  createLocalLogin,
  createServiceAuth,
} from '../platforms/podium/templates/starter/backend/src/services/auth.ts';
import { operationRoutes } from '../platforms/podium/templates/starter/backend/src/services/operations-routes.ts';
import { serviceErrors } from '../platforms/podium/templates/starter/backend/src/services/routes.ts';
import { starterScope } from '../platforms/podium/templates/starter/backend/src/services/runtime.ts';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';

const sdk = createSapling({
  app: { id: 'console-operations-test', environment: 'test' },
  services: {
    retentionPolicies: { 'starter-reports': { days: 1 } },
    operations: {
      pluginCatalog: { 'fixture-plugin': { version: '1.0.0', description: 'Test plugin' } },
    },
  },
});
sdk.automation.register('starter.report', async () => {});
const { login, credentials } = createLocalLogin(starterScope.tenantId);
const auth = createServiceAuth(login, 'x'.repeat(32), false);
const author = credentials.find((item) => item.label === 'author').token;
const reviewer = credentials.find((item) => item.label === 'reviewer').token;
const member = credentials.find((item) => item.label === 'member').token;
const consoleToken = 'console-operations-token-123456789';
let server, proxy, store, origin, proxyOrigin;
let diagnosticCalls = 0;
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
    operationRoutes(
      async () => sdk,
      auth,
      starterScope,
      {
        storage: async () => {
          diagnosticCalls++;
        },
        mail: async () => {
          throw Error('private provider error');
        },
      },
      () => ({ uptimeSeconds: 42, heapUsedMb: 10, rssMb: 30, totalRequests: 8, private: 99 }),
    ),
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

test('commerce inventory projects real tenant records and enforces billing read permissions', async () => {
  const ctx = {
    tenantId: starterScope.tenantId,
    actorId: 'author',
    permissions: ['billing:write', 'billing:meter', 'billing:read'],
  };
  await sdk.billing.setQuota(ctx, 'console-test.metric', 12);
  await sdk.billing.meter(ctx, 'console-test.metric', 3, 'monthly', 'console-test-event');
  await sdk.billing.setEntitlement(ctx, 'console-test-feature', true);
  await sdk.store.put('other-tenant', 'entitlements', { id: 'private-other', enabled: true });
  for (const [section, id, field, expected] of [
    ['usage', 'monthly:console-test.metric', 'quantity', 3],
    ['quotas', 'monthly:console-test.metric', 'limit', 12],
    ['entitlements', 'console-test-feature', 'enabled', true],
  ]) {
    const result = await throughConsole(section, reviewer);
    assert.equal(result.status, 200);
    const page = await result.json();
    assert.equal(page.items.find((row) => row.id === id)[field], expected);
    assert.ok(!page.items.some((row) => row.id === 'private-other'));
    assert.equal((await throughConsole(section, member)).status, 403);
    assert.equal((await direct(section, author, undefined, 'other-tenant')).status, 403);
    assert.equal(
      (await throughConsole(section, author, {})).status,
      ['entitlements', 'quotas'].includes(section) ? 400 : 404,
    );
  }
});

test('entitlement mutations enforce current state, billing permission and tenant scope', async () => {
  const input = { feature: 'console-cas-feature', expectedRevision: null, enabled: true };
  assert.equal((await throughConsole('entitlements', reviewer, input)).status, 403);
  assert.equal((await direct('entitlements', author, input, 'other-tenant')).status, 403);
  assert.equal((await throughConsole('entitlements', author, input)).status, 200);
  assert.equal((await throughConsole('entitlements', author, input)).status, 409);
  const updates = await Promise.all([
    throughConsole('entitlements', author, { ...input, expectedRevision: 1, enabled: false }),
    throughConsole('entitlements', author, { ...input, expectedRevision: 1, enabled: false }),
  ]);
  assert.deepEqual(updates.map((response) => response.status).sort(), [200, 409]);
  const result = await (await throughConsole('entitlements', reviewer)).json();
  assert.equal(result.items.find((row) => row.id === input.feature).enabled, false);
  assert.equal(result.items.find((row) => row.id === input.feature).revision, 2);
  assert.equal(
    (await throughConsole('entitlements', author, { ...input, expectedRevision: 2 })).status,
    200,
  );
  assert.equal(
    (
      await throughConsole('entitlements', author, {
        ...input,
        expectedRevision: 1,
        enabled: false,
      })
    ).status,
    409,
  );
  assert.equal(
    (await throughConsole('entitlements', author, { ...input, expectedRevision: true })).status,
    400,
  );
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

test('runtime capabilities report configured availability without exposing settings', async () => {
  const response = await throughConsole('capabilities', reviewer);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.ok(result.items.length > 0);
  assert.ok(result.items.every((item) => typeof item.available === 'boolean'));
  assert.equal((await throughConsole('capabilities', member)).status, 403);
});

test('inbox test delivery is self-only and read is recipient scoped', async () => {
  const sent = await throughConsole('inbox', author, { action: 'test' });
  assert.equal(sent.status, 200);
  const { id } = await sent.json();
  assert.ok(id);
  const inbox = await (await throughConsole('inbox', author)).json();
  assert.ok(inbox.items.some((item) => item.id === id && item.read === false));
  const other = await (await throughConsole('inbox', reviewer)).json();
  assert.ok(!other.items.some((item) => item.id === id));
  assert.equal((await throughConsole('inbox', reviewer, { action: 'read', id })).status, 403);
  assert.equal(
    (await throughConsole('inbox', author, { action: 'test', to: 'reviewer' })).status,
    400,
  );
  assert.equal((await throughConsole('inbox', author, { action: 'read', id })).status, 200);
});

test('retry permits only dead registered starter reports and denies replay of external work', async () => {
  for (const [id, type] of [
    ['report-retry', 'starter.report'],
    ['payment-retry', 'billing.dunning'],
  ]) {
    await sdk.store.put(starterScope.tenantId, 'durable-jobs', {
      id,
      type,
      status: 'dead',
      attempts: 3,
      maxAttempts: 3,
      payload: {},
    });
  }
  const input = { action: 'retry', id: 'report-retry' };
  assert.equal((await throughConsole('jobs', reviewer, input)).status, 403);
  assert.equal((await throughConsole('jobs', author, input)).status, 200);
  assert.equal((await throughConsole('jobs', author, input)).status, 409);
  assert.equal(
    (await throughConsole('jobs', author, { action: 'retry', id: 'payment-retry' })).status,
    403,
  );
  assert.equal(
    (await sdk.store.get(starterScope.tenantId, 'durable-jobs', 'payment-retry')).status,
    'dead',
  );
});

test('retention preview never deletes and honors hold and scope', async () => {
  const tenant = starterScope.tenantId;
  await sdk.store.put(tenant, 'starter-reports', {
    id: 'old-report',
    createdAt: '2000-01-01T00:00:00.000Z',
  });
  const input = { collection: 'starter-reports' };
  assert.equal((await throughConsole('retention', reviewer, input)).status, 403);
  const response = await throughConsole('retention', author, input);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).eligible, 1);
  assert.ok(await sdk.store.get(tenant, 'starter-reports', 'old-report'));
  assert.equal(
    (await throughConsole('retention', author, { ...input, confirm: true })).status,
    400,
  );
  assert.equal((await throughConsole('retention', author, { collection: 'audit' })).status, 403);
  const held = await throughConsole('governance', author, { action: 'hold', reason: 'preview' });
  const { revision } = await held.json();
  assert.equal((await throughConsole('retention', author, input)).status, 409);
  await throughConsole('governance', reviewer, { action: 'release', revision });
});

test('outbox reconciliation repairs metadata without dispatch and denies reviewers', async () => {
  const tenant = starterScope.tenantId;
  await sdk.store.put(tenant, 'outbox', { id: 'repair-event', status: 'pending' });
  await sdk.store.put(tenant, 'durable-jobs', {
    id: 'outbox:repair-event',
    type: 'event.dispatch',
    outboxId: 'repair-event',
    status: 'completed',
  });
  const input = { action: 'reconcile' };
  assert.equal((await throughConsole('outbox', reviewer, input)).status, 403);
  const result = await throughConsole('outbox', author, input);
  assert.equal(result.status, 200);
  assert.equal((await result.json()).repaired, 1);
  assert.equal((await sdk.store.get(tenant, 'outbox', 'repair-event')).status, 'delivered');
});

test('report submission is fixed, idempotent, permission checked, and tenant fenced', async () => {
  const input = { action: 'enqueue-report', key: 'report-request-unique' };
  assert.equal((await throughConsole('jobs', reviewer, input)).status, 403);
  assert.equal((await throughConsole('jobs', author, { ...input, type: 'payment' })).status, 400);
  const first = await throughConsole('jobs', author, input);
  assert.equal(first.status, 202);
  const { id } = await first.json();
  const second = await throughConsole('jobs', author, input);
  assert.equal(second.status, 202);
  assert.equal((await second.json()).id, id);
  const row = await sdk.store.get(starterScope.tenantId, 'durable-jobs', id);
  assert.equal(row.type, 'starter.report');
  assert.equal(row.actorId, 'author');
  assert.equal(await sdk.store.get('other-tenant', 'durable-jobs', id), undefined);
  assert.equal((await direct('jobs', author, input, 'other-tenant')).status, 403);
});

test('approval decisions require a distinct assigned reviewer and produce history', async () => {
  const tenantId = starterScope.tenantId;
  const ctx = { tenantId, actorId: 'author' };
  const approval = await sdk.automation.approval(ctx, {
    resourceId: 'test-resource',
    approvers: ['reviewer'],
  });
  const input = { id: approval.id, decision: 'approved' };
  const page = async (token) => (await throughConsole('approvals', token)).json();
  assert.equal((await page(author)).items.find((row) => row.id === approval.id).canDecide, false);
  const visible = (await page(reviewer)).items.find((row) => row.id === approval.id);
  assert.equal(visible.canDecide, true);
  assert.equal(visible.resourceId, 'test-resource');
  assert.equal(Object.hasOwn(visible, 'approvers'), false);
  assert.equal((await throughConsole('approvals', author, input)).status, 403);
  assert.equal((await throughConsole('approvals', member, input)).status, 403);
  assert.equal((await throughConsole('approvals', reviewer, input)).status, 200);
  assert.equal((await throughConsole('approvals', reviewer, input)).status, 403);
  const history = await (await throughConsole('approval-history', reviewer)).json();
  assert.ok(history.items.some((row) => row.approvalId === approval.id));
  const unrelated = await sdk.automation.approval(ctx, {
    resourceId: 'another-resource',
    approvers: ['unrelated-actor'],
  });
  assert.equal(
    (await throughConsole('approvals', reviewer, { id: unrelated.id, decision: 'rejected' }))
      .status,
    403,
  );
});

test('report and retention evidence pages expose only fixed tenant projections', async () => {
  const tenantId = starterScope.tenantId;
  await sdk.store.put(tenantId, 'starter-reports', {
    id: 'console-report',
    visits: 4,
    completedAt: '2026-01-01T00:00:00.000Z',
    secret: 'private-payload',
  });
  await sdk.store.put('other-tenant', 'starter-reports', { id: 'other-report', visits: 100 });
  await sdk.store.put(tenantId, 'retention-evidence', {
    id: 'console-evidence',
    collection: 'starter-reports',
    recordHash: 'record-hash',
    deletedAt: '2026-01-02T00:00:00.000Z',
    actorId: 'private-actor',
  });
  for (const section of ['reports', 'retention-evidence']) {
    assert.equal((await throughConsole(section, member)).status, 403);
    const response = await throughConsole(section, reviewer);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.ok(result.items.some((row) => row.id.startsWith('console-')));
    const serialized = JSON.stringify(result);
    assert.equal(serialized.includes('private-'), false);
    assert.equal(serialized.includes('other-report'), false);
  }
});

test('provider diagnostics are authorized, coalesced, cached and redact provider errors', async () => {
  assert.equal((await throughConsole('providers', member)).status, 403);
  assert.equal(diagnosticCalls, 0);
  const responses = await Promise.all([
    throughConsole('providers', reviewer),
    throughConsole('providers', author),
  ]);
  for (const response of responses) {
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(result.items, [
      { name: 'storage', status: 'ok' },
      { name: 'mail', status: 'degraded' },
      ...['ses', 'sns', 'valkey', 'database'].map((name) => ({ name, status: 'not-configured' })),
    ]);
    assert.equal(JSON.stringify(result).includes('private provider error'), false);
  }
  assert.equal(diagnosticCalls, 1);
  assert.equal((await throughConsole('providers', author)).status, 200);
  assert.equal(diagnosticCalls, 1);
});

test('operations advertise only actor-authorized mutation controls', async () => {
  const read = async (section, token) => (await throughConsole(section, token)).json();
  assert.equal((await read('inbox', author)).canWrite, true);
  assert.equal((await read('inbox', reviewer)).canWrite, false);
  assert.equal((await read('jobs', author)).canRetry, true);
  assert.equal((await read('jobs', reviewer)).canRetry, false);
  assert.equal((await read('outbox', reviewer)).canReconcile, false);
  assert.equal((await read('billing', reviewer)).canWrite, false);
  const a = await read('governance', author);
  const b = await read('governance', reviewer);
  assert.equal(a.canHold, true);
  assert.equal(a.canRelease, false);
  assert.equal(b.canHold, false);
  assert.equal(b.canPreviewRetention, false);
});

test('process metrics are authorized and strictly projected', async () => {
  assert.equal((await throughConsole('metrics', member)).status, 403);
  assert.equal((await direct('metrics', author, undefined, 'another-tenant')).status, 403);
  const result = await (await throughConsole('metrics', reviewer)).json();
  assert.equal(result.scope, 'application-process');
  assert.ok(result.items.some((item) => item.name === 'totalRequests' && item.value === 8));
  assert.ok(!result.items.some((item) => item.name === 'private'));
});

test('billing quote uses tenant-owned prices and never changes subscriptions', async () => {
  const tenant = starterScope.tenantId;
  await sdk.store.put(tenant, 'plans', { id: 'quote-old', priceMinor: 1000, currency: 'INR' });
  await sdk.store.put(tenant, 'plans', { id: 'quote-new', priceMinor: 2000, currency: 'INR' });
  await sdk.store.put('other-tenant', 'plans', {
    id: 'quote-foreign',
    priceMinor: 5,
    currency: 'INR',
  });
  const before = await sdk.store.list(tenant, 'subscriptions');
  const input = {
    oldPlan: 'quote-old',
    newPlan: 'quote-new',
    periodDays: 30,
    elapsedDays: 15,
    taxBps: 1000,
  };
  assert.equal((await throughConsole('billing-quote', member, input)).status, 403);
  assert.equal(
    (await throughConsole('billing-quote', reviewer, { ...input, elapsedDays: 31 })).status,
    400,
  );
  assert.equal(
    (await throughConsole('billing-quote', reviewer, { ...input, newPlan: 'quote-foreign' }))
      .status,
    404,
  );
  const response = await throughConsole('billing-quote', reviewer, input);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.applied, false);
  assert.equal(result.quote.chargeMinor, 500);
  assert.equal(result.quote.totalMinor, 550);
  assert.deepEqual(await sdk.store.list(tenant, 'subscriptions'), before);
  await sdk.store.put(tenant, 'invoices', {
    id: 'quote-invoice',
    totalMinor: 550,
    customerId: 'private-customer',
  });
  const invoices = await (await throughConsole('invoices', reviewer)).json();
  assert.ok(invoices.items.some((row) => row.id === 'quote-invoice'));
  assert.equal(JSON.stringify(invoices).includes('private-customer'), false);
});

test('retention requests require independent approval and delete only unchanged eligible records', async () => {
  const tenant = starterScope.tenantId;
  const createdAt = new Date(Date.now() - 3 * 86400000).toISOString();
  await sdk.store.put(tenant, 'starter-reports', { id: 'retention-approval-test', createdAt });
  const request = await throughConsole('retention-requests', author, {
    action: 'request',
    collection: 'starter-reports',
  });
  assert.equal(request.status, 201);
  const { id } = await request.json();
  assert.equal(
    (await throughConsole('retention-requests', author, { id, decision: 'approved' })).status,
    403,
  );
  await sdk.store.put(tenant, 'starter-reports', { id: 'retention-late-record', createdAt });
  const review = await throughConsole('retention-requests', reviewer, { id, decision: 'approved' });
  assert.equal(review.status, 200);
  assert.equal(
    await sdk.store.get(tenant, 'starter-reports', 'retention-approval-test'),
    undefined,
  );
  assert.ok(await sdk.store.get(tenant, 'starter-reports', 'retention-late-record'));
  const replay = await throughConsole('retention-requests', reviewer, { id, decision: 'approved' });
  assert.deepEqual(await replay.json(), await review.json());
});

test('renewal pause is revision-fenced, tenant scoped, and never changes existing invoices', async () => {
  const tenant = starterScope.tenantId;
  const id = 'console-pause-schedule';
  const due = Date.now() - 1000;
  await sdk.store.put(tenant, 'subscriptions', { id, status: 'active' });
  await sdk.store.put(tenant, 'billing-schedules', {
    id,
    subscriptionId: id,
    nextDueAt: due,
    status: 'active',
  });
  const input = { action: 'pause', id, expectedDueAt: due };
  assert.equal((await throughConsole('billing-schedules', reviewer, input)).status, 403);
  assert.equal(
    (await throughConsole('billing-schedules', author, { ...input, expectedDueAt: due + 1 }))
      .status,
    409,
  );
  assert.equal((await throughConsole('billing-schedules', author, input)).status, 200);
  assert.equal((await throughConsole('billing-schedules', author, input)).status, 200);
  assert.equal((await sdk.store.get(tenant, 'billing-schedules', id)).status, 'paused');
  assert.deepEqual(await sdk.recurring.issueDue({ tenantId: tenant, actorId: 'worker' }, id), {
    status: 'not_due',
  });
  assert.equal(
    (await sdk.store.list(tenant, 'billing-schedule-history')).filter(
      (row) => row.scheduleId === id,
    ).length,
    1,
  );
});

test('retention approval fails closed on changed snapshots and intervening legal holds', async () => {
  const tenant = starterScope.tenantId;
  const createdAt = new Date(Date.now() - 3 * 86400000).toISOString();
  const id = 'retention-snapshot-changed';
  await sdk.store.put(tenant, 'starter-reports', { id, createdAt, visits: 1 });
  const pending = await (
    await throughConsole('retention-requests', author, {
      action: 'request',
      collection: 'starter-reports',
    })
  ).json();
  await sdk.store.put(tenant, 'starter-reports', { id, createdAt, visits: 2 });
  assert.equal(
    (await throughConsole('retention-requests', reviewer, { id: pending.id, decision: 'approved' }))
      .status,
    409,
  );
  assert.ok(await sdk.store.get(tenant, 'starter-reports', id));
  const current = await (
    await throughConsole('retention-requests', author, {
      action: 'request',
      collection: 'starter-reports',
    })
  ).json();
  const hold = await (
    await throughConsole('governance', author, { action: 'hold', reason: 'fixture' })
  ).json();
  assert.equal(
    (await throughConsole('retention-requests', reviewer, { id: current.id, decision: 'approved' }))
      .status,
    409,
  );
  assert.ok(await sdk.store.get(tenant, 'starter-reports', id));
  assert.equal(
    (await throughConsole('governance', reviewer, { action: 'release', revision: hold.revision }))
      .status,
    200,
  );
  assert.equal(
    (await throughConsole('retention-requests', reviewer, { id: current.id, decision: 'rejected' }))
      .status,
    200,
  );
  assert.ok(await sdk.store.get(tenant, 'starter-reports', id));
});
test('live AI is disabled by default and realtime status does not expose channels', async () => {
  assert.equal((await throughConsole('ai', member)).status, 403);
  const status = await (await throughConsole('ai', reviewer)).json();
  assert.equal(status.configured, false);
  assert.equal(status.canGenerate, false);
  assert.equal((await throughConsole('ai', author, {})).status, 503);
  assert.equal((await throughConsole('realtime', member)).status, 403);
  const realtime = await (await throughConsole('realtime', reviewer)).json();
  assert.equal(realtime.configured, false);
  assert.equal(realtime.diagnostics, null);
});

test('trusted plugin activation is durable, revision-fenced and tenant scoped', async () => {
  const tenant = starterScope.tenantId;
  const input = { id: 'fixture-plugin', revision: 0, enabled: true };
  assert.equal((await throughConsole('plugins', member)).status, 403);
  assert.equal((await throughConsole('plugins', reviewer, input)).status, 403);
  assert.equal(
    (await throughConsole('plugins', author, { ...input, id: 'untrusted' })).status,
    403,
  );
  assert.equal((await throughConsole('plugins', author, input)).status, 200);
  assert.equal(
    await sdk.operations.pluginEnabled({ tenantId: tenant, actorId: 'author' }, input.id),
    true,
  );
  assert.equal(
    await sdk.operations.pluginEnabled({ tenantId: 'other', actorId: 'author' }, input.id),
    false,
  );
  assert.equal((await throughConsole('plugins', author, input)).status, 409);
  const view = await (await throughConsole('plugins', reviewer)).json();
  assert.equal(view.items[0].revision, 1);
  assert.equal(view.canWrite, false);
  assert.equal(
    (await throughConsole('plugins', author, { ...input, revision: 1, enabled: false })).status,
    200,
  );
  assert.equal(
    await sdk.operations.pluginEnabled({ tenantId: tenant, actorId: 'author' }, input.id),
    false,
  );
});
test('store search diagnostic exposes only status and denies unauthorized members', async () => {
  assert.equal((await throughConsole('search-diagnostics', member)).status, 403);
  const result = await (await throughConsole('search-diagnostics', reviewer)).json();
  assert.ok(['not-configured', 'ok', 'degraded'].includes(result.status));
  assert.equal(result.items, undefined);
});

test('report snapshot is authorized, complete within bounds and omits unapproved fields', async () => {
  const tenant = starterScope.tenantId;
  await sdk.store.put(tenant, 'starter-reports', {
    id: 'export-report',
    visits: 4,
    private: 'private-report-field',
  });
  await sdk.store.put('other-tenant', 'starter-reports', { id: 'foreign-export-report' });
  assert.equal((await throughConsole('reports-export', member, {})).status, 403);
  assert.equal(
    (await throughConsole('reports-export', reviewer, { collection: 'users' })).status,
    400,
  );
  const response = await throughConsole('reports-export', reviewer, {});
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.ok(data.items.some((row) => row.id === 'export-report'));
  assert.equal(data.count, data.items.length);
  assert.match(data.sha256, /^[a-f0-9]{64}$/);
  assert.equal(JSON.stringify(data).includes('private-report-field'), false);
  assert.equal(JSON.stringify(data).includes('foreign-export-report'), false);
});

test('management inventory uses tenant-scoped storage and fixed metadata projections', async () => {
  const ctx = {
    tenantId: starterScope.tenantId,
    actorId: 'author',
    permissions: ['storage:write'],
  };
  await sdk.storage.upload(ctx, {
    key: 'fixture-report.txt',
    data: new Uint8Array([1, 2, 3]),
    metadata: { secret: 'hidden' },
  });
  await sdk.storage.upload(
    { ...ctx, tenantId: 'other-tenant' },
    { key: 'private-object', data: new Uint8Array([4]) },
  );
  const storage = await throughConsole('storage-inventory', reviewer);
  assert.equal(storage.status, 200);
  const objects = await storage.json();
  assert.ok(objects.items.some((row) => row.key === 'fixture-report.txt' && row.size === 3));
  assert.ok(!JSON.stringify(objects).includes('private-object'));
  assert.ok(!JSON.stringify(objects).includes('hidden'));
  await sdk.store.put(starterScope.tenantId, 'webhook-inbox', {
    id: 'receipt-management-test',
    source: 'fixture',
    payload: 'hidden',
  });
  await sdk.store.put('other-tenant', 'webhook-inbox', {
    id: 'foreign-receipt',
    source: 'fixture',
  });
  const receipts = await (await throughConsole('webhook-receipts', reviewer)).json();
  assert.ok(receipts.items.some((row) => row.id === 'receipt-management-test'));
  assert.ok(!JSON.stringify(receipts).includes('foreign-receipt'));
  assert.ok(!JSON.stringify(receipts).includes('hidden'));
  assert.equal((await throughConsole('storage-inventory', member)).status, 403);
  assert.equal((await direct('webhook-receipts', author, undefined, 'other-tenant')).status, 403);
});

test('quota compare-and-set and usage summary use canonical billing state', async () => {
  const ctx = {
    tenantId: starterScope.tenantId,
    actorId: 'author',
    permissions: ['billing:meter'],
  };
  const input = {
    metric: 'management-quota',
    period: 'monthly',
    expected: null,
    expectedRevision: null,
    limit: 10,
  };
  assert.equal((await throughConsole('quotas', reviewer, input)).status, 403);
  const created = await throughConsole('quotas', author, input);
  assert.equal(created.status, 200);
  assert.equal((await created.json()).revision, 1);
  await sdk.billing.meter(ctx, input.metric, 8, 'monthly', 'management-quota-event');
  assert.equal(
    (
      await throughConsole('quotas', author, {
        ...input,
        expected: 10,
        expectedRevision: 1,
        limit: 5,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await throughConsole('quotas', author, {
        ...input,
        expected: 10,
        expectedRevision: 1,
        limit: 9,
      })
    ).status,
    409,
  );
  const summary = await (await throughConsole('usage-summary', reviewer)).json();
  const row = summary.items.find((item) => item.id === 'monthly:management-quota');
  assert.equal(row.overage, 3);
  assert.equal(row.remaining, 0);
  // ABA: the limit returns to 10, but the original revision must still be stale.
  assert.equal(
    (await throughConsole('quotas', author, { ...input, expected: 5, expectedRevision: 2 })).status,
    200,
  );
  assert.equal(
    (
      await throughConsole('quotas', author, {
        ...input,
        expected: 10,
        expectedRevision: 1,
        limit: 9,
      })
    ).status,
    409,
  );
  const inventory = await (await throughConsole('quotas', author)).json();
  const latest = inventory.items.find((item) => item.id === 'monthly:management-quota');
  assert.equal(latest.limit, 10);
  assert.equal(latest.revision, 3);
  const { expectedRevision: omitted, ...legacy } = input;
  assert.equal((await throughConsole('quotas', author, legacy)).status, 400);
});

test('ticket management follows canonical transition and rejects stale state', async () => {
  await sdk.store.put(starterScope.tenantId, 'tickets', {
    id: 'management-ticket',
    subject: 'Fixture',
    requester: 'author',
    status: 'open',
    body: 'private-body',
  });
  await sdk.store.put('other-tenant', 'tickets', {
    id: 'foreign-ticket',
    requester: 'author',
    status: 'open',
  });
  const view = await throughConsole('support-tickets', author);
  assert.equal(view.status, 200);
  const page = await view.json();
  assert.ok(page.items.some((row) => row.id === 'management-ticket'));
  assert.ok(!JSON.stringify(page).includes('foreign-ticket'));
  assert.ok(!JSON.stringify(page).includes('private-body'));
  const input = { id: 'management-ticket', expectedStatus: 'open', status: 'resolved' };
  assert.equal((await throughConsole('support-tickets', reviewer, input)).status, 403);
  assert.equal((await throughConsole('support-tickets', author, input)).status, 200);
  assert.equal(
    (await throughConsole('support-tickets', author, { ...input, status: 'closed' })).status,
    409,
  );
});

test('report schedule lifecycle is scoped, idempotent and fenced before worker claim', async () => {
  const dueAt = new Date(Date.now() + 3600000).toISOString();
  const nextDueAt = new Date(Date.now() + 7200000).toISOString();
  const input = { action: 'schedule-report', key: 'schedule-report-fixture-01', dueAt };
  assert.equal((await throughConsole('jobs', reviewer, input)).status, 403);
  const response = await throughConsole('jobs', author, input);
  assert.equal(response.status, 202);
  const job = await response.json();
  assert.equal((await (await throughConsole('jobs', author, input)).json()).id, job.id);
  assert.equal((await throughConsole('jobs', author, { ...input, dueAt: nextDueAt })).status, 409);
  const change = { action: 'reschedule', id: job.id, expectedDueAt: dueAt, dueAt: nextDueAt };
  assert.equal((await throughConsole('jobs', reviewer, change)).status, 403);
  assert.equal((await throughConsole('jobs', author, change)).status, 200);
  assert.equal((await throughConsole('jobs', author, change)).status, 409);
  assert.equal((await direct('jobs', author, change, 'other-tenant')).status, 403);
  const cancel = { action: 'cancel', id: job.id, expectedDueAt: nextDueAt };
  assert.equal((await throughConsole('jobs', author, cancel)).status, 200);
  assert.equal(
    (await sdk.store.get(starterScope.tenantId, 'durable-jobs', job.id)).status,
    'cancelled',
  );
  assert.equal((await throughConsole('jobs', author, cancel)).status, 409);
});

test('every registered runtime read rejects mismatched tenant and missing operator credentials', async () => {
  for (const [operation] of consoleReadOperations) {
    assert.equal(
      (await direct(operation, author, undefined, 'foreign-tenant')).status,
      403,
      operation,
    );
    assert.equal((await fetch(origin + prefix + operation)).status, 401, operation);
  }
});

test('notification template and integration metadata use canonical capability authorization', async () => {
  for (const [section, collection, values] of [
    ['notification-templates', 'notification-templates', { name: 'Welcome', body: 'Hello' }],
    ['integration-inventory', 'integration-settings', { name: 'Example integration' }],
  ]) {
    const input = { action: 'create', ...values };
    assert.equal((await throughConsole(section, reviewer, input)).status, 403);
    assert.equal((await direct(section, author, input, 'another-tenant')).status, 403);
    assert.equal((await throughConsole(section, author, { ...input, secret: 'no' })).status, 400);
    const created = await throughConsole(section, author, input);
    assert.equal(created.status, 200);
    const { id } = await created.json();
    assert.ok(id);
    assert.equal((await sdk.store.get(starterScope.tenantId, collection, id)).name, values.name);
    const update = await throughConsole(section, author, {
      action: 'update',
      id,
      expectedRevision: 1,
      ...values,
      name: 'Updated',
    });
    assert.equal(update.status, 200);
    assert.equal(
      (
        await throughConsole(section, author, {
          action: 'update',
          id,
          expectedRevision: 1,
          ...values,
        })
      ).status,
      409,
    );
    const inventory = await (await throughConsole(section)).json();
    assert.equal(inventory.items.find((row) => row.id === id).name, 'Updated');
    assert.equal(JSON.stringify(inventory).includes('"body"'), false);
    assert.equal(
      (await throughConsole(section, reviewer, { action: 'delete', id, expectedRevision: 2 }))
        .status,
      403,
    );
    assert.equal(
      (await throughConsole(section, author, { action: 'delete', id, expectedRevision: 2 })).status,
      200,
    );
    assert.equal(await sdk.store.get(starterScope.tenantId, collection, id), undefined);
  }
});

test('commerce creation is scoped, validated and uses the canonical SDK', async () => {
  const coupon = { code: 'CLOSURE10', discountBps: 1000, maxUses: 10, perCustomerLimit: 1 };
  const plan = {
    name: 'Closure test plan',
    priceMinor: 1000,
    currency: 'USD',
    features: ['reports'],
  };
  for (const [section, input] of [
    ['coupons', coupon],
    ['plans', plan],
  ]) {
    assert.equal((await throughConsole(section, reviewer, input)).status, 403);
    assert.equal((await direct(section, author, input, 'foreign-tenant')).status, 403);
    assert.equal((await throughConsole(section, author, { ...input, secret: 'no' })).status, 400);
    const result = await throughConsole(section, author, input);
    assert.equal(result.status, 201);
    const { id } = await result.json();
    assert.ok(await sdk.store.get(starterScope.tenantId, section, id));
    assert.equal(await sdk.store.get('foreign-tenant', section, id), undefined);
  }
  assert.equal((await throughConsole('coupons', author, coupon)).status, 409);
  assert.equal(
    (await throughConsole('coupons', author, { ...coupon, code: 'INVALID', discountBps: 10001 }))
      .status,
    400,
  );
});

test('security remediation state is tenant scoped, authorized and conflict fenced', async () => {
  const id = 'finding-closure-fixture';
  await sdk.store.put(starterScope.tenantId, 'vulnerabilities', {
    id,
    title: 'Fixture finding',
    severity: 'high',
    status: 'open',
  });
  await sdk.store.put('foreign-tenant', 'vulnerabilities', { id, status: 'open' });
  const input = { id, expectedStatus: 'open', status: 'in_progress' };
  assert.equal((await throughConsole('security-findings', reviewer, input)).status, 403);
  assert.equal((await direct('security-findings', author, input, 'foreign-tenant')).status, 403);
  assert.equal((await throughConsole('security-findings', author, input)).status, 200);
  assert.equal((await throughConsole('security-findings', author, input)).status, 409);
  const record = await sdk.store.get(starterScope.tenantId, 'vulnerabilities', id);
  assert.equal(record.status, 'in_progress');
  assert.equal(record.severity, 'high');
  const history = await throughConsole('security-finding-history', author, { id });
  assert.equal(history.status, 200);
  assert.deepEqual(
    (await history.json()).events.map((e) => [e.from, e.to]),
    [['open', 'in_progress']],
  );
  assert.equal(
    (await direct('security-finding-history', author, { id }, 'foreign-tenant')).status,
    403,
  );
  assert.equal((await sdk.store.get('foreign-tenant', 'vulnerabilities', id)).status, 'open');
});

test('storage pages use opaque actor-bound cursors and never expose foreign tenant objects', async () => {
  const ctx = {
    tenantId: 'paged-storage-fixture',
    actorId: 'reader',
    permissions: ['storage:write', 'storage:read'],
  };
  for (let i = 0; i < 7; i++)
    await sdk.storage.upload(ctx, { key: 'page-' + i, data: new Uint8Array([i]) });
  const first = await sdk.storage.page(ctx, 'page-', 3);
  assert.deepEqual(
    first.items.map((item) => item.key),
    ['page-0', 'page-1', 'page-2'],
  );
  assert.ok(first.next);
  const second = await sdk.storage.page(ctx, 'page-', 3, first.next);
  assert.deepEqual(
    second.items.map((item) => item.key),
    ['page-3', 'page-4', 'page-5'],
  );
  const last = await sdk.storage.page(ctx, 'page-', 3, second.next);
  assert.deepEqual(
    last.items.map((item) => item.key),
    ['page-6'],
  );
  assert.equal(last.next, undefined);
  await assert.rejects(sdk.storage.page({ ...ctx, actorId: 'other' }, 'page-', 3, first.next));
  await assert.rejects(sdk.storage.page({ ...ctx, tenantId: 'foreign' }, 'page-', 3, first.next));
  await assert.rejects(sdk.storage.page(ctx, 'other-', 3, first.next));
});

test('domain exports are fixed, authorized, tenant scoped and metadata only', async () => {
  await sdk.store.put(starterScope.tenantId, 'projects', {
    id: 'export-fixture-project',
    name: 'Visible project',
    secret: 'private-export-field',
  });
  await sdk.store.put('foreign-tenant', 'projects', {
    id: 'foreign-export-fixture',
    name: 'Foreign',
  });
  const input = { collection: 'projects' };
  assert.equal((await throughConsole('domain-export', reviewer, input)).status, 403);
  assert.equal((await direct('domain-export', author, input, 'foreign-tenant')).status, 403);
  assert.equal(
    (await throughConsole('domain-export', author, { collection: 'users' })).status,
    400,
  );
  const response = await throughConsole('domain-export', author, input);
  assert.equal(response.status, 200);
  const snapshot = await response.json();
  assert.ok(snapshot.items.some((item) => item.id === 'export-fixture-project'));
  assert.equal(JSON.stringify(snapshot).includes('foreign-export-fixture'), false);
  assert.equal(JSON.stringify(snapshot).includes('private-export-field'), false);
  assert.match(snapshot.sha256, /^[a-f0-9]{64}$/);
});

test('storage domain filtering is enforced by the service and cursor scope', async () => {
  const ctx = {
    tenantId: starterScope.tenantId,
    actorId: 'author',
    permissions: ['storage:write'],
  };
  for (const domain of ['documents', 'reports'])
    await sdk.storage.upload(ctx, { key: domain + '/domain-fixture', data: new Uint8Array([1]) });
  const response = await throughConsole('storage-inventory?domain=documents', author);
  assert.equal(response.status, 200);
  const page = await response.json();
  assert.ok(page.items.some((row) => row.key === 'documents/domain-fixture'));
  assert.ok(page.items.every((row) => row.key.startsWith('documents/')));
  assert.equal((await throughConsole('storage-inventory?domain=invalid', author)).status, 400);
});

test('domain exports traverse 10050 records per domain without exposing private fields', async () => {
  const ctx = { tenantId: 'large-tenant', actorId: 'operator' };
  let calls = 0;
  const exportStore = new InMemoryStore();
  const service = {
    config: { app: { environment: 'test' } },
    access: { require: async () => {}, has: async () => true },
    domains: { hasPolicy: () => false },
    audit: { record: async () => {} },
    store: {
      get: exportStore.get.bind(exportStore),
      transaction: exportStore.transaction.bind(exportStore),
      async page(tenant, collection, limit, after) {
        assert.equal(tenant, ctx.tenantId);
        assert.equal(limit, 100);
        calls++;
        const start = after ? Number(after) + 1 : 0;
        const count = Math.min(limit, 10050 - start);
        const items = Array.from({ length: count }, (_, i) => ({
          id: String(start + i).padStart(5, '0'),
          name: collection,
          secret: 'not exported',
        }));
        return {
          items,
          next: start + count < 10050 ? items.at(-1).id : undefined,
        };
      },
    },
  };
  for (const collection of ['projects', 'teams']) {
    let cursor;
    let count = 0;
    do {
      const page = await managementDomainExport(service, ctx, collection, cursor);
      assert.ok(page.items.every((row) => row.name === collection && !('secret' in row)));
      count += page.items.length;
      cursor = page.next;
    } while (cursor);
    assert.equal(count, 10050);
  }
  assert.equal(calls, 202);
  const first = await managementDomainExport(service, ctx, 'projects');
  await assert.rejects(managementDomainExport(service, ctx, 'teams', first.next));
  await assert.rejects(
    managementDomainExport(service, { ...ctx, actorId: 'other' }, 'projects', first.next),
  );
});

test('notification preview uses canonical rendering without delivery or foreign access', async () => {
  const created = await throughConsole('notification-templates', author, {
    action: 'create',
    name: 'Preview fixture',
    body: 'Hello {{name}} at {{company}}',
  });
  assert.equal(created.status, 200);
  const { id } = await created.json();
  const before = await sdk.store.get(starterScope.tenantId, 'notification-templates', id);
  const result = await throughConsole('notification-preview', author, { id, locale: 'en' });
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), {
    body: 'Hello Demo user at Example company',
    fixture: true,
  });
  assert.equal(
    (await direct('notification-preview', author, { id, locale: 'en' }, 'foreign-tenant')).status,
    403,
  );
  assert.equal(
    (
      await throughConsole('notification-preview', author, {
        id,
        locale: 'en',
        variables: { name: 'custom' },
      })
    ).status,
    400,
  );
  assert.deepEqual(
    await sdk.store.get(starterScope.tenantId, 'notification-templates', id),
    before,
  );
});
test('commerce availability is tenant scoped, audited and compare-and-set', async () => {
  const tenant = starterScope.tenantId;
  for (const [section, id] of [
    ['plans', 'availability-plan'],
    ['coupons', 'AVAILABILITY'],
  ]) {
    await sdk.store.put(tenant, section, { id, availability: 'active' });
    const input = { action: 'availability', id, expected: 'active', availability: 'inactive' };
    assert.equal((await throughConsole(section, reviewer, input)).status, 403);
    assert.equal((await direct(section, author, input, 'foreign-tenant')).status, 403);
    assert.equal((await throughConsole(section, author, input)).status, 200);
    assert.equal((await throughConsole(section, author, input)).status, 409);
    assert.equal((await sdk.store.get(tenant, section, id)).availability, 'inactive');
    assert.equal(
      (
        await throughConsole(section, author, {
          ...input,
          expected: 'inactive',
          availability: 'active',
        })
      ).status,
      200,
    );
  }
});
test('unregistered workflow worker fails closed and registered workflow queues canonical job', async () => {
  const input = {
    action: 'execute-workflow',
    workflow: 'starter.report',
    key: 'workflow-fixture-1234',
  };
  assert.equal((await throughConsole('jobs', author, input)).status, 503);
  assert.equal((await throughConsole('jobs', reviewer, input)).status, 403);
  sdk.automation.register('workflow.execute', async () => {});
  const result = await throughConsole('jobs', author, input);
  assert.equal(result.status, 202);
  const { id } = await result.json();
  assert.equal(
    (await sdk.store.get(starterScope.tenantId, 'durable-jobs', id)).type,
    'workflow.execute',
  );
  assert.equal((await (await throughConsole('jobs', author, input)).json()).id, id);
  assert.equal(
    (await throughConsole('jobs', author, { ...input, workflow: 'unregistered' })).status,
    400,
  );
});

test('batch 32 operator quote review is independent, digest-bound and scope checked', async () => {
  const tenant = starterScope.tenantId,
    now = Date.now();
  await sdk.store.put(tenant, 'plans', {
    id: 'batch32-current',
    priceMinor: 1000,
    currency: 'USD',
    features: [],
  });
  await sdk.store.put(tenant, 'plans', {
    id: 'batch32-target',
    priceMinor: 2000,
    currency: 'USD',
    features: [],
  });
  await sdk.store.put(tenant, 'subscriptions', {
    id: 'batch32-sub',
    planId: 'batch32-current',
    status: 'active',
    updatedAt: 'v1',
  });
  await sdk.store.put(tenant, 'billing-schedules', {
    id: 'batch32-sub',
    subscriptionId: 'batch32-sub',
    status: 'active',
    intervalDays: 30,
    nextDueAt: now + 10 * 86400000,
    amountMinor: 1000,
    currency: 'USD',
  });
  const input = { id: 'batch32-sub', planId: 'batch32-target' };
  assert.equal((await throughConsole('subscription-quote', reviewer, input)).status, 403);
  const response = await throughConsole('subscription-quote', author, input);
  assert.equal(response.status, 200);
  const quote = await response.json();
  assert.ok(quote.quote.totalMinor > 0);
  const inspect = await throughConsole('subscription-quote-inspect', reviewer, { id: quote.id });
  assert.equal(inspect.status, 200);
  assert.equal((await inspect.json()).canApprove, true);
  assert.equal(
    (
      await throughConsole('subscription-quote-approval', author, {
        id: quote.id,
        digest: quote.digest,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await throughConsole('subscription-quote-approval', reviewer, {
        id: quote.id,
        digest: '0'.repeat(64),
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await throughConsole('subscription-quote-approval', reviewer, {
        id: quote.id,
        digest: quote.digest,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await throughConsole('subscription-quote-approval', reviewer, {
        id: quote.id,
        digest: quote.digest,
      })
    ).status,
    409,
  );
  assert.equal(
    (await sdk.store.get(tenant, 'subscriptions', 'batch32-sub')).planId,
    'batch32-current',
  );
});
test('batch 32 invoice provider check rejects unrelated order and invoice export excludes PII', async () => {
  const tenant = starterScope.tenantId,
    id = 'batch32-private-invoice';
  await sdk.store.put(tenant, 'invoices', {
    id,
    status: 'open',
    totalMinor: 100,
    currency: 'USD',
    customerId: 'private-person',
    lines: [{ description: 'private-description', quantity: 1, unitMinor: 100, totalMinor: 100 }],
  });
  await sdk.store.put(tenant, 'payment-orders', {
    id: 'batch32-wrong-order',
    invoiceId: 'different',
    amountMinor: 100,
    currency: 'USD',
  });
  assert.equal(
    (
      await throughConsole('invoice-provider-check', reviewer, {
        id,
        orderId: 'batch32-wrong-order',
        paymentId: 'pay',
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await throughConsole('invoice-provider-check', author, {
        id,
        orderId: 'batch32-wrong-order',
        paymentId: 'pay',
      })
    ).status,
    409,
  );
  const response = await throughConsole('invoice-detail', reviewer, { id });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(JSON.stringify(data).includes('private-person'), false);
  assert.equal(JSON.stringify(data).includes('private-description'), false);
  assert.deepEqual(data.lines, [{ quantity: 1, unitMinor: 100, totalMinor: 100 }]);
  assert.equal((await direct('invoice-detail', reviewer, { id }, 'another-tenant')).status, 403);
});

test('usage summary includes quota-only and usage-only rows with bounded union pagination', async () => {
  const ctx = {
    tenantId: starterScope.tenantId,
    actorId: 'author',
    permissions: ['billing:write', 'billing:meter', 'billing:read'],
  };
  await sdk.billing.setQuota(ctx, 'batch44-zero', 9);
  await sdk.billing.meter(ctx, 'batch44-unlimited', 2, 'monthly', 'batch44-event');
  for (let i = 0; i < 180; i++) {
    const metric = 'batch44-page-' + String(i).padStart(3, '0');
    if (i % 3 !== 1) await sdk.billing.setQuota(ctx, metric, 5);
    if (i % 3 !== 0) await sdk.billing.meter(ctx, metric, 1, 'monthly', metric);
  }
  const rows = [];
  let after;
  do {
    const page = await sdk.billing.usageSummary(ctx, after);
    assert.ok(page.items.length <= 50);
    rows.push(...page.items);
    if (page.next) assert.ok(!after || page.next > after);
    after = page.next;
  } while (after);
  assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
  assert.equal(rows.filter((row) => row.id.startsWith('monthly:batch44-page-')).length, 180);
  assert.deepEqual(
    rows.find((row) => row.id === 'monthly:batch44-zero'),
    {
      id: 'monthly:batch44-zero',
      period: 'monthly',
      quantity: 0,
      limit: 9,
      remaining: 9,
      overage: 0,
    },
  );
  assert.equal(rows.find((row) => row.id === 'monthly:batch44-unlimited').limit, null);
});

test('legacy entitlement revision is migrated and every billing setter invalidates stale revisions', async () => {
  const ctx = {
    tenantId: starterScope.tenantId,
    actorId: 'author',
    permissions: ['billing:write', 'billing:read'],
  };
  const feature = 'batch44-legacy-entitlement';
  await sdk.store.put(ctx.tenantId, 'entitlements', { id: feature, enabled: true });
  const first = await sdk.billing.updateEntitlement(ctx, feature, 0, false);
  assert.equal(first.revision, 1);
  await sdk.billing.setEntitlement(ctx, feature, true);
  const current = await sdk.store.get(ctx.tenantId, 'entitlements', feature);
  assert.equal(current.revision, 2);
  await assert.rejects(
    () => sdk.billing.updateEntitlement(ctx, feature, 1, true),
    (error) => error.statusCode === 409,
  );
});
