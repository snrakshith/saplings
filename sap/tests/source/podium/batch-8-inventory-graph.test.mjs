import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectAwsInventory } from '../src/server/infrastructure/aws-inventory-graph.ts';
const scope = { account: '111111111111', region: 'ap-south-1' };
const row = (service, id, extra = {}) => ({ ...scope, service, id, dependencies: [], ...extra });
test('collects two bounded pages per service and reports truncation', async () => {
  const calls = [];
  const result = await collectAwsInventory(async (s, service, limit, cursor) => {
    calls.push({ s, service, limit, cursor });
    return {
      items: [row(service, service + (cursor ? '2' : '1'))],
      next: service === 'subnet' ? 'cursor-' + (cursor ? '2' : '1') : null,
    };
  }, scope);
  assert.equal(calls.length, 6);
  assert.ok(calls.every((c) => c.limit === 50 && c.s === scope));
  assert.equal(result.rows.length, 6);
  assert.deepEqual(result.truncatedServices, ['subnet']);
});
test('rejects rows from other scopes and services', async () => {
  for (const extra of [
    { account: '222222222222' },
    { region: 'us-east-1' },
    { service: 'unexpected' },
  ]) {
    await assert.rejects(
      collectAwsInventory(
        async (_s, service) => ({ items: [row(service, service, extra)], next: null }),
        scope,
      ),
      /scope or duplicate/,
    );
  }
});
test('rejects repeated IDs across pages and ambiguous identities across services', async () => {
  await assert.rejects(
    collectAwsInventory(
      async (_s, service, cursorLimit, cursor) => ({
        items: [row(service, service)],
        next: cursor ? null : 'next',
      }),
      scope,
    ),
    /scope or duplicate/,
  );
  await assert.rejects(
    collectAwsInventory(
      async (_s, service) => ({ items: [row(service, 'same')], next: null }),
      scope,
    ),
    /Ambiguous/,
  );
});
test('rejects oversized pages and non-progressing continuations', async () => {
  await assert.rejects(
    collectAwsInventory(
      async (_s, service) => ({
        items: Array.from({ length: 51 }, (_, i) => row(service, service + i)),
        next: null,
      }),
      scope,
    ),
    /budget/,
  );
  await assert.rejects(
    collectAwsInventory(
      async (_s, service, _limit, cursor) => ({
        items: [row(service, service + (cursor ? '2' : '1'))],
        next: 'same',
      }),
      scope,
    ),
    /continuation/,
  );
});
