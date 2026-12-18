import assert from 'node:assert/strict';
import { test } from 'vitest';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import { createMiner } from '../packages/sdk/dist/miner/index.js';

const day = 86400000;
const midnight = Date.parse('2026-12-05T00:00:00Z');
const scope = { tenantId: 'alpha', projectId: 'app', environment: 'staging' };
const owner = {
  ...scope,
  subject: 'u:owner',
  consent: true,
  permissions: ['miner:read', 'miner:admin'],
};
const reader = { ...owner, subject: 'u:reader', permissions: ['miner:read'] };
const definition = {
  id: 'activity',
  type: 'multi-trend',
  series: [{ event: 'open', measure: 'subjects' }],
};
const board = {
  id: 'board',
  name: 'Activity board',
  reports: ['activity'],
  columns: 2,
  visibility: 'private',
};
const rule = { id: 'check', reportId: 'activity', kind: 'subscription', days: 1, everyHours: 24 };
async function fixture(minimumReportSubjects = 1) {
  let now = midnight + 3600000;
  const store = new InMemoryStore();
  const miner = createMiner({
    store,
    schemas: { open: {} },
    now: () => now,
    minimumReportSubjects,
  });
  await miner.saveReport(owner, definition);
  await miner.track(
    { ...owner, subject: 'u:visitor' },
    { id: 'e1', name: 'open', at: new Date(midnight - day + 3600000).toISOString() },
  );
  return {
    miner,
    setNow: (value) => {
      now = value;
    },
  };
}
test('insight boards enforce owner edits, optimistic revisions, visibility and scope', async () => {
  const { miner } = await fixture();
  const w = miner.workspace;
  await w.saveBoard(owner, board, 0);
  assert.equal((await w.list(reader)).boards.length, 0);
  await assert.rejects(w.runBoard(reader, board.id, { from: midnight - day, to: midnight }), {
    status: 404,
  });
  await assert.rejects(w.saveBoard(reader, board, 1), { status: 403 });
  await assert.rejects(w.saveBoard({ ...owner, subject: 'u:other' }, board, 1), { status: 404 });
  await assert.rejects(w.saveBoard(owner, board, 0), { status: 409 });
  await w.saveBoard(owner, { ...board, visibility: 'workspace' }, 1);
  assert.equal((await w.list(reader)).boards[0].editable, false);
  assert.equal((await w.list({ ...reader, projectId: 'other' })).boards.length, 0);
  assert.equal((await w.list({ ...reader, environment: 'production' })).boards.length, 0);
  assert.equal((await w.list({ ...reader, tenantId: 'other' })).boards.length, 0);
  const data = await w.runBoard(reader, board.id, { from: midnight - day, to: midnight });
  assert.equal(data.cards[0].data.points[0].values[0], 1);
  await assert.rejects(w.saveBoard(owner, { ...board, reports: ['unknown'] }, 2), { status: 404 });
  await w.remove(owner, 'board', board.id, 2);
  assert.equal((await w.list(reader)).boards.length, 0);
});
test('scheduled report receipts are revision checked and retrieved under current authorization', async () => {
  const { miner, setNow } = await fixture();
  const w = miner.workspace;
  await w.saveRule(owner, rule, 0);
  assert.equal((await w.list(reader)).rules.length, 0);
  await assert.rejects(w.checkRule(reader, rule.id), { status: 403 });
  const check = await w.checkRule(owner, rule.id);
  assert.equal(check.status, 'ready');
  assert.equal((await w.list(owner)).rules[0].last, undefined);
  await Promise.all([w.tick(scope, async () => owner), w.tick(scope, async () => owner)]);
  const current = (await w.list(owner)).rules[0];
  assert.equal(current.last.status, 'ready');
  assert.equal(current.nextAt, midnight + 3600000 + day);
  const snapshot = await w.readSubscription(owner, rule.id);
  assert.equal(snapshot.data.points[0].values[0], 1);
  await assert.rejects(w.readSubscription(reader, rule.id), { status: 404 });
  setNow(current.nextAt);
  await w.tick(scope, async () => undefined);
  assert.equal((await w.list(owner)).rules[0].last.status, 'unavailable');
  await assert.rejects(w.readSubscription(owner, rule.id), { status: 404 });
});
test('threshold checks respect privacy suppression and do not persist metric values', async () => {
  for (const minimum of [1, 5]) {
    const { miner } = await fixture(minimum);
    const w = miner.workspace;
    await w.saveRule(owner, { ...rule, kind: 'alert', threshold: 0, direction: 'above' }, 0);
    await w.tick(scope, async () => owner);
    const last = (await w.list(owner)).rules[0].last;
    assert.equal(last.status, minimum === 1 ? 'triggered' : 'unavailable');
    assert.equal(last.value, undefined);
    await assert.rejects(w.saveRule(owner, { ...rule, kind: 'alert', threshold: -1 }, 1), {
      status: 400,
    });
  }
});

test('scheduled snapshots preserve the captured aggregate after later events, and respect privacy deletion', async () => {
  const { miner } = await fixture();
  const w = miner.workspace;
  await w.saveRule(owner, rule, 0);
  const notices = [];
  await w.tick(
    scope,
    async () => owner,
    undefined,
    async (_tx, _scope, notice) => {
      notices.push(notice);
    },
  );
  assert.equal(notices.length, 1);
  assert.equal(notices[0].status, 'ready');
  const first = await w.readSubscription(owner, rule.id);
  await miner.track(
    { ...owner, subject: 'u:late' },
    { id: 'late', name: 'open', at: new Date(midnight - day + 7200000).toISOString() },
  );
  assert.deepEqual(await w.readSubscription(owner, rule.id), first);
  assert.equal((await w.listSnapshots(owner, rule.id))[0].id, first.id);
  await miner.deleteSubject(
    { ...owner, permissions: [...owner.permissions, 'miner:privacy'] },
    'u:late',
  );
  assert.equal((await w.listSnapshots(owner, rule.id)).length, 0);
  await assert.rejects(w.readSubscription(owner, rule.id), { status: 404 });
});
test('board widget presentation is validated and saved with the existing revision', async () => {
  const { miner } = await fixture();
  const w = miner.workspace;
  await w.saveBoard(
    owner,
    { ...board, widgets: { activity: { title: 'Active users', chart: 'bar', span: 2 } } },
    0,
  );
  const result = await w.runBoard(owner, board.id, { from: midnight - day, to: midnight });
  assert.deepEqual(result.cards[0].widget, { title: 'Active users', chart: 'bar', span: 2 });
  await assert.rejects(
    w.saveBoard(owner, { ...board, columns: 1, widgets: { activity: { span: 2 } } }, 1),
    { status: 400 },
  );
  await assert.rejects(
    w.saveBoard(owner, { ...board, widgets: { unrelated: { chart: 'table' } } }, 1),
    { status: 400 },
  );
});
