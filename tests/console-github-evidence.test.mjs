import assert from 'node:assert/strict';
import { test } from 'vitest';
import { githubEvidence } from '../platforms/podium/src/server/github-evidence.ts';

test('authenticated GitHub inventory binds exact run and commit, and projects only allowlisted artifacts', async () => {
  const commit = 'a'.repeat(40);
  const repository = 'owner/repo';
  let calls = 0;
  const fetch = async (url, options) => {
    calls++;
    assert.ok(url.startsWith('https://api.github.com/repos/owner/repo/actions/runs/123'));
    assert.equal(options.redirect, 'error');
    return Response.json(
      url.includes('/jobs')
        ? {
            total_count: 1,
            jobs: [
              {
                run_id: 123,
                run_attempt: 1,
                head_sha: commit,
                name: 'build',
                status: 'completed',
                conclusion: 'failure',
                started_at: '2026-12-05T00:00:00Z',
                completed_at: '2026-12-05T00:00:02Z',
                steps: [{ name: 'test', conclusion: 'failure', private: 'secret-fixture' }],
              },
            ],
          }
        : url.includes('/artifacts')
          ? {
              total_count: 2,
              artifacts: [
                {
                  name: 'vitest-coverage',
                  id: 1,
                  size_in_bytes: 123,
                  digest: 'sha256:' + 'b'.repeat(64),
                  expired: false,
                  private: 'secret-fixture',
                },
                { name: 'unapproved', id: 2 },
              ],
            }
          : {
              id: 123,
              head_sha: commit,
              repository: { full_name: repository },
              status: 'completed',
              conclusion: 'success',
              run_attempt: 1,
            },
    );
  };
  const read = githubEvidence(repository, 'fixture-credential', fetch);
  const result = await read('123', commit, '1');
  assert.equal(result.artifacts.length, 1);
  assert.equal(result.jobs[0].durationMs, 2000);
  assert.deepEqual(result.jobs[0].failedSteps, ['Step 1']);
  assert.equal(result.artifactAttemptVerified, false);
  assert.equal(result.artifactContentsVerified, false);
  assert.equal(JSON.stringify(result).includes('secret-fixture'), false);
  await assert.rejects(() => read('123', 'c'.repeat(40), '1'), /does not match/);
  await assert.rejects(() => read('../bad', commit, '1'), /exact run/);
  await assert.rejects(() => read('123', commit, '2'), /does not match/);
  await assert.rejects(() => read('123', commit, '0'), /exact run/);
  assert.equal(calls, 5);
});

test('artifact inventory fails closed on incomplete or invalid counts and mismatched attempts', async () => {
  const commit = 'a'.repeat(40);
  const repository = 'owner/repo';
  const fixture =
    (artifacts, jobAttempt = 2) =>
    async (url) =>
      Response.json(
        url.includes('/jobs')
          ? {
              total_count: 1,
              jobs: [
                {
                  run_id: 123,
                  run_attempt: jobAttempt,
                  head_sha: commit,
                  name: 'build',
                  steps: [],
                },
              ],
            }
          : url.includes('/artifacts')
            ? artifacts
            : {
                id: 123,
                head_sha: commit,
                repository: { full_name: repository },
                run_attempt: 2,
              },
      );
  for (const total_count of [0, 2, -1, 1.5, '1', null]) {
    const read = githubEvidence(
      repository,
      'fixture-credential',
      fixture({ total_count, artifacts: [{ name: 'vitest-coverage' }] }),
    );
    await assert.rejects(() => read('123', commit, '2'), /evidence is unavailable/);
  }
  const wrongAttempt = githubEvidence(
    repository,
    'fixture-credential',
    fixture({ total_count: 0, artifacts: [] }, 1),
  );
  await assert.rejects(() => wrongAttempt('123', commit, '2'), /evidence is unavailable/);
  const empty = githubEvidence(
    repository,
    'fixture-credential',
    fixture({ total_count: 0, artifacts: [] }),
  );
  const result = await empty('123', commit, '2');
  assert.deepEqual(result.artifacts, []);
  assert.equal(result.attempt, 2);
  assert.equal(result.artifactAttemptVerified, false);
});

test('evidence rejects a foreign artifact origin even with matching run and job details', async () => {
  const commit = 'a'.repeat(40);
  const read = githubEvidence('owner/repo', 'fixture-credential', async (url) => {
    if (url.includes('/jobs')) {
      assert.ok(url.includes('/attempts/3/jobs'));
      return Response.json({
        total_count: 1,
        jobs: [{ run_id: 123, run_attempt: 3, head_sha: commit, name: 'build', steps: [] }],
      });
    }
    if (url.includes('/artifacts'))
      return Response.json({
        total_count: 1,
        artifacts: [{ name: 'vitest-coverage', workflow_run: { id: 456, head_sha: commit } }],
      });
    assert.ok(url.endsWith('/attempts/3'));
    return Response.json({
      id: 123,
      head_sha: commit,
      repository: { full_name: 'owner/repo' },
      run_attempt: 3,
    });
  });
  await assert.rejects(() => read('123', commit, '3'), /evidence is unavailable/);
});

test('batch29: artifact inventory failure preserves exact-attempt job status and explicit retry recovers inventory', async () => {
  const commit = 'a'.repeat(40);
  let unavailable = true;
  const send = async (url) => {
    if (url.includes('/artifacts'))
      return unavailable
        ? new Response(null, { status: 503 })
        : Response.json({ total_count: 0, artifacts: [] });
    if (url.includes('/jobs'))
      return Response.json({
        total_count: 1,
        jobs: [
          {
            run_id: 123,
            run_attempt: 1,
            head_sha: commit,
            name: 'gate',
            status: 'completed',
            conclusion: 'failure',
            steps: [],
          },
        ],
      });
    return Response.json({
      id: 123,
      head_sha: commit,
      repository: { full_name: 'owner/repo' },
      status: 'completed',
      conclusion: 'failure',
      run_attempt: 1,
    });
  };
  const read = githubEvidence('owner/repo', 'fixture-credential', send);
  const initial = await read('123', commit, '1');
  assert.equal(initial.artifactInventoryStatus, 'unavailable');
  assert.equal(initial.jobs[0].conclusion, 'failure');
  assert.equal(initial.conclusion, 'failure');
  unavailable = false;
  const recovered = await read('123', commit, '1');
  assert.equal(recovered.artifactInventoryStatus, 'available');
  assert.equal(recovered.conclusion, 'failure');
});
