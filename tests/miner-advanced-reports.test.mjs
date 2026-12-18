import assert from 'node:assert/strict';
import { test } from 'vitest';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import { createMiner } from '../packages/sdk/dist/miner/index.js';

const day = 86400000;
const minute = 60000;
const from = Date.parse('2026-12-01T00:00:00Z');
const now = from + 5 * day + 12 * 60 * minute;
const scope = { tenantId: 'alpha', projectId: 'app', environment: 'staging' };
const reader = { ...scope, subject: 'u:analyst', consent: true, permissions: ['miner:read'] };
const admin = { ...reader, permissions: ['miner:read', 'miner:admin', 'miner:privacy'] };
const range = { from, to: from + 6 * day };
const trend = {
  id: 'compare',
  type: 'multi-trend',
  series: [
    { event: 'open', measure: 'subjects', filters: [{ property: 'channel', values: ['web'] }] },
    { event: 'convert', measure: 'events' },
  ],
  formula: 'ratio',
};
const timed = { id: 'timed', type: 'funnel', steps: ['open', 'convert'], withinMinutes: 10 };
const journey = { id: 'journey', type: 'journey', event: 'open', depth: 4, withinMinutes: 30 };
const matrix = {
  id: 'matrix',
  type: 'retention-matrix',
  first: 'open',
  returning: 'open',
  days: 3,
};
const lifecycle = { id: 'life', type: 'lifecycle', event: 'open', interval: 'day' };

function fixture(minimumReportSubjects = 1) {
  const miner = createMiner({
    store: new InMemoryStore(),
    schemas: { open: { channel: 'string', private: 'string' }, convert: {}, browse: {} },
    reportBreakdowns: { open: { channel: ['web', 'mobile'] } },
    minimumReportSubjects,
    now: () => now,
  });
  let id = 0;
  const track = (subject, event, offset, extraScope = {}) =>
    miner.track(
      { ...scope, ...extraScope, subject, consent: true },
      {
        id: 'e' + ++id,
        name: event,
        at: new Date(from + offset).toISOString(),
        properties:
          event === 'open'
            ? { channel: subject === 'u:b' ? 'mobile' : 'web', private: 'never-expose' }
            : {},
      },
    );
  return { miner, track };
}

async function seed(f) {
  await f.track('u:a', 'open', 0);
  await f.track('u:a', 'browse', minute);
  await f.track('u:a', 'convert', 2 * minute);
  await f.track('u:b', 'open', minute);
  await f.track('u:b', 'convert', 25 * minute);
  await f.track('u:a', 'open', day);
  await f.track('u:c', 'open', day + minute);
  await f.track('u:b', 'open', 2 * day);
  await f.track('u:a', 'open', 3 * day);
  await f.track('u:a', 'open', 4 * day);
  await f.track('u:z', 'open', 5 * day + minute); // partial final day
  await f.track('u:other', 'open', 0, { environment: 'production' });
  return f;
}

test('multi-event trends measure daily values and safe formulas without incomplete periods', async () => {
  const { miner } = await seed(fixture());
  const result = await miner.report(reader, range, trend);
  assert.equal(result.points.length, 5);
  assert.deepEqual(result.points[0].values, [1, 2]);
  assert.equal(result.points[0].formula, 0.5);
  assert.deepEqual(result.points[1].values, [2, 0]);
  assert.equal(result.points[1].formula, null);
  assert.equal(result.observed.to, from + 5 * day);
  assert.deepEqual(
    (await miner.report(reader, range, { ...trend, formula: 'difference' })).points[0].formula,
    -1,
  );
  assert.deepEqual(
    (await miner.report(reader, range, { ...trend, formula: 'sum' })).points[0].formula,
    3,
  );
  assert.ok(!JSON.stringify(result).includes('never-expose'));
  await assert.rejects(
    miner.report(reader, range, {
      ...trend,
      series: [
        {
          event: 'open',
          measure: 'events',
          filters: [{ property: 'private', values: ['never-expose'] }],
        },
      ],
      formula: undefined,
    }),
    { status: 403 },
  );
  await assert.rejects(
    miner.report(reader, range, {
      ...trend,
      series: [
        {
          event: 'open',
          measure: 'events',
          filters: [{ property: 'channel', values: ['unapproved'] }],
        },
      ],
      formula: undefined,
    }),
    { status: 400 },
  );
  await assert.rejects(miner.report(reader, range, { ...trend, formula: 'arbitrary-code' }), {
    status: 400,
  });
  await assert.rejects(miner.report(reader, range, { ...trend, series: [] }), { status: 400 });
  assert.deepEqual((await miner.inventory(reader)).publicDimensions, [
    { event: 'open', property: 'channel', values: ['web', 'mobile'] },
  ]);
});

