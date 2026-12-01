import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  compareQualityEvidence,
  parseQualityEvidence,
} from '../console/src/web/catalog/quality-evidence.ts';
import { validateExample } from '../console/src/web/catalog/validation-playground.ts';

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
test('validation playground executes actual native schemas without arbitrary code', () => {
  assert.equal(validateExample('quota', '{"metric":"reports","limit":2}').success, true);
  assert.equal(validateExample('quota', '{"metric":"reports","limit":-1}').success, false);
  assert.equal(
    validateExample('profile', '{"name":"Test","email":"invalid","active":true}').success,
    false,
  );
  assert.throws(() => validateExample('tags', 'not JSON'));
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
