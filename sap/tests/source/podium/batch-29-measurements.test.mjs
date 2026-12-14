import assert from 'node:assert/strict';
import { test } from 'node:test';
import { projectScorecardMeasurements as project } from '../src/server/scorecard-measurements.ts';
import { assessScorecardEvidence } from '../src/server/scorecard-assessment.ts';
const now = 1800000000000;
function status(projection) {
  return assessScorecardEvidence({
    rule: { threshold: 80, maxAgeMs: 60000 },
    evidence: {
      ...projection,
      id: 'evidence',
      artifactDigest: 'a'.repeat(64),
      observedAt: now - 1,
      expiresAt: now + 1,
    },
    ambiguous: false,
    now,
    from: 0,
    trusted: true,
    direction: 'min',
  });
}
test('IDP-10-038: pass rate excludes skips, counts remain separate, zero execution is unknown', () => {
  const rows = project('tests', { passed: 8, failed: 2, skipped: 5 });
  assert.deepEqual(
    rows.map((r) => [r.metric, r.value, r.unit]),
    [
      ['tests.passRate', 80, '%'],
      ['tests.failed', 2, 'count'],
      ['tests.skipped', 5, 'count'],
    ],
  );
  assert.equal(status(rows[0]), 'passed');
  assert.equal(status(project('tests', { passed: 0, failed: 0, skipped: 5 })[0]), 'unknown');
  assert.throws(() => project('tests', { passed: 1, failed: 0, skipped: -1 }));
  assert.throws(() => project('tests', { passed: 1, failed: 0, skipped: 0, unexpected: 1 }));
});
test('IDP-10-041: accessibility separately evaluates automation and manual review evidence', () => {
  const input = {
    automatedPassed: 9,
    automatedFailed: 1,
    manualPassed: 1,
    manualFailed: 1,
    manualEvidenceDigest: null,
  };
  const rows = project('accessibility', input);
  assert.deepEqual(rows.map(status), ['passed', 'unknown']);
  const digest = 'c'.repeat(64),
    withReview = project('accessibility', { ...input, manualEvidenceDigest: digest });
  assert.equal(withReview[1].details.manualEvidenceDigest, digest);
  assert.equal(status(withReview[1]), 'failed');
  assert.equal(
    status(
      project('accessibility', { ...input, manualFailed: 0, manualEvidenceDigest: digest })[1],
    ),
    'passed',
  );
  assert.equal(
    status(project('accessibility', { ...input, automatedPassed: 0, automatedFailed: 0 })[0]),
    'unknown',
  );
  assert.throws(() => project('accessibility', { ...input, manualEvidenceDigest: 'invalid' }));
});
test('IDP-10-042: dependency freshness preserves version metadata and unknown never passes', () => {
  const a = { name: 'react', installed: '19.0.0', latest: '19.0.0' },
    b = { name: '@scope/pkg', installed: '1.0.0', latest: '2.0.0' };
  const [known] = project('dependencies', { entries: [a, b] });
  assert.equal(known.value, 50);
  assert.equal(status(known), 'failed');
  assert.deepEqual(known.details.entries, [a, b]);
  const [fresh] = project('dependencies', { entries: [a] });
  assert.equal(status(fresh), 'passed');
  const [unknown] = project('dependencies', { entries: [a, { ...b, latest: null }] });
  assert.equal(unknown.details.unknown, 1);
  assert.equal(status(unknown), 'unknown');
  assert.equal(status(project('dependencies', { entries: [] })[0]), 'unknown');
  assert.throws(() => project('dependencies', { entries: [a, a] }));
  assert.throws(() => project('dependencies', { entries: [{ ...a, installed: 'latest' }] }));
  assert.throws(() =>
    project('dependencies', { entries: [{ ...a, name: '@' + 'a'.repeat(101) + '/x' }] }),
  );
});