test('timed funnel handles expiry, repeated starts, repeated event names and cohort comparison', async () => {
  const { miner, track } = fixture();
  await track('u:a', 'open', 0);
  await track('u:a', 'open', 9 * minute);
  await track('u:a', 'convert', 15 * minute);
  await track('u:b', 'open', 0);
  await track('u:b', 'convert', 11 * minute);
  assert.deepEqual(await miner.report(reader, range, timed), [
    { name: 'open', users: 2 },
    { name: 'convert', users: 1 },
  ]);
  assert.equal(
    (await miner.report(reader, range, { ...timed, withinMinutes: undefined }))[1].users,
    2,
  );
  assert.equal(
    (await miner.report(reader, range, { ...timed, steps: ['open', 'open', 'convert'] }))[2].users,
    0,
  );
  await miner.saveCohort(admin, { id: 'opened', event: 'open', days: 30 });
  const compared = await miner.compareFunnel(reader, range, timed.steps, ['opened'], undefined, 10);
  assert.equal(compared.baseline[1].users, 1);
  assert.equal(compared.cohorts[0].steps[1].users, 1);
  await assert.rejects(miner.report(reader, range, { ...timed, withinMinutes: 0 }), {
    status: 400,
  });
});

test('journeys choose first anchors, preserve order, cap depth and respect scope', async () => {
  const { miner } = await seed(fixture());
  const result = await miner.report(reader, range, journey);
  assert.equal(result.subjects, 4);
  assert.ok(
    result.paths.some((row) => row.steps.join(',') === 'open,browse,convert' && row.users === 1),
  );
  assert.ok(result.paths.some((row) => row.steps.join(',') === 'open,convert' && row.users === 1));
  assert.equal(
    result.paths.reduce((total, row) => total + row.users, 0),
    4,
  );
  assert.equal(
    (await miner.report(reader, range, { ...journey, depth: 2 })).paths.every(
      (row) => row.steps.length <= 2,
    ),
    true,
  );
  assert.equal((await miner.report({ ...reader, projectId: 'other' }, range, journey)).subjects, 0);
  assert.equal(
    (await miner.report({ ...reader, environment: 'production' }, range, journey)).subjects,
    1,
  );
  assert.equal((await miner.report({ ...reader, tenantId: 'other' }, range, journey)).subjects, 0);
  await assert.rejects(miner.report(reader, range, { ...journey, depth: 6 }), { status: 400 });
});

test('retention matrix distinguishes mature zero cells from unobserved and deduplicates returns', async () => {
  const { miner } = await seed(fixture());
  const result = await miner.report(reader, range, matrix);
  assert.deepEqual(
    result.matrix.map(({ date, subjects }) => [date, subjects]),
    [
      ['2026-12-01', 2],
      ['2026-12-02', 1],
    ],
  );
  assert.deepEqual(
    result.matrix[0].cells.map((cell) => cell.users),
    [0, 1, 1, 1],
  );
  const longer = await miner.report(reader, range, { ...matrix, days: 5 });
  assert.equal(longer.matrix[0].cells[5].users, null);
  assert.equal(longer.matrix[1].cells[4].rate, null);
  assert.equal(longer.matrix[1].cells[1].rate, 0);
});

test('lifecycle uses complete periods and observed-window history, not lifetime labels', async () => {
  const { miner } = await seed(fixture());
  const result = await miner.report(reader, range, lifecycle);
  assert.deepEqual(
    result.points.map(({ active, newToWindow, returning, resurrected, dormant }) => [
      active,
      newToWindow,
      returning,
      resurrected,
      dormant,
    ]),
    [
      [2, 2, 0, 0, 0],
      [2, 1, 1, 0, 1],
      [1, 0, 0, 1, 2],
      [1, 0, 0, 1, 1],
      [1, 0, 1, 0, 0],
    ],
  );
  assert.deepEqual(
    (await miner.report(reader, range, { ...lifecycle, interval: 'week' })).points,
    [],
  );
});

test('advanced reports retain permissions, privacy thresholds and cache invalidation', async () => {
  const { miner } = await seed(fixture(2));
  for (const definition of [trend, journey, matrix, lifecycle]) {
    await assert.rejects(miner.report(reader, range, definition), { status: 403 });
    await assert.rejects(miner.saveReport(reader, definition), { status: 403 });
    await miner.saveReport(admin, definition);
    await assert.rejects(miner.report({ ...reader, permissions: [] }, range, definition), {
      status: 403,
    });
  }
  assert.equal((await miner.inventory(reader)).reports.length, 4);
  const f = await seed(fixture());
  const past = { from, to: from + 4 * day };
  assert.equal((await f.miner.report(reader, past, lifecycle)).points[0].active, 2);
  await f.miner.deleteSubject(admin, 'u:a');
  assert.equal((await f.miner.report(reader, past, lifecycle)).points[0].active, 1);
});
