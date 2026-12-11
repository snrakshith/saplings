import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { Scorecards } from '../platforms/podium/src/server/scorecards.ts';
import { evidenceFixture } from '../platforms/podium/tests/fixtures/scorecard-fixture.mjs';
const now = 1800000000000,
  day = 86400000,
  commit = 'a'.repeat(40),
  next = 'b'.repeat(40);
const actor = (role, id = role, projects = ['alpha'], environments = ['staging']) => ({
  id,
  role,
  projects,
  environments,
});
const editor = actor('editor'),
  operator = actor('operator'),
  viewer = actor('viewer');
const fixture = evidenceFixture(),
  rotated = evidenceFixture(2);
const trust = {
  id: 'old',
  source: 'runner',
  publicKey: fixture.publicKey,
  validFrom: now - day,
  validUntil: now + day,
};
const rule = {
  metric: 'coverage.lines',
  source: 'runner',
  context: 'unit',
  threshold: 80,
  maxAgeMs: 60000,
  maxRegression: 5,
};
const coverage = (covered = 85, total = 100) =>
  JSON.stringify({
    total: Object.fromEntries(
      ['lines', 'branches', 'functions', 'statements'].map((name) => [name, { covered, total }]),
    ),
  });
const perf = (p95Ms = 90) =>
  JSON.stringify({
    environment: 'local-loopback-in-memory',
    requests: 100,
    expectedCrossTenantDenials: 10,
    crossTenantDenials: 10,
    unexpectedErrors: 0,
    concurrency: 2,
    requestsPerSecond: 25,
    p50Ms: 30,
    p95Ms,
    p99Ms: p95Ms + 10,
    eventLoopP95Ms: 5,
  });
const envelope = (artifact = coverage(), patch = {}, signer = fixture) =>
  signer.envelope(
    {
      project: 'alpha',
      environment: 'staging',
      commit,
      source: 'runner',
      context: 'unit',
      keyId: 'old',
      observedAt: now - 1000,
      expiresAt: now + day,
      ...patch,
    },
    artifact,
  );
