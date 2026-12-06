import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { test } from 'vitest';
import { createSapling, InMemoryStore, RazorpayWebhookAdapter } from '../packages/sdk/dist/index.js';
import { verifyReportSnapshot } from '../console/src/web/services/report-snapshot.ts';
import { registerStarterReports } from '../templates/starter/backend/src/deployment/reports.ts';
import { starterScope } from '../templates/starter/backend/src/services/runtime.ts';

test('report snapshot checks exact digest, target and fixed projection before download', async () => {
  const scope = { projectId: 'project', tenantId: 'tenant', environment: 'staging' };
  const unsigned = { schema: 'saplings-starter-report-export-v1', ...scope,
    capturedAt: '2026-12-06T00:00:00.000Z', count: 1,
    items: [{ id: 'report', createdAt: null, completedAt: null, visits: 2 }] };
  const signed = { ...unsigned, sha256: createHash('sha256').update(JSON.stringify(unsigned)).digest('hex') };
  assert.deepEqual(await verifyReportSnapshot(signed, scope), signed);
  await assert.rejects(verifyReportSnapshot({ ...signed, items: [{ ...signed.items[0], visits: 3 }] }, scope));
  await assert.rejects(verifyReportSnapshot(signed, { ...scope, tenantId: 'foreign' }));
  await assert.rejects(verifyReportSnapshot(signed, { ...scope, environment: 'production' }));
  await assert.rejects(verifyReportSnapshot({ ...signed, secret: 'hidden' }, scope));
  await assert.rejects(verifyReportSnapshot({ ...signed, count: 2 }, scope));
});

test('invalid provider signature has no side effect and a valid duplicate is processed only once', async () => {
  const store = new InMemoryStore();
  const secret = 'batch-34-test-secret-not-production';
  const adapter = new RazorpayWebhookAdapter(store, secret);
  const ctx = { tenantId: 'tenant', actorId: 'webhook-worker', permissions: ['*'] };
  await store.put(ctx.tenantId, 'payment-orders', { id: 'order_1', provider: 'razorpay', amountMinor: 1000, currency: 'INR', status: 'created' });
  const rawBody = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: {
    order_id: 'order_1', id: 'pay_1', amount: 1000, currency: 'INR', status: 'captured' } } } });
  const signature = createHmac('sha256', secret).update(rawBody).digest('hex');
  const request = { ctx, featureId: 'SAAS-050', action: 'reconcile', input: { rawBody, signature } };
  await assert.rejects(adapter.execute({ ...request, input: { rawBody, signature: '0'.repeat(64) } }), { status: 401 });
  assert.equal((await store.get(ctx.tenantId, 'payment-orders', 'order_1')).status, 'created');
  assert.equal((await store.list(ctx.tenantId, 'payment-webhook-inbox')).length, 0);
  const results = await Promise.all([adapter.execute(request), adapter.execute(request)]);
  assert.equal(results.filter(x => x.processed).length, 1);
  assert.equal(results.filter(x => x.duplicate).length, 1);
  assert.equal((await store.list(ctx.tenantId, 'verified-payments')).length, 1);
  assert.equal((await store.list(ctx.tenantId, 'payment-webhook-inbox')).length, 1);
  assert.equal(await store.get('foreign', 'verified-payments', 'pay_1'), undefined);
});

test('workflow recovery retains the completed report snapshot and rejects stale leases and foreign owners', async () => {
  const store = new InMemoryStore();
  const sdk = createSapling({ app: { id: 'batch-34', environment: 'test' }, providers: { store } });
  const ctx = { tenantId: starterScope.tenantId, actorId: 'author', permissions: ['*'] };
  try {
    registerStarterReports(sdk, store, 'staging');
    const job = await sdk.automation.enqueue(ctx, { type: 'workflow.execute', idempotencyKey: 'batch-34-retry', payload: { workflow: 'starter.report' }, maxAttempts: 1 });
    const first = await sdk.automation.claim(ctx);
    // Simulate a persisted completed report step followed by a lost worker acknowledgement.
    const completed = { id: job.id, completedAt: '2026-12-06T00:00:00.000Z', visits: 42 };
    await store.put(ctx.tenantId, 'starter-reports', completed);
    await assert.rejects(sdk.automation.requeue(ctx, job.id, ['workflow.execute'], true));
    await sdk.automation.finish(ctx, first, false);
    await assert.rejects(sdk.automation.requeue({ ...ctx, actorId: 'other' }, job.id, ['workflow.execute'], true), { status: 403 });
    await sdk.automation.requeue(ctx, job.id, ['workflow.execute'], true);
    await assert.rejects(sdk.automation.finish(ctx, first, true), { status: 409 });
    assert.equal((await sdk.automation.work(ctx)).status, 'completed');
    assert.deepEqual(await store.get(ctx.tenantId, 'starter-reports', job.id), completed);
    assert.equal((await store.list(ctx.tenantId, 'starter-reports')).length, 1);
    const timeline = (await store.get(ctx.tenantId, 'durable-jobs', job.id)).workflowAttempts;
    assert.deepEqual(timeline.map(x => [x.sequence, x.status]), [[1, 'failed'], [2, 'completed']]);
    assert.ok(timeline.every(x => Number.isFinite(x.durationMs) && x.durationMs >= 0));
    assert.equal(await sdk.automation.work(ctx), undefined);
  } finally { await sdk.lifecycle.close(); }
});

test('workflow cancellation requires the owner, exact schedule and an unclaimed job', async () => {
  const store = new InMemoryStore();
  const sdk = createSapling({ app: { id: 'batch-34-cancel', environment: 'test' }, providers: { store } });
  const ctx = { tenantId: 'tenant', actorId: 'owner', permissions: ['*'] };
  try {
    sdk.automation.register('workflow.execute', async () => { throw Error('Cancelled job must not execute'); });
    const dueAt = new Date(Date.now() + 3600000).toISOString();
    const job = await sdk.automation.enqueue(ctx, { type: 'workflow.execute', idempotencyKey: 'cancel-workflow', dueAt, payload: { workflow: 'starter.report' } });
    const input = { action: 'cancel', id: job.id, expectedDueAt: dueAt };
    await assert.rejects(sdk.automation.changeSchedule({ ...ctx, actorId: 'other' }, input, ['workflow.execute'], true), { status: 403 });
    await assert.rejects(sdk.automation.changeSchedule(ctx, { ...input, expectedDueAt: new Date().toISOString() }, ['workflow.execute'], true), { status: 409 });
    assert.equal((await sdk.automation.changeSchedule(ctx, input, ['workflow.execute'], true)).status, 'cancelled');
    assert.equal(await sdk.automation.work(ctx), undefined);
  } finally { await sdk.lifecycle.close(); }
});
