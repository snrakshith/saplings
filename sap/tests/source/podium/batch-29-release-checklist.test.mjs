import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { projectReleaseChecklist as project } from '../src/server/scorecard-release-gates.ts';
const required = JSON.parse(
  readFileSync(new URL('../../scripts/release/required-gates.json', import.meta.url), 'utf8'),
);
const now = 1800000000000,
  head = {
    commit: 'a'.repeat(40),
    release: '11111111-1111-4111-8111-111111111111',
    revision: 1,
    digest: 'b'.repeat(64),
    repositoryId: '123',
    ref: 'refs/heads/main',
  };
const gates = required.map((id) => ({ id, status: 'passed', evidenceDigest: 'c'.repeat(64) }));
const row = (patch = {}, details = {}) => ({
  rule: { metric: 'release.gates', maxAgeMs: 60000 },
  evidence: {
    id: 'signed',
    commit: head.commit,
    observedAt: now - 1000,
    expiresAt: now + 1000,
    details: { ...head, gates, ...details },
    ...patch,
  },
});
test('IDP-10-049: all canonical current-head gates are listed, absent evidence is unknown', () => {
  assert.equal(required.length, 45);
  assert.equal(new Set(required).size, 45);
  const missing = project(required, [], head, now, () => true);
  assert.deepEqual(
    missing.requiredGates.map((g) => g.id),
    required,
  );
  assert.equal(missing.requiredGateStatus, 'unknown');
  const complete = project(required, [row()], head, now, () => true);
  assert.equal(complete.requiredGateStatus, 'reported-complete');
  const partial = project(required, [row({}, { gates: gates.slice(0, 1) })], head, now, () => true);
  assert.equal(partial.requiredGates[0].status, 'reported-passed');
  assert.equal(partial.requiredGateStatus, 'unknown');
  const failed = project(
    required,
    [row(), row({ id: 'failed' }, { gates: [{ ...gates[0], status: 'failed' }] })],
    head,
    now,
    () => true,
  );
  assert.equal(failed.requiredGateStatus, 'failed');
});
test('release identity, trust, outage, freshness and current-head availability are all required', () => {
  for (const r of [
    row({ commit: 'd'.repeat(40) }),
    row({}, { revision: 2 }),
    row({}, { release: 'foreign' }),
    row({}, { repositoryId: '124' }),
    row({}, { ref: 'refs/heads/old' }),
    row({}, { digest: 'd'.repeat(64) }),
    row({ unavailable: true }),
    row({ observedAt: now - 60001 }),
    row({ observedAt: now + 1 }),
    row({ expiresAt: now }),
  ])
    assert.equal(project(required, [r], head, now, () => true).requiredGateStatus, 'unknown');
  assert.equal(
    project(required, [row()], undefined, now, () => true).requiredGateStatus,
    'unknown',
  );
  assert.equal(project(required, [row()], head, now, () => false).requiredGateStatus, 'unknown');
});