function setup(run) {
  const dir = mkdtempSync(join(tmpdir(), 'scorecards-'));
  const path = join(dir, 'db');
  const db = new DatabaseSync(path);
  let clock = now;
  const store = new Scorecards(db, [trust], () => clock);
  try {
    run(store, db, path, (value) => (clock = value));
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
function policy(store, rules = [rule], expected = 0) {
  const d = store.draft(editor, 'alpha', 'staging', { expected, rules });
  return store.approve(operator, 'alpha', 'staging', { revision: d.revision, digest: d.digest });
}
const ingest = (s, e = envelope()) => s.ingest(operator, 'alpha', 'staging', e);
const report = (s, sha = commit) => s.report(viewer, 'alpha', 'staging', sha);
const query = { metric: 'coverage.lines', source: 'runner', context: 'unit' };
test('012 schema requires known metric, finite bounded threshold, source, context and age', () =>
  setup((s) => {
    for (const patch of [
      { metric: 'fake' },
      { threshold: 101 },
      { maxAgeMs: 0 },
      { source: 'https://bad' },
      { maxRegression: -1 },
    ])
      assert.throws(() =>
        s.draft(editor, 'alpha', 'staging', { expected: 0, rules: [{ ...rule, ...patch }] }),
      );
    assert.throws(() => s.draft(editor, 'alpha', 'staging', { expected: 0, rules: [rule, rule] }));
    policy(s);
    ingest(s);
    assert.equal(report(s).rows[0].unit, '%');
  }));
test('013 independent review, exact digest and revision CAS preserve old active policy', () =>
  setup((s, db, path) => {
    const one = policy(s);
    const draft = s.draft(editor, 'alpha', 'staging', {
      expected: 1,
      rules: [{ ...rule, threshold: 90 }],
    });
    assert.equal(report(s).policy.revision, 1);
    assert.throws(
      () =>
        s.approve(actor('admin', 'editor'), 'alpha', 'staging', {
          revision: 2,
          digest: draft.digest,
        }),
      /Independent/,
    );
    assert.throws(
      () => s.approve(operator, 'alpha', 'staging', { revision: 2, digest: one.digest }),
      /mismatch/,
    );
    const other = new DatabaseSync(path);
    try {
      const replica = new Scorecards(other, [trust], () => now);
      assert.throws(
        () => replica.draft(editor, 'alpha', 'staging', { expected: 1, rules: [rule] }),
        /changed/,
      );
      s.approve(operator, 'alpha', 'staging', { revision: 2, digest: draft.digest });
      assert.throws(
        () => replica.approve(operator, 'alpha', 'staging', { revision: 2, digest: draft.digest }),
        /mismatch/,
      );
      assert.equal(report(replica).policy.revision, 2);
    } finally {
      other.close();
    }
  }));
test('014 thresholds isolated by project/environment and explicitly advisory', () =>
  setup((s) => {
    policy(s);
    ingest(s);
    const admin = actor('admin');
    const d = s.draft(admin, 'beta', 'production', {
      expected: 0,
      rules: [{ ...rule, threshold: 100 }],
    });
    s.approve(actor('admin', 'reviewer'), 'beta', 'production', { revision: 1, digest: d.digest });
    assert.equal(report(s).status, 'passed');
    assert.equal(report(s).advisoryOnly, true);
    assert.equal(s.report(admin, 'beta', 'production', commit).status, 'unknown');
  }));
test('015 missing and zero-denominator evidence never green', () =>
  setup((s) => {
    assert.equal(report(s).status, 'unknown');
    policy(s);
    assert.equal(report(s).rows[0].status, 'missing');
    ingest(s);
    assert.equal(report(s, next).status, 'unknown');
    assert.throws(() => ingest(s, envelope(coverage(0, 0))), /format/);
  }));
test('016 stale evidence uses exact observation age and statement expiry', () =>
  setup((s, db, path, time) => {
    policy(s);
    ingest(s);
    time(now + 59000);
    assert.equal(report(s).status, 'passed');
    time(now + 59001);
    assert.equal(report(s).rows[0].status, 'stale');
    assert.equal(report(s).status, 'unknown');
  }));
test('017 digest checks exact bytes and deduplication is durable', () =>
  setup((s, db, path) => {
    const e = envelope();
    assert.throws(() => ingest(s, { ...e, artifact: e.artifact + ' ' }), /integrity/);
    assert.equal(ingest(s, e).added, 2);
    const other = new DatabaseSync(path);
    try {
      const replica = new Scorecards(other, [trust], () => now);
      assert.equal(ingest(replica, e).duplicate, true);
    } finally {
      other.close();
    }
    assert.equal(db.prepare('SELECT count(*) AS n FROM scorecard_observations').get().n, 2);
  }));
test('018 Ed25519 trusted key, issuer, scope and exact commit binding', () =>
  setup((s) => {
    policy(s);
    assert.throws(() => ingest(s, envelope(coverage(), { source: 'foreign' })), /Untrusted/);
    assert.throws(() => ingest(s, envelope(coverage(), { project: 'beta' })), /scope/);
    assert.throws(
      () => ingest(s, { ...envelope(), statement: { ...envelope().statement, commit: next } }),
      /integrity/,
    );
    ingest(s);
    assert.equal(report(s).status, 'passed');
    assert.equal(report(s, next).status, 'unknown');
  }));
test('019 old signatures remain readable after planned rotation; revoked or replaced key is untrusted', () =>
  setup((s, db, path) => {
    policy(s);
    ingest(s);
    const newTrust = { ...trust, id: 'new', publicKey: rotated.publicKey };
    const replica = new Scorecards(db, [trust, newTrust], () => now);
    assert.equal(report(replica).status, 'passed');
    ingest(replica, envelope(coverage(), { keyId: 'new', commit: next }, rotated));
    assert.equal(report(replica, next).status, 'passed');
    assert.equal(
      report(new Scorecards(db, [{ ...trust, revoked: true }, newTrust], () => now)).rows[0].status,
      'untrusted',
    );
    assert.equal(
      report(new Scorecards(db, [{ ...trust, publicKey: rotated.publicKey }], () => now)).rows[0]
        .status,
      'untrusted',
    );
  }));
test('020 reproducible fixture produces identical signatures and tampering invalidates them', () =>
  setup((s) => {
    assert.deepEqual(envelope(), envelope(coverage(), {}, evidenceFixture()));
    assert.throws(() => ingest(s, envelope(coverage(), {}, rotated)), /integrity/);
    ingest(s);
  }));
test('037 coverage trend is commit and suite scoped, bounded and persistent', () =>
  setup((s, db, path) => {
    for (let i = 0; i < 55; i++)
      ingest(
        s,
        envelope(coverage(80 + (i % 10)), {
          observedAt: now - 2000 + i,
          commit: i.toString(16).padStart(40, '0'),
        }),
      );
    ingest(s, envelope(coverage(), { context: 'other' }));
    const other = new DatabaseSync(path);
    try {
      const items = new Scorecards(other, [trust], () => now).trend(
        viewer,
        'alpha',
        'staging',
        query,
      ).items;
      assert.equal(items.length, 50);
      assert.equal(items[0].commit, '36'.padStart(40, '0'));
      assert.ok(items.every((x) => x.context === 'unit' && x.metric === 'coverage.lines'));
    } finally {
      other.close();
    }
  }));
test('039 performance fixture context, commit and measured values retained', () =>
  setup((s) => {
    const r = {
      ...rule,
      metric: 'performance.p95',
      context: 'load-v1',
      threshold: 100,
      maxRegression: 10,
    };
    policy(s, [r]);
    ingest(s, envelope(perf(), { context: 'load-v1' }));
    ingest(s, envelope(perf(900), { context: 'load-v2' }));
    assert.equal(report(s).rows[0].evidence.value, 90);
    assert.equal(report(s).rows[0].unit, 'ms');
    assert.equal(
      s.trend(viewer, 'alpha', 'staging', {
        metric: r.metric,
        source: r.source,
        context: r.context,
      }).items.length,
      1,
    );
  }));
test('040 regression compares like source/context and policy direction only', () =>
  setup((s) => {
    policy(s, [
      rule,
      { ...rule, metric: 'performance.p95', context: 'load', threshold: 100, maxRegression: 10 },
    ]);
    ingest(s);
    ingest(s, envelope(coverage(78), { commit: next, observedAt: now - 500 }));
    const comparison = s.compare(viewer, 'alpha', 'staging', {
      ...query,
      baseline: commit,
      current: next,
    });
    assert.equal(comparison.status, 'regressed');
    assert.equal(comparison.delta, -7);
    assert.equal(
      s.compare(viewer, 'alpha', 'staging', {
        ...query,
        context: 'wrong',
        baseline: commit,
        current: next,
      }).status,
      'unknown',
    );
    ingest(s, envelope(perf(80), { context: 'load' }));
    ingest(s, envelope(perf(85), { context: 'load', commit: next, observedAt: now - 500 }));
    assert.equal(
      s.compare(viewer, 'alpha', 'staging', {
        metric: 'performance.p95',
        source: 'runner',
        context: 'load',
        baseline: commit,
        current: next,
      }).status,
      'within-threshold',
    );
  }));
test('043 export includes exact scope, policy and digest but not raw artifact or signature', () =>
  setup((s) => {
    policy(s);
    const e = envelope();
    ingest(s, e);
    const out = s.export(viewer, 'alpha', 'staging', commit);
    assert.equal(out.digest, createHash('sha256').update(JSON.stringify(out.report)).digest('hex'));
    assert.equal(out.report.policy.revision, 1);
    assert.equal(out.report.rows[0].evidence.artifactDigest, e.statement.artifactDigest);
    assert.ok(!JSON.stringify(out).includes(e.signature));
  }));
test('045 forged, expired and future claims rejected', () =>
  setup((s) => {
    assert.throws(() => ingest(s, envelope(coverage(), {}, rotated)), /integrity/);
    assert.throws(() => ingest(s, envelope(coverage(), { expiresAt: now - 1 })), /expired/);
    assert.throws(() => ingest(s, envelope(coverage(), { observedAt: now + 1 })), /future/);
    assert.throws(
      () => ingest(s, envelope(coverage(), { observedAt: now - day - 1 })),
      /Untrusted/,
    );
    assert.equal(report(s).status, 'unknown');
  }));
test('047 viewer read only and foreign project/environment denied', () =>
  setup((s) => {
    policy(s);
    ingest(s);
    assert.equal(report(s).status, 'passed');
    for (const a of [
      actor('viewer', 'foreign', ['beta']),
      actor('viewer', 'dev', ['alpha'], ['development']),
    ]) {
      assert.throws(() => s.report(a, 'alpha', 'staging', commit), /denied/);
      assert.throws(() => s.trend(a, 'alpha', 'staging', query), /denied/);
      assert.throws(() => s.export(a, 'alpha', 'staging', commit), /denied/);
    }
    assert.throws(() => s.ingest(viewer, 'alpha', 'staging', envelope()), /denied/);
    assert.throws(
      () => s.draft(viewer, 'alpha', 'staging', { expected: 1, rules: [rule] }),
      /denied/,
    );
  }));

const measurement = (kind, data) =>
  JSON.stringify({ schema: 'saplings-scorecard-measurements-v1', kind, data });
test('batch29: independently approved exception expires even with otherwise passing evidence', () =>
  setup((s, db, path, time) => {
    policy(s, [
      { ...rule, control: 'CTRL-1', exception: { ticket: 'SEC-42', expiresAt: now + 1000 } },
    ]);
    ingest(s, envelope(coverage(70)));
    assert.equal(report(s).rows[0].status, 'excepted');
    assert.equal(report(s).status, 'unknown');
    assert.equal(
      report(s).controls[0].artifactDigest,
      envelope(coverage(70)).statement.artifactDigest,
    );
    time(now + 1000);
    assert.equal(report(s).status, 'failed');
  }));
test('batch29: test trend separates skipped and failed and zero execution is unknown', () =>
  setup((s) => {
    const r = { ...rule, metric: 'tests.passRate' };
    policy(s, [r]);
    ingest(s, envelope(measurement('tests', { passed: 8, failed: 2, skipped: 5 })));
    assert.equal(report(s).rows[0].evidence.value, 80);
    assert.deepEqual(report(s).rows[0].evidence.details, { passed: 8, failed: 2, skipped: 5 });
    assert.equal(
      s.trend(viewer, 'alpha', 'staging', {
        ...query,
        metric: r.metric,
        from: '2027-01-01',
        to: '2027-12-31',
      }).items.length,
      1,
    );
    ingest(
      s,
      envelope(measurement('tests', { passed: 0, failed: 0, skipped: 5 }), { observedAt: now - 1 }),
    );
    assert.equal(report(s).status, 'unknown');
  }));
test('batch29: manual accessibility evidence and unknown dependency versions are conservative', () =>
  setup((s) => {
    policy(s, [
      { ...rule, metric: 'accessibility.automated' },
      { ...rule, metric: 'accessibility.manual' },
      { ...rule, metric: 'dependencies.freshness' },
    ]);
    ingest(
      s,
      envelope(
        measurement('accessibility', {
          automatedPassed: 10,
          automatedFailed: 0,
          manualPassed: 1,
          manualFailed: 0,
          manualEvidenceDigest: null,
        }),
      ),
    );
    ingest(
      s,
      envelope(
        measurement('dependencies', {
          entries: [{ name: 'react', installed: '19.0.0', latest: null }],
        }),
      ),
    );
    assert.deepEqual(
      report(s).rows.map((r) => r.status),
      ['passed', 'unknown', 'unknown'],
    );
    assert.equal(report(s).rows[2].evidence.details.entries[0].latest, null);
  }));
test('batch29: a signed scanner outage supersedes a success, never certifies a historical commit', () =>
  setup((s) => {
    policy(s);
    ingest(s);
    ingest(
      s,
      envelope(measurement('outage', { metrics: ['coverage.lines'] }), { observedAt: now - 1 }),
    );
    assert.equal(report(s).status, 'unknown');
    assert.equal(report(s).rows[0].status, 'unknown');
    assert.equal(s.checklist(viewer, 'alpha', 'staging', commit).certification, 'not-established');
    assert.equal(s.checklist(viewer, 'alpha', 'staging', next).gates[0].status, 'missing');
  }));

test('batch29 release checklist includes all canonical gates; only exact release head evidence is reported', () =>
  setup((s, db, path, time) => {
    const head = {
      repository: 'owner/repo',
      repositoryId: '123',
      ref: 'refs/heads/main',
      commit,
      observedAt: now,
      release: '11111111-1111-4111-8111-111111111111',
      revision: 1,
      digest: 'd'.repeat(64),
    };
    const r = { ...rule, metric: 'release.gates', threshold: 0 };
    policy(s, [r]);
    const empty = s.checklist(viewer, 'alpha', 'staging', commit, head);
    assert.equal(empty.requiredGates.length, 45);
    assert.equal(empty.requiredGateStatus, 'unknown');
    const data = {
      release: head.release,
      revision: head.revision,
      digest: head.digest,
      repositoryId: head.repositoryId,
      ref: head.ref,
      gates: [{ id: empty.requiredGates[0].id, status: 'passed', evidenceDigest: 'e'.repeat(64) }],
    };
    ingest(s, envelope(measurement('release-gates', data)));
    const partial = s.checklist(viewer, 'alpha', 'staging', commit, head);
    assert.equal(partial.requiredGates[0].status, 'reported-passed');
    assert.equal(partial.requiredGateStatus, 'unknown');
    assert.equal(partial.status, 'unknown');
    assert.equal(
      s.checklist(viewer, 'alpha', 'staging', commit, { ...head, revision: 2 }).requiredGates[0]
        .status,
      'unknown',
    );
    assert.equal(
      s.checklist(viewer, 'alpha', 'staging', commit).requiredGates[0].status,
      'unknown',
    );
    assert.throws(() => s.checklist(viewer, 'alpha', 'staging', next, head), /does not match/);
    const all = empty.requiredGates.map((g) => ({
      id: g.id,
      status: 'passed',
      evidenceDigest: 'e'.repeat(64),
    }));
    ingest(
      s,
      envelope(measurement('release-gates', { ...data, gates: all }), { observedAt: now - 500 }),
    );
    assert.equal(
      s.checklist(viewer, 'alpha', 'staging', commit, head).requiredGateStatus,
      'reported-complete',
    );
    assert.equal(
      s.checklist(viewer, 'alpha', 'staging', commit, head).certification,
      'not-established',
    );
    time(now + 60001);
    assert.equal(
      s.checklist(viewer, 'alpha', 'staging', commit, head).requiredGateStatus,
      'unknown',
    );
  }));

test('batch29 rejects impossible UTC trend and report dates and includes the final day', () =>
  setup((s) => {
    const r = { ...rule, metric: 'tests.passRate' };
    policy(s, [r]);
    ingest(s, envelope(measurement('tests', { passed: 8, failed: 2, skipped: 5 })));
    const filter = { ...query, metric: r.metric },
      date = new Date(now - 1000).toISOString().slice(0, 10);
    for (const bad of ['2027-02-29', '2027-02-30', '2027-04-31', '2027-13-01', '2027-1-01']) {
      assert.throws(
        () => s.trend(viewer, 'alpha', 'staging', { ...filter, from: bad }),
        /Invalid trend date/,
      );
      assert.throws(
        () => s.report(viewer, 'alpha', 'staging', commit, { to: bad }),
        /Invalid report date/,
      );
    }
    assert.equal(
      s.trend(viewer, 'alpha', 'staging', { ...filter, from: date, to: date }).items.length,
      1,
    );
    assert.equal(
      s.report(viewer, 'alpha', 'staging', commit, { from: date, to: date }).status,
      'passed',
    );
    assert.throws(
      () =>
        s.trend(viewer, 'alpha', 'staging', { ...filter, from: '2027-12-31', to: '2027-01-01' }),
      /Invalid trend window/,
    );
  }));

test('batch29: distinct signed observations at the same timestamp cannot certify a report or release checklist', () =>
  setup((s) => {
    policy(s, [{ ...rule, control: 'CTRL-1' }]);
    ingest(s, envelope(coverage(85)));
    ingest(s, envelope(measurement('outage', { metrics: ['coverage.lines'] })));
    const result = report(s);
    assert.equal(result.status, 'unknown');
    assert.equal(result.rows[0].evidence, null);
    assert.deepEqual(result.controls, [
      { control: 'CTRL-1', status: 'unknown', evidenceId: null, artifactDigest: null },
    ]);
    assert.equal(
      s.compare(viewer, 'alpha', 'staging', { ...query, baseline: commit, current: commit }).status,
      'unknown',
    );
  }));
