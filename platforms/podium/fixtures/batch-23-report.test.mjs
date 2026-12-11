import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createSapling, InMemoryStore } from '@saplings/sdk';
import { registerStarterReports } from '../../../templates/starter/backend/src/deployment/reports.ts';
import {
  createServices,
  starterScope,
} from '../../../templates/starter/backend/src/services/runtime.ts';

test('scheduled report generates one scoped snapshot, with delivery and replay evidence', async () => {
  const store = new InMemoryStore();
  const sdk = createSapling({
    app: { id: 'batch-23-fixture', environment: 'test' },
    providers: { store },
  });
  const scope = { ...starterScope, environment: 'staging' };
  const ctx = { tenantId: scope.tenantId, actorId: 'fixture-worker', permissions: ['*'] };
  try {
    registerStarterReports(sdk, store, 'staging');
    const { miner } = createServices(store);
    for (const id of ['one', 'two']) {
      await miner.track(
        { ...scope, subject: 'a:' + id, consent: true },
        { id, name: 'starter.viewed', properties: { page: 'home' } },
      );
    }
    const dueAt = new Date(Date.now() + 60000).toISOString();
    const input = {
      type: 'starter.report',
      idempotencyKey: 'batch-23-scheduled-report',
      dueAt,
      payload: {},
    };
    const job = await sdk.automation.enqueue(ctx, input);
    assert.equal((await sdk.automation.enqueue(ctx, input)).id, job.id);
    assert.equal(await sdk.automation.work(ctx), undefined);
    const earlier = new Date(Date.now() + 1000).toISOString();
    await sdk.automation.changeSchedule(
      ctx,
      { action: 'reschedule', id: job.id, expectedDueAt: dueAt, dueAt: earlier },
      ['starter.report'],
    );
    // Advance only the fixture clock by waiting for this short, explicit due date.
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, Date.parse(earlier) - Date.now() + 20)),
    );
    const delivered = await sdk.automation.work(ctx);
    assert.equal(delivered.status, 'completed');
    const snapshot = await store.get(scope.tenantId, 'starter-reports', job.id);
    assert.equal(snapshot.visits, 2);
    assert.ok(Number.isFinite(Date.parse(snapshot.completedAt)));
    assert.equal((await sdk.automation.enqueue(ctx, input)).status, 'completed');
    assert.equal(await sdk.automation.work(ctx), undefined);
    assert.equal((await store.list(scope.tenantId, 'starter-reports')).length, 1);
    assert.equal(await store.get('foreign-tenant', 'starter-reports', job.id), undefined);
  } finally {
    await sdk.lifecycle.close();
  }
});
