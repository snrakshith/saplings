import assert from 'node:assert/strict';
import { test } from 'vitest';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import { createMiner } from '../packages/sdk/dist/miner/index.js';
import {
  createGrowthManagement,
  transitionCampaign,
  referralPolicyEligible,
} from '../packages/sdk/dist/growth/index.js';

const now = Date.parse('2026-10-10T12:00:00Z');
const range = { from: now - 10000, to: now + 1 };
const actor = {
  tenantId: 'tenant',
  projectId: 'project',
  environment: 'development',
  subject: 'u:operator',
  consent: true,
  permissions: ['miner:read', 'miner:admin'],
};
function setup() {
  return createMiner({
    store: new InMemoryStore(),
    schemas: { viewed: {}, paid: {} },
    productAnalytics: true,
    now: () => now,
  });
}

test('funnel comparison reuses canonical ordered counts, fences scope and bounds cohort count', async () => {
  const miner = setup();
  await miner.saveCohort(actor, { id: 'buyers', event: 'paid', days: 1 });
  await miner.track({ ...actor, subject: 'a:one' }, { id: 'one', name: 'viewed' });
  await miner.track({ ...actor, subject: 'a:one' }, { id: 'two', name: 'paid' });
  await miner.track({ ...actor, subject: 'a:two' }, { id: 'three', name: 'viewed' });
  const result = await miner.compareFunnel(actor, range, ['viewed', 'paid'], ['buyers']);
  assert.deepEqual(
    result.baseline.map((row) => row.users),
    [2, 1],
  );
  assert.deepEqual(
    result.cohorts[0].steps.map((row) => row.users),
    [1, 1],
  );
  assert.ok(!JSON.stringify(result).includes('a:one'));
  await assert.rejects(
    miner.compareFunnel(actor, range, ['viewed', 'paid'], ['a', 'b', 'c', 'd', 'e']),
    { status: 400 },
  );
  await assert.rejects(
    miner.compareFunnel({ ...actor, tenantId: 'other' }, range, ['viewed', 'paid'], ['buyers']),
    { status: 404 },
  );
  await assert.rejects(
    miner.compareFunnel({ ...actor, permissions: [] }, range, ['viewed', 'paid'], []),
    { status: 403 },
  );
});

test('dashboard snapshot is private and projects only selected metrics', async () => {
  const miner = setup();
  await miner.product.createDashboard(actor, { id: 'dash', name: 'Usage', widgets: ['volume'] });
  const snapshot = await miner.product.exportDashboard(actor, 'dash', range);
  assert.deepEqual(Object.keys(snapshot.values), ['volume']);
  assert.equal(snapshot.capturedAt, new Date(now).toISOString());
  assert.ok(!JSON.stringify(snapshot).includes(actor.subject));
  for (const other of [
    { subject: 'u:other' },
    { tenantId: 'other' },
    { environment: 'production' },
  ])
    await assert.rejects(miner.product.exportDashboard({ ...actor, ...other }, 'dash', range), {
      status: 404,
    });
});

test('unknown exposure is rejected; replay does not count twice; sample limits are explicit', async () => {
  const miner = setup();
  await miner.saveExperiment(actor, {
    id: 'exp',
    allocation: 100,
    treatment: 50,
    conversionEvent: 'paid',
  });
  await miner.launch(actor, 'exp');
  const assignment = await miner.assign(actor, 'exp');
  await assert.rejects(miner.expose(actor, 'exp', 'unknown'), { status: 400 });
  await miner.expose(actor, 'exp', assignment.variant);
  assert.equal((await miner.expose(actor, 'exp', assignment.variant)).duplicate, true);
  const result = await miner.results(actor, 'exp', range);
  assert.equal(result.confidence.sampleSize, 1);
  assert.equal(result.confidence.method, 'descriptive-only');
  assert.equal(result.lift, null);
});

