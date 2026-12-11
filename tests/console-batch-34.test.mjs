import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { test } from 'vitest';
import {
  createSapling,
  InMemoryStore,
  RazorpayWebhookAdapter,
} from '../packages/sdk/dist/index.js';
import { verifyReportSnapshot } from '../platforms/podium/src/web/services/report-snapshot.ts';
import { registerStarterReports } from '../platforms/podium/templates/starter/backend/src/deployment/reports.ts';
import { starterScope } from '../platforms/podium/templates/starter/backend/src/services/runtime.ts';
import {
  approvedWorkflow,
  changeReportDelivery,
  changeWorkflowRegistry,
  reportDeliveryState,
  workflowRegistry,
} from '../platforms/podium/templates/starter/backend/src/services/workflow-report-governance.ts';

test('report snapshot checks exact digest, target and fixed projection before download', async () => {
  const scope = { projectId: 'project', tenantId: 'tenant', environment: 'staging' };
  const unsigned = {
    schema: 'saplings-starter-report-export-v1',
    ...scope,
    capturedAt: '2026-12-06T00:00:00.000Z',
    count: 1,
    items: [{ id: 'report', createdAt: null, completedAt: null, visits: 2 }],
  };
  const signed = {
    ...unsigned,
    sha256: createHash('sha256').update(JSON.stringify(unsigned)).digest('hex'),
  };
  assert.deepEqual(await verifyReportSnapshot(signed, scope), signed);
  await assert.rejects(
    verifyReportSnapshot({ ...signed, items: [{ ...signed.items[0], visits: 3 }] }, scope),
  );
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
  await store.put(ctx.tenantId, 'payment-orders', {
    id: 'order_1',
    provider: 'razorpay',
    amountMinor: 1000,
    currency: 'INR',
    status: 'created',
  });
  const rawBody = JSON.stringify({
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          order_id: 'order_1',
          id: 'pay_1',
          amount: 1000,
          currency: 'INR',
          status: 'captured',
        },
      },
    },
  });
  const signature = createHmac('sha256', secret).update(rawBody).digest('hex');
  const request = {
    ctx,
    featureId: 'SAAS-050',
    action: 'reconcile',
    input: { rawBody, signature },
  };
  await assert.rejects(
    adapter.execute({ ...request, input: { rawBody, signature: '0'.repeat(64) } }),
    { statusCode: 401 },
  );
  assert.equal((await store.get(ctx.tenantId, 'payment-orders', 'order_1')).status, 'created');
  assert.equal((await store.list(ctx.tenantId, 'payment-webhook-inbox')).length, 0);
  const results = await Promise.all([adapter.execute(request), adapter.execute(request)]);
  assert.equal(results.filter((x) => x.processed).length, 1);
  assert.equal(results.filter((x) => x.duplicate).length, 1);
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
    const job = await sdk.automation.enqueue(ctx, {
      type: 'workflow.execute',
      idempotencyKey: 'batch-34-retry',
      payload: { workflow: 'starter.report' },
      maxAttempts: 1,
    });
    const first = await sdk.automation.claim(ctx);
    // Simulate a persisted completed report step followed by a lost worker acknowledgement.
    const completed = { id: job.id, completedAt: '2026-12-06T00:00:00.000Z', visits: 42 };
    await store.put(ctx.tenantId, 'starter-reports', completed);
    await assert.rejects(sdk.automation.requeue(ctx, job.id, ['workflow.execute'], true));
    await sdk.automation.finish(ctx, first, false);
    await assert.rejects(
      sdk.automation.requeue({ ...ctx, actorId: 'other' }, job.id, ['workflow.execute'], true),
      { statusCode: 403 },
    );
    await sdk.automation.requeue(ctx, job.id, ['workflow.execute'], true);
    await assert.rejects(sdk.automation.finish(ctx, first, true), { statusCode: 409 });
    assert.equal((await sdk.automation.work(ctx)).status, 'completed');
    assert.deepEqual(await store.get(ctx.tenantId, 'starter-reports', job.id), completed);
    assert.equal((await store.list(ctx.tenantId, 'starter-reports')).length, 1);
    const timeline = (await store.get(ctx.tenantId, 'durable-jobs', job.id)).workflowAttempts;
    assert.deepEqual(
      timeline.map((x) => [x.sequence, x.status]),
      [
        [1, 'failed'],
        [2, 'completed'],
      ],
    );
    assert.ok(timeline.every((x) => Number.isFinite(x.durationMs) && x.durationMs >= 0));
    assert.equal(await sdk.automation.work(ctx), undefined);
  } finally {
    await sdk.lifecycle.close();
  }
});

