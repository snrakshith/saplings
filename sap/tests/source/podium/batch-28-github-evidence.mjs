import assert from 'node:assert/strict';
import { test } from 'node:test';
import { githubEvidence, retryEligibility } from '../dist/server/github-evidence.js';

const commit = 'a'.repeat(40);
const repo = 'example/repository';
const json = (value) => new Response(JSON.stringify(value), { status: 200 });
test('run history is bounded and repository-scoped', async () => {
  const reader = githubEvidence(repo, 'test-token', async (url, options) => {
    assert.equal(url, 'https://api.github.com/repos/' + repo + '/actions/runs?per_page=20&page=1');
    assert.equal(options.headers.authorization, 'Bearer test-token');
    return json({
      workflow_runs: [
        {
          id: 1,
          head_sha: commit,
          repository: { full_name: repo },
          status: 'completed',
          conclusion: 'failure',
          run_attempt: 1,
          name: 'secret-value',
        },
      ],
    });
  });
  const page = await reader.history('1');
  assert.equal(page.items[0].commit, commit);
  assert.equal(page.next, null);
  assert.ok(!JSON.stringify(page).includes('secret-value'));
  await assert.rejects(reader.history('11'));
});
test('retry is advisory and only unsuccessful completed runs qualify', () => {
  assert.equal(retryEligibility('completed', 'failure', 1).eligible, true);
  assert.equal(retryEligibility('in_progress', 'failure', 1).eligible, false);
  assert.equal(retryEligibility('completed', 'success', 1).eligible, false);
  assert.equal(retryEligibility('completed', 'failure', 10).eligible, false);
});
test('exact attempt drops job names and step names, never fetches logs', async () => {
  const reader = githubEvidence(repo, 'test-token', async (url) => {
    if (url.endsWith('/actions/runs/1/attempts/1'))
      return json({
        id: 1,
        head_sha: commit,
        repository: { full_name: repo },
        run_attempt: 1,
        status: 'completed',
        conclusion: 'failure',
      });
    if (url.endsWith('/attempts/1/jobs?per_page=100'))
      return json({
        total_count: 1,
        jobs: [
          {
            run_id: 1,
            run_attempt: 1,
            head_sha: commit,
            name: 'secret-value',
            status: 'completed',
            conclusion: 'failure',
            steps: [{ name: 'secret-value', conclusion: 'failure' }],
          },
        ],
      });
    if (url.endsWith('/artifacts?per_page=100')) return json({ total_count: 0, artifacts: [] });
    throw Error('Unexpected path');
  });
  const result = await reader('1', commit, '1');
  assert.deepEqual(result.jobs[0].failedSteps, ['Step 1']);
  assert.ok(!JSON.stringify(result).includes('secret-value'));
});

test('effective required checks merge classic and rulesets and enforce app identity', async () => {
  const reader = githubEvidence(repo, 'test-token', async (url) => {
    if (url.endsWith('/branches/main'))
      return json({ name: 'main', commit: { sha: commit }, protected: true });
    if (url.endsWith('/branches/main/protection'))
      return json({
        required_status_checks: { contexts: ['build'], checks: [{ context: 'build', app_id: 42 }] },
      });
    if (url.endsWith('/rules/branches/main'))
      return json([
        {
          type: 'required_status_checks',
          parameters: {
            required_status_checks: [
              { context: 'build', integration_id: 42 },
              { context: 'lint', integration_id: 7 },
            ],
          },
        },
      ]);
    if (url.includes('/status?'))
      return json({
        sha: commit,
        total_count: 1,
        statuses: [{ context: 'lint', state: 'success' }],
      });
    if (url.includes('/check-runs?'))
      return json({
        total_count: 2,
        check_runs: [
          {
            name: 'build',
            head_sha: commit,
            app: { id: 42 },
            status: 'completed',
            conclusion: 'success',
          },
          {
            name: 'lint',
            head_sha: commit,
            app: { id: 99 },
            status: 'completed',
            conclusion: 'success',
          },
        ],
      });
    throw Error('Unexpected URL');
  });
  const result = await reader.protection('main');
  assert.equal(result.observed.length, 2);
  assert.deepEqual(result.observed[0].sources, ['classic', 'ruleset']);
  assert.equal(result.observed[0].status, 'success');
  assert.equal(result.observed[1].status, 'missing');
  assert.equal(result.requiredChecksStatus, 'unknown');
});
test('missing protection visibility never produces a passed result', async () => {
  const reader = githubEvidence(repo, 'test-token', async (url) => {
    if (url.endsWith('/branches/main'))
      return json({ name: 'main', commit: { sha: commit }, protected: true });
    if (url.endsWith('/branches/main/protection')) return new Response(null, { status: 404 });
    if (url.endsWith('/rules/branches/main')) return json([]);
    if (url.includes('/status?')) return json({ sha: commit, total_count: 0, statuses: [] });
    if (url.includes('/check-runs?')) return json({ total_count: 0, check_runs: [] });
    throw Error('Unexpected URL');
  });
  const result = await reader.protection('main');
  assert.equal(result.completePolicy, false);
  assert.equal(result.requiredChecksStatus, 'unknown');
});
