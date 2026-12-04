import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  auditFailures,
  sarifFailures,
  zapFailures,
} from '../templates/_shared/scripts/security-evidence.mjs';

const sarif = (score, results = [{ ruleId: 'js/example', level: 'warning' }]) => ({
  runs: [
    {
      tool: {
        driver: {
          name: 'CodeQL',
          rules: [{ id: 'js/example', properties: { 'security-severity': score } }],
        },
      },
      results,
    },
  ],
});

test('security gate rejects incomplete reports and high-severity source findings', () => {
  assert.deepEqual(sarifFailures(sarif('6.9')), []);
  assert.deepEqual(sarifFailures(sarif('7.0')), ['js/example']);
  const located = sarif('7.0', [
    {
      ruleId: 'js/example',
      level: 'warning',
      locations: [{ physicalLocation: { artifactLocation: { uri: 'src/app.ts' } } }],
    },
  ]);
  assert.deepEqual(sarifFailures(located, { includeLocations: true }), [
    'js/example at src/app.ts:?',
  ]);
  assert.deepEqual(sarifFailures(sarif('9.8', [])), []);
  assert.throws(() => sarifFailures({ runs: [] }));
  assert.throws(() => sarifFailures(sarif('invalid')));
  assert.throws(() => sarifFailures(sarif('5', [{ ruleId: 'unknown' }])));
  const incomplete = sarif('1');
  incomplete.runs[0].invocations = [{ executionSuccessful: false }];
  assert.throws(() => sarifFailures(incomplete));
});

test('DAST gate requires the correct target and blocks high-risk findings', () => {
  const target = 'https://localhost:8443';
  const report = (risk) => ({
    site: [{ '@name': target, alerts: [{ riskcode: risk, pluginid: '10001' }] }],
  });
  assert.deepEqual(zapFailures(report('2'), target), []);
  assert.deepEqual(zapFailures(report('3'), target), ['10001']);
  assert.throws(() => zapFailures(report('2'), 'https://example.invalid'));
  assert.throws(() => zapFailures({ site: [] }, target));
  assert.throws(() => zapFailures(report('invalid'), target));
});

test('dependency audit enforces severity policy and rejects incomplete evidence', () => {
  const report = (severity) => ({
    metadata: {
      totalDependencies: 10,
      vulnerabilities: Object.fromEntries(
        ['info', 'low', 'moderate', 'high', 'critical'].map((key) => [
          key,
          Number(key === severity),
        ]),
      ),
    },
    advisories: severity ? { 123: { id: 123, severity } } : {},
  });
  assert.deepEqual(auditFailures(report('moderate'), 1), []);
  assert.deepEqual(auditFailures(report('high'), 1), ['123']);
  assert.deepEqual(auditFailures(report('critical'), 0), ['123']);
  assert.deepEqual(auditFailures(report(), 0), []);
  assert.throws(() => auditFailures(report(), 1));
  assert.throws(() => auditFailures(report('moderate'), 2));
  assert.throws(() => auditFailures({ error: 'registry unavailable' }, 1));
  assert.throws(() => auditFailures({ ...report('high'), advisories: {} }, 0));
});