test('workflow cancellation requires the owner, exact schedule and an unclaimed job', async () => {
  const store = new InMemoryStore();
  const sdk = createSapling({
    app: { id: 'batch-34-cancel', environment: 'test' },
    providers: { store },
  });
  const ctx = { tenantId: 'tenant', actorId: 'owner', permissions: ['*'] };
  try {
    sdk.automation.register('workflow.execute', async () => {
      throw Error('Cancelled job must not execute');
    });
    const dueAt = new Date(Date.now() + 3600000).toISOString();
    const job = await sdk.automation.enqueue(ctx, {
      type: 'workflow.execute',
      idempotencyKey: 'cancel-workflow',
      dueAt,
      payload: { workflow: 'starter.report' },
    });
    const input = { action: 'cancel', id: job.id, expectedDueAt: dueAt };
    await assert.rejects(
      sdk.automation.changeSchedule(
        { ...ctx, actorId: 'other' },
        input,
        ['workflow.execute'],
        true,
      ),
      { statusCode: 403 },
    );
    await assert.rejects(
      sdk.automation.changeSchedule(
        ctx,
        { ...input, expectedDueAt: new Date().toISOString() },
        ['workflow.execute'],
        true,
      ),
      { statusCode: 409 },
    );
    assert.equal(
      (await sdk.automation.changeSchedule(ctx, input, ['workflow.execute'], true)).status,
      'cancelled',
    );
    assert.equal(await sdk.automation.work(ctx), undefined);
  } finally {
    await sdk.lifecycle.close();
  }
});

test('verified webhook replay uses the original durable job and independent approval; handler effect is idempotent', async () => {
  const store = new InMemoryStore();
  const secret = 'batch34-fixture-webhook-secret';
  const permissions = [
    'console:webhook-receipts:read',
    'console:webhook-receipts:replay-request',
    'console:webhook-receipts:replay-review',
  ];
  const author = { tenantId: 'tenant', actorId: 'author', permissions };
  const reviewer = { ...author, actorId: 'reviewer' };
  const handler = async (ctx) =>
    store.transaction(ctx.tenantId, async (tx) => {
      if (await tx.get(ctx.tenantId, 'fixture-effects', ctx.correlationId)) return;
      await tx.put(ctx.tenantId, 'fixture-effects', { id: ctx.correlationId, count: 1 });
    });
  const sdk = createSapling({
    app: { id: 'batch34-webhook', environment: 'test' },
    providers: { store },
    services: {
      operations: { webhookSecrets: { fixture: secret }, webhookReplaySources: ['fixture'] },
      worker: { eventHandlers: { 'webhook.fixture': handler } },
    },
  });
  try {
    const rawBody = JSON.stringify({
      id: 'event-1',
      tenantId: author.tenantId,
      private: 'must-not-project',
    });
    const proof = sdk.webhooks.sign(rawBody, secret);
    const input = { source: 'fixture', rawBody, ...proof };
    await assert.rejects(
      sdk.operations.webhook(author, 'dispatch', { ...input, signature: '0'.repeat(64) }),
      { statusCode: 401 },
    );
    assert.equal((await store.list(author.tenantId, 'outbox')).length, 0);
    assert.equal((await sdk.operations.webhook(author, 'dispatch', input)).processed, true);
    assert.equal((await sdk.operations.webhook(author, 'dispatch', input)).duplicate, true);
    const receipt = (await store.list(author.tenantId, 'webhook-inbox'))[0];
    await sdk.worker.relay(author);
    const id = 'outbox:' + receipt.outboxId;
    const queued = await store.get(author.tenantId, 'durable-jobs', id);
    await store.put(author.tenantId, 'durable-jobs', { ...queued, maxAttempts: 1 });
    const first = await sdk.automation.claim(author);
    await handler({ ...author, correlationId: id });
    await sdk.automation.finish(author, first, false);
    const view = await sdk.operations.webhookDeliveryMetadata(author, receipt.id);
    assert.equal(view.canRequestReplay, true);
    assert.equal(view.attempts[0].status, 'failed');
    assert.ok(!JSON.stringify(view).includes('must-not-project'));
    const review = await sdk.operations.webhookReplay(author, {
      action: 'request',
      id: receipt.id,
    });
    const approve = { action: 'approve', id: receipt.id, digest: review.digest };
    await assert.rejects(sdk.operations.webhookReplay(author, approve), { statusCode: 403 });
    await assert.rejects(sdk.operations.webhookReplay(reviewer, { ...approve, digest: 'wrong' }), {
      statusCode: 409,
    });
    await assert.rejects(
      sdk.operations.webhookReplay({ ...reviewer, tenantId: 'foreign' }, approve),
      { statusCode: 409 },
    );
    const accepted = await sdk.operations.webhookReplay(reviewer, approve);
    assert.deepEqual(await sdk.operations.webhookReplay(reviewer, approve), accepted);
    assert.equal((await sdk.automation.work(author)).status, 'completed');
    assert.equal((await store.list(author.tenantId, 'fixture-effects')).length, 1);
    assert.equal((await store.list(author.tenantId, 'outbox')).length, 1);
    assert.equal((await store.list(author.tenantId, 'durable-jobs')).length, 1);
    assert.equal(
      (await sdk.operations.webhookDeliveryMetadata(author, receipt.id)).canRequestReplay,
      false,
    );
    assert.deepEqual(await sdk.operations.webhookReplay(reviewer, approve), accepted);
    assert.equal(await sdk.automation.work(author), undefined);
  } finally {
    await sdk.lifecycle.close();
  }
});

