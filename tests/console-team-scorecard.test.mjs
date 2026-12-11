import assert from 'node:assert/strict';
import { test } from 'vitest';
import { teamScorecardSummary } from '../platforms/podium/src/server/teams/team-scorecard.ts';
import { operatorMayAccess } from '../platforms/podium/src/server/middleware/operator-policy.ts';

test('team summary retains current owner revision, exact commit, missing and stale evidence', () => {
  const owner = {
    organizationId: 'org',
    projectId: 'a',
    revision: 2,
    team: { id: 'team', name: 'Platform', revision: 3 },
  };
  const report = {
    environment: 'staging',
    commit: 'a'.repeat(40),
    generatedAt: 100,
    status: 'unknown',
    policy: { revision: 1 },
    rows: [
      {
        rule: { metric: 'coverage.lines', context: 'unit' },
        status: 'passed',
        evidence: { observedAt: 1, expiresAt: 200, artifactDigest: 'x' },
      },
      { rule: { metric: 'tests.passRate', context: 'unit' }, status: 'missing', evidence: null },
      {
        rule: { metric: 'performance.p95', context: 'api' },
        status: 'stale',
        evidence: { observedAt: 1, expiresAt: 99, artifactDigest: 'y' },
      },
    ],
  };
  const result = teamScorecardSummary(owner, { active: 2, archived: 1 }, report);
  assert.equal(result.attribution, 'current-project-owner');
  assert.equal(result.ownershipRevision, 2);
  assert.equal(result.status, 'unknown');
  assert.equal(result.counts.passed, 1);
  assert.equal(result.counts.missing, 1);
  assert.equal(result.counts.stale, 1);
  assert.equal(result.observations[1].observedAt, null);
  assert.equal(result.observations[2].expiresAt, 99);
  assert.equal(result.advisoryOnly, true);
  const grant = {
    id: 'sso:viewer',
    role: 'viewer',
    projects: ['a'],
    environments: ['shared', 'staging'],
  };
  assert.equal(operatorMayAccess(grant, 'GET', '/projects/a/scorecards/staging/team-report'), true);
  assert.equal(
    operatorMayAccess(grant, 'GET', '/projects/b/scorecards/staging/team-report'),
    false,
  );
  assert.equal(
    operatorMayAccess(grant, 'GET', '/projects/a/scorecards/production/team-report'),
    false,
  );
});
