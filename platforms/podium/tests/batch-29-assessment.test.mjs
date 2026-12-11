import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assessScorecardEvidence,
  selectScorecardObservation,
  scorecardStatus,
  scorecardControls,
} from '../src/server/scorecard-assessment.ts';
const now = 1800000000000,
  rule = { threshold: 80, maxAgeMs: 60000, control: 'CTRL-1' };
const evidence = {
  id: 'signed-a',
  observedAt: now - 1000,
  expiresAt: now + 1000,
  value: 85,
  artifactDigest: 'a'.repeat(64),
};
const base = { rule, evidence, ambiguous: false, now, from: 0, trusted: true, direction: 'min' };
test('IDP-10-035: exception expires at the exact boundary even if evidence passes or is missing', () => {
  const except = { ...rule, exception: { expiresAt: now + 1 } };
  assert.equal(
    assessScorecardEvidence({ ...base, rule: except, evidence: { ...evidence, value: 70 } }),
    'excepted',
  );
  assert.equal(assessScorecardEvidence({ ...base, rule: except }), 'passed');
  for (const e of [evidence, null])
    assert.equal(
      assessScorecardEvidence({ ...base, rule: except, evidence: e, now: now + 1 }),
      'failed',
    );
  assert.equal(scorecardStatus([{ status: 'excepted' }]), 'unknown');
});
test('IDP-10-036: control coverage carries evidence identity and conservative state', () => {
  assert.deepEqual(
    scorecardControls([
      { rule, status: 'passed', evidence },
      { rule: { control: 'CTRL-2' }, status: 'missing', evidence: null },
      { rule: {}, status: 'failed', evidence },
    ]),
    [
      {
        control: 'CTRL-1',
        status: 'passed',
        evidenceId: evidence.id,
        artifactDigest: evidence.artifactDigest,
      },
      { control: 'CTRL-2', status: 'missing', evidenceId: null, artifactDigest: null },
    ],
  );
  assert.equal(scorecardStatus([{ status: 'passed' }, { status: 'failed' }]), 'failed');
  assert.equal(scorecardStatus([]), 'unknown');
});
test('IDP-10-046: newer outage or timestamp conflict never reveals an older green result', () => {
  const outage = { ...evidence, id: 'outage', observedAt: now - 1, unavailable: true, value: 0 };
  const selected = selectScorecardObservation([outage, evidence]);
  assert.equal(selected.evidence.id, 'outage');
  assert.equal(assessScorecardEvidence({ ...base, ...selected }), 'unknown');
  for (const rows of [
    [outage, { ...evidence, observedAt: outage.observedAt }],
    [{ ...evidence, observedAt: outage.observedAt }, outage],
  ]) {
    const conflict = selectScorecardObservation(rows);
    assert.deepEqual(conflict, { evidence: null, ambiguous: true });
    assert.equal(assessScorecardEvidence({ ...base, ...conflict }), 'unknown');
  }
  assert.deepEqual(selectScorecardObservation([]), { evidence: null, ambiguous: false });
});
test('freshness, date filters, trust and release state remain conservative', () => {
  assert.equal(assessScorecardEvidence(base), 'passed');
  for (const patch of [
    { trusted: false },
    { now: now + 1000 },
    { from: now },
    { throughExclusive: evidence.observedAt },
    { evidence: { ...evidence, observedAt: now + 1 } },
    { releaseStatus: 'unknown' },
  ])
    assert.notEqual(assessScorecardEvidence({ ...base, ...patch }), 'passed');
  assert.equal(assessScorecardEvidence({ ...base, releaseStatus: 'failed' }), 'failed');
  assert.equal(assessScorecardEvidence({ ...base, direction: 'max' }), 'failed');
});
