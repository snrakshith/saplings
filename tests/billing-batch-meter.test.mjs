import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createSapling } from '../packages/sdk/dist/index.js';

const actor = {
  tenantId: 'meter-a',
  actorId: 'worker',
  permissions: ['billing:meter', 'billing:read', 'billing:write'],
};
const event = (id, quantity = 1) => ({ metric: 'requests', quantity, eventId: id });

test('batch meter is atomic, replays events and isolates tenants', async () => {
  const sdk = createSapling({ app: { id: 'batch-meter', environment: 'development' } });
  const billing = sdk.billing;
  await billing.setQuota(actor, 'requests', 5);
  const batch = [event('one', 2), event('two', 2)];
  await billing.meterBatch(actor, batch);
  const replay = await billing.meterBatch(actor, batch);
  assert.ok(replay.every((result) => result.replayed));
  await assert.rejects(billing.meterBatch(actor, [event('three'), event('four')]), {
    code: 'QUOTA_EXCEEDED',
  });
  assert.equal((await billing.getUsage(actor, 'requests')).quantity, 4);
  await billing.meterBatch(actor, [event('three')]);
  assert.equal((await billing.getUsage(actor, 'requests')).quantity, 5);
  await assert.rejects(billing.meterBatch(actor, [event('one', 3)]), { code: 'CONFLICT' });
  const other = { ...actor, tenantId: 'meter-b' };
  await billing.meterBatch(other, batch);
  assert.equal((await billing.getUsage(other, 'requests')).quantity, 4);
});

test('concurrent batches cannot exceed quota and unauthorized calls write nothing', async () => {
  const sdk = createSapling({ app: { id: 'batch-race', environment: 'development' } });
  const billing = sdk.billing;
  await billing.setQuota(actor, 'requests', 3);
  const results = await Promise.allSettled([
    billing.meterBatch(actor, [event('a', 2)]),
    billing.meterBatch(actor, [event('b', 2)]),
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  await assert.rejects(billing.meterBatch({ ...actor, permissions: [] }, [event('denied')]));
  await assert.rejects(billing.meterBatch(actor, []));
  await assert.rejects(billing.meterBatch(actor, [event('', 1)]));
  assert.equal((await billing.getUsage(actor, 'requests')).quantity, 2);
});