test('campaign transition and referral policy reject invalid state, stale revision and exhausted limit', () => {
  const draft = { id: 'campaign', state: 'draft', revision: 1 };
  const running = transitionCampaign(draft, 1, 'running');
  assert.throws(() => transitionCampaign(running, 1, 'paused'));
  assert.throws(() => transitionCampaign(running, 2, 'archived'));
  const paused = transitionCampaign(running, 2, 'paused');
  const archived = transitionCampaign(paused, 3, 'archived');
  assert.throws(() => transitionCampaign(archived, 4, 'running'));
  const input = {
    referrer: 'one',
    referred: 'two',
    expiresAt: 20,
    now: 10,
    alreadyClaimed: false,
    consented: true,
    existingClaims: 1,
  };
  assert.equal(referralPolicyEligible({ enabled: true, maxClaimsPerReferrer: 2 }, input), true);
  assert.equal(referralPolicyEligible({ enabled: true, maxClaimsPerReferrer: 1 }, input), false);
  assert.equal(referralPolicyEligible({ enabled: false, maxClaimsPerReferrer: 2 }, input), false);
  assert.equal(
    referralPolicyEligible(
      { enabled: true, maxClaimsPerReferrer: 2 },
      { ...input, referred: 'one' },
    ),
    false,
  );
});

test('report drilldown rejects arbitrary free text and collapses unapproved values', async () => {
  const miner = createMiner({
    store: new InMemoryStore(),
    schemas: { viewed: { page: 'string', note: 'string' } },
    reportBreakdowns: { viewed: { page: ['home', 'pricing'] } },
    now: () => now,
  });
  await miner.track(actor, {
    id: 'view-1',
    name: 'viewed',
    properties: { page: 'home', note: 'private' },
  });
  await miner.track(actor, {
    id: 'view-2',
    name: 'viewed',
    properties: { page: 'user@example.invalid' },
  });
  const report = { id: 'trend', type: 'trend', event: 'viewed', property: 'page' };
  const result = await miner.report(actor, range, report);
  assert.deepEqual(result.groups.map((row) => row.key).sort(), ['"home"', 'null']);
  assert.ok(!JSON.stringify(result).includes('user@example.invalid'));
  await assert.rejects(miner.report(actor, range, { ...report, property: 'note' }), {
    status: 403,
  });
  await assert.rejects(miner.saveReport(actor, { ...report, property: 'note' }), { status: 403 });
});

