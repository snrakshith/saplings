import { InputError } from './input.js';

const names = new Set([
  'console-evidence-manifest',
  'vitest-coverage',
  'scanner-sarif',
  'release-preflight',
  'sapling-quality-pr',
  'console-browser-acceptance',
  'codeql-evidence',
  'local-load-evidence',
]);
type Row = Record<string, unknown>;
const states = new Set(['queued','in_progress','completed','requested','waiting','pending','success','failure','cancelled','skipped','neutral','timed_out','action_required','stale','startup_failure']);
const safeState = (value: unknown) => typeof value === 'string' && states.has(value) ? value : 'unknown';
export function retryEligibility(status: unknown, conclusion: unknown, attempt: number) {
  const eligible = status === 'completed' && ['failure','timed_out','cancelled'].includes(String(conclusion)) && attempt < 10;
  return { eligible, advisoryOnly: true, reason: eligible ? 'Completed unsuccessful attempt; provider permissions and retention still apply.' : 'No supported retry candidate.' };
}
const sha = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const id = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

const record = (value: unknown): Row => {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Invalid GitHub response');
  return value as Row;
};

/** Host-configured repository only. Never forwards caller URLs or exposes the server credential. */
export function githubEvidence(repository: string, token: string, send: typeof fetch = fetch) {
  if (
    !/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(repository) ||
    repository.split('/').some((part) => part === '.' || part === '..') ||
    !token ||
    /\s/.test(token)
  )
    throw Error('Invalid GitHub evidence configuration.');
  const root = 'https://api.github.com/repos/' + repository + '/';
  async function get(path: string) {
    const response = await send(root + path, {
      headers: {
        authorization: 'Bearer ' + token,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw Error('GitHub evidence unavailable');
    }
    const reader = response.body.getReader();
    let size = 0;
    const chunks: Uint8Array[] = [];
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > 1024 * 1024) {
          await reader.cancel();
          throw Error('Oversized evidence response');
        }
        chunks.push(part.value);
      }
      return record(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    } finally {
      reader.releaseLock();
    }
  }
  const inventory = async (run: unknown, commit: unknown) => {
    if (
      typeof run !== 'string' ||
      !/^[1-9][0-9]{0,15}$/.test(run) ||
      !Number.isSafeInteger(Number(run)) ||
      typeof commit !== 'string' ||
      !/^[a-f0-9]{40}$/.test(commit)
    )
      throw new InputError('Provide an exact run ID and commit SHA.');
    try {
      const details = await get('actions/runs/' + run);
      if (
        String(details.id) !== run ||
        details.head_sha !== commit ||
        record(details.repository).full_name !== repository
      )
        throw new InputError('Run does not match the configured repository and commit.', 409);
      if (!Number.isSafeInteger(details.run_attempt) || Number(details.run_attempt) < 1)
        throw Error('Missing run attempt');
      const attempt = Number(details.run_attempt);
      const jobsResponse = await get('actions/runs/' + run + '/attempts/' + attempt + '/jobs?per_page=100');
      if (
        !Array.isArray(jobsResponse.jobs) ||
        jobsResponse.jobs.length > 100 ||
        jobsResponse.total_count !== jobsResponse.jobs.length
      )
        throw Error('Unbounded job inventory');
      const jobs = jobsResponse.jobs.map(record).map((job, index) => {
        if (
          String(job.run_id) !== run ||
          job.run_attempt !== attempt ||
          typeof job.name !== 'string' ||
          !Array.isArray(job.steps) ||
          job.steps.length > 100
        )
          throw Error('Invalid job provenance');
        const status = safeState(job.status);
        const conclusion = job.conclusion === null ? null : safeState(job.conclusion);
        const elapsed = Date.parse(String(job.completed_at)) - Date.parse(String(job.started_at));
        return {
          name: 'Job ' + (index + 1),
          status,
          conclusion,
          durationMs: Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : null,
          failedSteps: job.steps
            .map((step, position) => ({ step: record(step), position }))
            .filter(({ step }) => step.conclusion === 'failure')
            .map(({ position }) => 'Step ' + (position + 1)),
        };
      });
      const response = await get('actions/runs/' + run + '/artifacts?per_page=100');
      if (
        !Array.isArray(response.artifacts) ||
        response.artifacts.length > 100 ||
        typeof response.total_count !== 'number' ||
        response.total_count > 100
      )
        throw Error('Unbounded artifact inventory');
      const artifacts = response.artifacts
        .map(record)
        .filter((item) => typeof item.name === 'string' && names.has(item.name))
        .map((item) => ({
          name: item.name,
          id: Number.isSafeInteger(item.id) ? item.id : null,
          sizeBytes:
            Number.isSafeInteger(item.size_in_bytes) && Number(item.size_in_bytes) >= 0
              ? item.size_in_bytes
              : null,
          digest:
            typeof item.digest === 'string' && /^sha256:[a-f0-9]{64}$/.test(item.digest)
              ? item.digest
              : null,
          expired: item.expired !== false,
        }));
      return {
        repository,
        run,
        commit,
        status: safeState(details.status),
        conclusion: details.conclusion === null ? null : safeState(details.conclusion),
        attempt: Number.isSafeInteger(details.run_attempt) ? details.run_attempt : null,
        artifacts,
        jobs,
        verifiedSource: 'github-api',
        artifactContentsVerified: false,
        retryEligibility: retryEligibility(details.status, details.conclusion, attempt),
      };
    } catch (error) {
      if (error instanceof InputError) throw error;
      throw new InputError('Configured GitHub evidence is unavailable.', 502);
    }
  };
  async function history(page: unknown) {
    const number = page === undefined ? 1 : typeof page === 'string' && /^(?:[1-9]|10)$/.test(page) ? Number(page) : 0;
    if (!number) throw new InputError('Invalid run history page.');
    try {
      const result = await get('actions/runs?per_page=20&page=' + number);
      if (!Array.isArray(result.workflow_runs) || result.workflow_runs.length > 20) throw Error('Invalid runs');
      const items = result.workflow_runs.map(record).map(row => {
        if (!id(row.id) || !sha(row.head_sha) || record(row.repository).full_name !== repository) throw Error('Invalid run provenance');
        return { run: String(row.id), commit: row.head_sha, status: safeState(row.status), conclusion: safeState(row.conclusion), attempt: id(row.run_attempt) ? row.run_attempt : null };
      });
      return { repository, items, next: number < 10 && items.length === 20 ? number + 1 : null };
    } catch { throw new InputError('Configured GitHub run history is unavailable.', 502); }
  }
  async function protection(branch: unknown) {
    if (typeof branch !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/.test(branch) || branch.includes('..')) throw new InputError('Invalid branch name.');
    try {
      const info = await get('branches/' + encodeURIComponent(branch));
      const commit = record(info.commit).sha;
      if (info.name !== branch || !sha(commit)) throw Error('Invalid branch response');
      const policy = record(info.protection);
      const required = record(policy.required_status_checks);
      if (!Array.isArray(required.contexts) || required.contexts.length > 100 || required.contexts.some(x => typeof x !== 'string' || x.length > 200)) throw Error('Unknown protection policy');
      // Context labels are not returned: workflow names can contain sensitive values.
      const status = await get('commits/' + commit + '/status?per_page=100');
      const checks = await get('commits/' + commit + '/check-runs?per_page=100');
      if (status.sha !== commit || !Array.isArray(status.statuses) || status.statuses.length > 100 || status.total_count !== status.statuses.length || !Array.isArray(checks.check_runs) || checks.total_count !== checks.check_runs.length || checks.check_runs.length > 100) throw Error('Incomplete observed checks');
      const observed = required.contexts.map((context, index) => {
        const statuses = (status.statuses as unknown[]).map(record).filter(row => row.context === context);
        const runs = (checks.check_runs as unknown[]).map(record).filter(row => row.name === context && row.head_sha === commit);
        return { check: index + 1, status: statuses.length + runs.length === 1 ? safeState(statuses[0]?.state ?? runs[0]?.conclusion) : 'unknown' };
      });
      return { repository, branch, commit, protected: info.protected === true, observed, advisoryOnly: true, completePolicy: false };
    } catch { throw new InputError('Branch-protection evidence is unavailable or incomplete.', 502); }
  }
  return Object.assign(inventory, { history, protection });
}