test('workflow exact definition review and report destination configuration are scoped, versioned and allowlisted', async () => {
  const store = new InMemoryStore();
  const sdk = createSapling({
    app: { id: 'batch34-governance', environment: 'test' },
    providers: { store },
    services: {
      operations: { reportDeliveryDestinations: ['approved'] },
      worker: {
        webhooks: {
          approved: { url: 'https://example.invalid/report', secret: 'fixture-secret-not-live' },
          unapproved: { url: 'https://example.invalid/other', secret: 'fixture-secret-not-live' },
        },
      },
    },
  });
  const scope = { ...starterScope, environment: 'staging' };
  const author = {
    tenantId: scope.tenantId,
    actorId: 'author',
    permissions: [
      'console:jobs:read',
      'console:jobs:submit',
      'workflows:execute:starter.report',
      'console:reports:delivery:write',
      'console:approvals:decide',
    ],
  };
  const reviewer = { ...author, actorId: 'reviewer' };
  try {
    const baseline = await workflowRegistry(sdk, author, scope);
    assert.equal(baseline.active.definition.version, 1);
    assert.deepEqual(
      baseline.destinations.map((x) => x.id),
      ['snapshot', 'webhook:approved'],
    );
    assert.ok(!JSON.stringify(baseline).includes('example.invalid'));
    assert.ok(!JSON.stringify(baseline).includes('fixture-secret'));
    const draftInput = {
      action: 'draft-workflow',
      expectedRevision: 0,
      label: 'Approved report',
      destinationRef: 'webhook:approved',
    };
    await assert.rejects(
      changeWorkflowRegistry(sdk, author, scope, {
        ...draftInput,
        destinationRef: 'webhook:unapproved',
      }),
      { status: 403 },
    );
    const draft = await changeWorkflowRegistry(sdk, author, scope, draftInput);
    await assert.rejects(approvedWorkflow(sdk, author, scope, 2, draft.digest), { status: 409 });
    const decision = {
      action: 'approve-workflow',
      expectedRevision: 1,
      version: 2,
      digest: draft.digest,
    };
    await assert.rejects(changeWorkflowRegistry(sdk, author, scope, decision), { status: 403 });
    await assert.rejects(
      changeWorkflowRegistry(sdk, reviewer, scope, { ...decision, digest: '0'.repeat(64) }),
      { status: 409 },
    );
    await assert.rejects(
      changeWorkflowRegistry(sdk, reviewer, { ...scope, environment: 'production' }, decision),
      { status: 409 },
    );
    await changeWorkflowRegistry(sdk, reviewer, scope, decision);
    assert.equal(
      (await approvedWorkflow(sdk, author, scope, 2, draft.digest)).definition.steps[0]
        .destinationRef,
      'webhook:approved',
    );
    await assert.rejects(changeWorkflowRegistry(sdk, reviewer, scope, decision), { status: 409 });
    await assert.rejects(
      changeReportDelivery(sdk, author, scope, {
        expectedRevision: 0,
        destinationRef: 'https://example.invalid',
      }),
      { status: 403 },
    );
    await changeReportDelivery(sdk, author, scope, {
      expectedRevision: 0,
      destinationRef: 'webhook:approved',
    });
    await assert.rejects(
      changeReportDelivery(sdk, author, scope, { expectedRevision: 0, destinationRef: 'snapshot' }),
      { status: 409 },
    );
    assert.equal(
      (await reportDeliveryState(sdk, author, scope)).destinationRef,
      'webhook:approved',
    );
    assert.equal(
      (await reportDeliveryState(sdk, author, { ...scope, environment: 'production' }))
        .destinationRef,
      'snapshot',
    );
    // Simulate a report step that persisted before its acknowledgement; no live HTTP is performed.
    registerStarterReports(sdk, store, 'staging');
    const job = await sdk.automation.enqueue(author, {
      type: 'workflow.execute',
      idempotencyKey: 'batch34-delivery',
      payload: {
        workflow: 'starter.report',
        workflowVersion: 2,
        workflowDigest: draft.digest,
        destinationRef: 'webhook:approved',
      },
    });
    await store.put(scope.tenantId, 'starter-reports', {
      id: job.id,
      completedAt: '2026-12-06T00:00:00.000Z',
      visits: 3,
    });
    assert.equal((await sdk.automation.work(author)).status, 'completed');
    const delivery = (await store.list(scope.tenantId, 'durable-jobs')).find(
      (row) => row.type === 'webhook.deliver',
    );
    assert.equal(delivery.payload.destination, 'approved');
    assert.equal(delivery.payload.payload.report.id, job.id);
    const { sha256, ...snapshot } = delivery.payload.payload;
    assert.equal(sha256, createHash('sha256').update(JSON.stringify(snapshot)).digest('hex'));
    assert.ok(!JSON.stringify(delivery.payload).includes('fixture-secret'));
  } finally {
    await sdk.lifecycle.close();
  }
});