test('durable campaign revisions, policy management and atomic claim reservation fence scope', async () => {
  const store = new InMemoryStore();
  const growth = createGrowthManagement(store, () => now);
  const viewer = { ...actor, permissions: ['miner:read'] };
  await assert.rejects(growth.create(viewer, 'campaign', 'Launch'), { status: 403 });
  await growth.create(actor, 'campaign', 'Launch');
  await growth.setReferralPolicy(actor, 'campaign', 0, {
    enabled: true,
    maxClaimsPerReferrer: 1,
    expiresAt: now + 1000,
  });
  await assert.rejects(
    growth.setReferralPolicy(actor, 'campaign', 0, {
      enabled: true,
      maxClaimsPerReferrer: 2,
      expiresAt: now + 1000,
    }),
    { status: 409 },
  );
  const running = await growth.transition(actor, 'campaign', 1, 'running');
  assert.equal(running.revision, 2);
  const member = { ...actor, subject: 'u:member', permissions: [] };
  const results = await Promise.allSettled([
    growth.reserveClaim(member, 'campaign', 'u:referrer'),
    growth.reserveClaim({ ...member, subject: 'u:other' }, 'campaign', 'u:referrer'),
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  const winner = results[0].status === 'fulfilled' ? member : { ...member, subject: 'u:other' };
  assert.equal((await growth.reserveClaim(winner, 'campaign', 'u:referrer')).duplicate, true);
  await assert.rejects(growth.reserveClaim(winner, 'campaign', 'u:different'), { status: 409 });
  await assert.rejects(growth.transition(actor, 'campaign', 1, 'paused'), { status: 409 });
  await growth.transition(actor, 'campaign', 2, 'paused');
  await assert.rejects(growth.reserveClaim(member, 'campaign', 'u:referrer'), { status: 409 });
  await growth.transition(actor, 'campaign', 3, 'archived');
  await assert.rejects(
    growth.setReferralPolicy(actor, 'campaign', 1, {
      enabled: false,
      maxClaimsPerReferrer: 1,
      expiresAt: now,
    }),
    { status: 409 },
  );
  assert.equal((await createGrowthManagement(store).list(viewer))[0].state, 'archived');
  for (const scope of [
    { tenantId: 'foreign' },
    { projectId: 'foreign' },
    { environment: 'production' },
  ])
    assert.deepEqual(await growth.list({ ...actor, ...scope }), []);
});

test('report cache is scoped, detached, version-invalidated across instances and expires', async () => {
  let clock = now;
  let scans = 0;
  const store = new InMemoryStore();
  const page = store.page.bind(store);
  store.page = async (...args) => {
    if (args[1].startsWith('miner:events:')) scans++;
    return page(...args);
  };
  const options = { store, schemas: { viewed: {} }, now: () => clock };
  const reader = createMiner(options),
    writer = createMiner(options);
  const report = { id: 'view', type: 'trend', event: 'viewed' };
  const historical = { from: now - 10000, to: now };
  const at = new Date(now - 1000).toISOString();
  await writer.track(actor, { id: 'one', name: 'viewed', at });
  const first = await reader.report(actor, historical, report);
  const count = scans;
  first.total = 100;
  assert.equal((await reader.report(actor, historical, report)).total, 1);
  assert.equal(scans, count);
  await reader.report({ ...actor, subject: 'u:other' }, historical, report);
  assert.ok(scans > count);
  assert.equal(
    (await reader.report({ ...actor, tenantId: 'foreign' }, historical, report)).total,
    0,
  );
  await assert.rejects(reader.report({ ...actor, permissions: [] }, historical, report), {
    status: 403,
  });
  await writer.track({ ...actor, subject: 'a:two' }, { id: 'two', name: 'viewed', at });
  assert.equal((await reader.report(actor, historical, report)).total, 2);
  await writer.deleteSubject(
    { ...actor, permissions: [...actor.permissions, 'miner:privacy'] },
    'a:two',
  );
  assert.equal((await reader.report(actor, historical, report)).total, 1);
  const beforeExpiry = scans;
  clock += 15001;
  await reader.report(actor, historical, report);
  assert.ok(scans > beforeExpiry);
});

test('report cancellation reaches storage and rejects late results; pre-cancel avoids storage', async () => {
  const store = new InMemoryStore();
  let entered = 0,
    aborted = false;
  let started;
  const ready = new Promise((resolve) => {
    started = resolve;
  });
  store.minerEvents = async (_actor, _collection, _from, _to, _limit, signal) => {
    entered++;
    started();
    await new Promise((resolve) =>
      signal.addEventListener(
        'abort',
        () => {
          aborted = true;
          resolve();
        },
        { once: true },
      ),
    );
    return [];
  };
  const miner = createMiner({ store, schemas: { viewed: {} }, now: () => now });
  const report = { id: 'view', type: 'trend', event: 'viewed' };
  const controller = new AbortController();
  const pending = miner.report(actor, range, report, controller.signal);
  await ready;
  controller.abort();
  await assert.rejects(pending, { status: 504 });
  assert.equal(aborted, true);
  await assert.rejects(miner.report(actor, range, report, controller.signal), { status: 504 });
  assert.equal(entered, 1);
});

test('small group suppression counts distinct people, not event volume, including funnel complements', async () => {
  const miner = createMiner({
    store: new InMemoryStore(),
    schemas: { viewed: { page: 'string' }, paid: {} },
    reportBreakdowns: { viewed: { page: ['home', 'pricing'] } },
    minimumReportSubjects: 5,
    now: () => now,
  });
  for (let n = 0; n < 10; n++)
    await miner.track(
      { ...actor, subject: 'a:small' },
      { id: 'small-' + n, name: 'viewed', properties: { page: 'pricing' } },
    );
  for (let n = 0; n < 5; n++) {
    const member = { ...actor, subject: 'a:large-' + n };
    await miner.track(member, { id: 'large-' + n, name: 'viewed', properties: { page: 'home' } });
    await miner.track(member, { id: 'paid-' + n, name: 'paid' });
  }
  await miner.saveCohort(actor, { id: 'buyers', event: 'paid', days: 1 });
  await assert.rejects(
    miner.report(actor, range, { id: 'trend', type: 'trend', event: 'viewed', property: 'page' }),
    { status: 403 },
  );
  await assert.rejects(miner.compareFunnel(actor, range, ['viewed', 'paid'], ['buyers']), {
    status: 403,
  });
  assert.equal(
    (await miner.report(actor, range, { id: 'trend', type: 'trend', event: 'viewed' })).unique,
    6,
  );
});
