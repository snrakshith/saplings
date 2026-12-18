import assert from 'node:assert/strict';
import { test } from 'vitest';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import { createMiner } from '../packages/sdk/dist/miner/index.js';

const day = 86_400_000;
const now = Date.parse('2026-12-05T00:00:00Z');
const start = now - 3 * day;
const scope = { tenantId: 'one', projectId: 'product', environment: 'staging' };
const reader = { ...scope, subject: 'u:reader', consent: true, permissions: ['miner:read'] };
const admin = { ...reader, permissions: ['miner:read', 'miner:admin', 'miner:privacy'] };
const range = { from: start, to: now };
const path = { id: 'journey', type: 'paths', event: 'open' };
const sticky = { id: 'habit', type: 'stickiness', event: 'open' };

async function fixture(minimum = 1) {
  const miner = createMiner({
    store: new InMemoryStore(),
    schemas: { open: {}, next: {}, other: {} },
    now: () => now,
    minimumReportSubjects: minimum,
  });
  let count = 0;
  async function track(subject, name, offset, context = scope) {
    await miner.track(
      { ...context, subject, consent: true },
      { id: 'e' + ++count, name, at: new Date(start + offset).toISOString() },
    );
  }
  await track('u:a', 'open', 0);
  await track('u:b', 'open', 1);
  await track('u:a', 'next', 60_000);
  await track('u:b', 'other', 120_000);
  await track('u:a', 'open', day);
  await track('u:a', 'next', day + 60_000);
  await track('u:c', 'open', day + 1);
  await track('u:c', 'next', day + 31 * 60_000);
  await track('u:z', 'open', 0, { ...scope, environment: 'production' });
  return miner;
}

test('paths count distinct canonical subjects, not repeated transitions or other scopes', async () => {
  const miner = await fixture();
  assert.deepEqual(await miner.report(reader, range, path), {
    anchor: 'open',
    subjects: 3,
    withNextEvent: 2,
    withoutNextEvent: 1,
    transitions: [
      { event: 'next', users: 1 },
      { event: 'other', users: 1 },
    ],
    truncated: false,
  });
  assert.equal(
    (await miner.report({ ...reader, environment: 'production' }, range, path)).subjects,
    1,
  );
  assert.equal((await miner.report({ ...reader, projectId: 'other' }, range, path)).subjects, 0);
  assert.equal((await miner.report({ ...reader, tenantId: 'other' }, range, path)).subjects, 0);
});
test('stickiness counts distinct UTC days and supports read-only execution and saved reports', async () => {
  const miner = await fixture();
  assert.deepEqual(await miner.report(reader, range, sticky), {
    event: 'open',
    subjects: 3,
    distribution: [
      { days: 1, users: 2, rate: 2 / 3 },
      { days: 2, users: 1, rate: 1 / 3 },
    ],
  });
  await assert.rejects(miner.saveReport(reader, sticky), { status: 403 });
  await miner.saveReport(admin, sticky);
  assert.deepEqual((await miner.inventory(reader)).reports, [sticky]);
  await assert.rejects(miner.report({ ...reader, permissions: [] }, range, sticky), {
    status: 403,
  });
  await assert.rejects(miner.report(reader, range, { ...sticky, event: 'not-registered' }), {
    status: 400,
  });
  await miner.deleteSubject(admin, 'u:a');
  assert.equal((await miner.report(reader, range, sticky)).subjects, 2);
});
test('behavior reports suppress low-count groups rather than leaking identifiers or small cells', async () => {
  const miner = await fixture(2);
  await assert.rejects(miner.report(reader, range, path), { status: 403 });
  await assert.rejects(miner.report(reader, range, sticky), { status: 403 });
  assert.deepEqual(await miner.report(reader, { from: start + 2 * day, to: now }, sticky), {
    event: 'open',
    subjects: 0,
    distribution: [],
  });
});
