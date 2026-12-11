import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  compareQualityEvidence,
  parseQualityEvidence,
} from '../platforms/podium/src/web/catalog/quality-evidence.ts';
import { validateExample } from '../platforms/podium/src/web/catalog/validation-playground.ts';

test('coverage summary recalculates percentages and rejects impossible counts', () => {
  const metric = { covered: 6, total: 10, pct: 99 };
  const total = { lines: metric, branches: metric, functions: metric, statements: metric };
  const evidence = parseQualityEvidence(JSON.stringify({ total }));
  assert.equal(evidence.rows[0].value, '6 / 10 (60.00%)');
  assert.throws(() =>
    parseQualityEvidence(
      JSON.stringify({ total: { ...total, lines: { covered: 11, total: 10 } } }),
    ),
  );
});
test('SARIF viewer only summarizes finding levels, never messages or locations', () => {
  const evidence = parseQualityEvidence(
    JSON.stringify({
      version: '2.1.0',
      runs: [
        {
          results: [{ level: 'error', message: { text: 'private fixture' } }, { level: 'warning' }],
        },
      ],
    }),
  );
  assert.equal(evidence.rows[0].value, '2');
  assert.equal(JSON.stringify(evidence).includes('private fixture'), false);
});
test('preflight status is retained and unsupported reports are rejected', () => {
  const evidence = parseQualityEvidence(
    JSON.stringify({
      mode: 'preflight',
      results: [
        { id: 'core-build', status: 'ready' },
        { id: 'provider-live', status: 'operator-required' },
      ],
    }),
  );
  assert.equal(evidence.rows[1].value, 'operator-required');
  assert.throws(() =>
    parseQualityEvidence('{"mode":"preflight","results":[{"id":"x","status":"passed"}]}'),
  );
  assert.throws(() => parseQualityEvidence('{}'));
  assert.throws(() => parseQualityEvidence(' '.repeat(2 * 1024 * 1024 + 1)));
});
test('validation playground executes actual native schemas without arbitrary code', async () => {
  assert.equal((await validateExample('quota', '{"metric":"reports","limit":2}')).success, true);
  assert.equal((await validateExample('quota', '{"metric":"reports","limit":-1}')).success, false);
  assert.equal(
    (await validateExample('profile', '{"name":"Test","email":"invalid","active":true}')).success,
    false,
  );
  await assert.rejects(() => validateExample('tags', 'not JSON'));
  assert.equal((await validateExample('availability', '{"username":"admin"}')).success, false);
});

test('quality evidence comparisons preserve added, missing and changed checks', () => {
  const previous = {
    kind: 'preflight',
    rows: [
      { name: 'old', value: 'ready' },
      { name: 'build', value: 'blocked' },
    ],
  };
  const current = {
    kind: 'preflight',
    rows: [
      { name: 'new', value: 'ready' },
      { name: 'build', value: 'executed-pass' },
    ],
  };
  const rows = compareQualityEvidence(previous, current);
  assert.deepEqual(
    rows.map((row) => row.name),
    ['build', 'new', 'old'],
  );
  assert.ok(rows.every((row) => row.changed));
  assert.equal(rows[1].before, 'Not recorded');
  assert.equal(rows[2].after, 'Not recorded');
  assert.throws(() => compareQualityEvidence(previous, { kind: 'coverage', rows: [] }));
});

test('browser scorecard preserves missing and failed suites rather than claiming completion', () => {
  const value = {
    schema: 'saplings-console-acceptance-v1',
    commit: 'a'.repeat(40),
    results: [{ name: 'developer-customer', status: 'passed', durationMs: 1000 }],
  };
  const report = parseQualityEvidence(JSON.stringify(value));
  assert.equal(report.kind, 'browser');
  assert.equal(report.rows.find((row) => row.name === 'starter-operator').value, 'not recorded');
  assert.throws(() =>
    parseQualityEvidence(
      JSON.stringify({ ...value, results: [...value.results, ...value.results] }),
    ),
  );
});
test('benchmark scorecard retains denial failures and rejects invalid metrics', () => {
  const input = {
    environment: 'local-loopback-in-memory',
    requests: 100,
    concurrency: 4,
    expectedCrossTenantDenials: 5,
    crossTenantDenials: 4,
    unexpectedErrors: 1,
    requestsPerSecond: 10,
    p50Ms: 5,
    p95Ms: 10,
    p99Ms: 12,
    eventLoopP95Ms: 2,
  };
  assert.equal(
    parseQualityEvidence(JSON.stringify(input)).rows.find(
      (row) => row.name === 'Cross-tenant denials',
    ).value,
    '4 / 5',
  );
  assert.throws(() => parseQualityEvidence(JSON.stringify({ ...input, p95Ms: -1 })));
});

test('acceptance scorecard rejects coerced names/statuses and enforces UTF-8 byte limit', () => {
  const report = {
    schema: 'saplings-console-acceptance-v1',
    commit: 'a'.repeat(40),
    results: [{ name: 'browser-identity', status: 'passed', durationMs: 10 }],
  };
  for (const invalid of [
    { name: ['browser-identity'], status: 'passed' },
    { name: 'browser-identity', status: ['passed'] },
  ]) {
    assert.throws(
      () =>
        parseQualityEvidence(
          JSON.stringify({ ...report, results: [{ ...report.results[0], ...invalid }] }),
        ),
      /Invalid acceptance suite record/,
    );
  }
  const oversized = JSON.stringify({ ...report, padding: '€'.repeat(750000) });
  assert.ok(oversized.length < 2 * 1024 * 1024);
  assert.throws(() => parseQualityEvidence(oversized), /Evidence exceeds 2 MiB/);
  assert.equal(
    parseQualityEvidence(JSON.stringify(report)).rows.find((row) => row.name === 'browser-identity')
      .value,
    'passed',
  );
});
