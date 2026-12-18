import assert from 'node:assert/strict';
import { test } from 'vitest';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import { createMiner } from '../packages/sdk/dist/miner/index.js';
const day = 86400000;
const to = Date.parse('2026-12-05T00:00:00Z');
const range = { from: to - day, to };
const actor = {
  tenantId: 'alpha',
  projectId: 'app',
  environment: 'staging',
  subject: 'u:analyst',
  consent: true,
  permissions: ['miner:read', 'miner:admin', 'miner:privacy'],
};
async function fixture() {
  const store = new InMemoryStore();
  const miner = createMiner({
    store,
    schemas: { open: { page: 'string', private: 'string' }, convert: {} },
    reportBreakdowns: { open: { page: ['home'] } },
    now: () => to + 3600000,
  });
  for (const [i, subject] of ['a:visitor', 'u:member', 'u:other'].entries()) {
    await miner.track(
      { ...actor, subject },
      {
        id: 'e' + i,
        name: 'open',
        at: new Date(range.from + i * 1000).toISOString(),
        properties: { page: 'home', private: 'secret-value' },
      },
    );
  }
  await miner.identify({ ...actor, subject: 'u:member' }, 'a:visitor');
  await miner.track(
    { ...actor, subject: 'u:member' },
    { id: 'e4', name: 'convert', at: new Date(range.from + 4000).toISOString() },
  );
  return { store, miner };
}
test('targeted subject inspection requires both permissions, audits case, resolves aliases and redacts properties', async () => {
  const { store, miner } = await fixture();
  await assert.rejects(
    miner.inspectSubject({ ...actor, permissions: ['miner:read'] }, range, 'u:member', 'CASE-123'),
    { status: 403 },
  );
  await assert.rejects(miner.inspectSubject(actor, range, 'u:member', ''), { status: 400 });
  const result = await miner.inspectSubject(actor, range, 'u:member', 'CASE-123');
  assert.equal(result.total, 3);
  assert.equal((await miner.inspectSubject(actor, range, 'a:visitor', 'CASE-124')).total, 3);
  assert.equal(
    (
      await miner.inspectSubject(
        { ...actor, environment: 'production' },
        range,
        'u:member',
        'CASE-125',
      )
    ).total,
    0,
  );
  assert.equal(
    (await miner.inspectSubject({ ...actor, tenantId: 'other' }, range, 'u:member', 'CASE-126'))
      .total,
    0,
  );
  assert.deepEqual(result.events[0].properties, { page: 'home' });
  assert.ok(!JSON.stringify(result).includes('secret-value'));
  assert.ok(!JSON.stringify(result).includes('u:member'));
  const audit = await store.list(
    actor.tenantId,
    'miner:subject-inspection-audit:' + JSON.stringify([actor.projectId, actor.environment]),
  );
  assert.equal(audit.length, 2);
  assert.ok(
    audit.every((row) => row.subjectDigest.length === 64 && row.caseReference.startsWith('CASE-')),
  );
  await miner.deleteSubject(actor, 'u:member');
  assert.equal((await miner.inspectSubject(actor, range, 'u:member', 'CASE-127')).total, 0);
});
test('bounded aggregate expressions support precedence, multiple series and null division', async () => {
  const { miner } = await fixture();
  const report = {
    id: 'expr',
    type: 'multi-trend',
    series: [
      { event: 'open', measure: 'events' },
      { event: 'convert', measure: 'events' },
      { event: 'open', measure: 'subjects' },
    ],
    expression: '(A + B) / C * 100',
  };
  assert.equal((await miner.report(actor, range, report)).points[0].formula, 200);
  assert.equal(
    (await miner.report(actor, range, { ...report, expression: 'A / (B - B)' })).points[0].formula,
    null,
  );
  for (const expression of ['process.exit()', 'A; DROP TABLE', 'E + A', '1+2', '(A+B', 'A**B'])
    await assert.rejects(miner.report(actor, range, { ...report, expression }), { status: 400 });
  await assert.rejects(miner.report(actor, range, { ...report, formula: 'sum' }), { status: 400 });
});
