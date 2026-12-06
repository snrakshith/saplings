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
  const root = 'https://api.github.com/repos/' + repository + '/actions/runs/';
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
  return async (run: unknown, commit: unknown) => {
    if (
      typeof run !== 'string' ||
      !/^[1-9][0-9]{0,15}$/.test(run) ||
      !Number.isSafeInteger(Number(run)) ||
      typeof commit !== 'string' ||
      !/^[a-f0-9]{40}$/.test(commit)
    )
      throw new InputError('Provide an exact run ID and commit SHA.');
    try {
      const details = await get(run);
      if (
        String(details.id) !== run ||
        details.head_sha !== commit ||
        record(details.repository).full_name !== repository
      )
        throw new InputError('Run does not match the configured repository and commit.', 409);
      if (!Number.isSafeInteger(details.run_attempt) || Number(details.run_attempt) < 1)
        throw Error('Missing run attempt');
      const attempt = Number(details.run_attempt);
      const jobsResponse = await get(run + '/attempts/' + attempt + '/jobs?per_page=100');
      if (
        !Array.isArray(jobsResponse.jobs) ||
        jobsResponse.jobs.length > 100 ||
        jobsResponse.total_count !== jobsResponse.jobs.length
      )
        throw Error('Unbounded job inventory');
      const jobs = jobsResponse.jobs.map(record).map((job) => {
        if (
          String(job.run_id) !== run ||
          job.run_attempt !== attempt ||
          typeof job.name !== 'string' ||
          !Array.isArray(job.steps) ||
          job.steps.length > 100
        )
          throw Error('Invalid job provenance');
        const status = String(job.status).slice(0, 50);
        const conclusion = job.conclusion === null ? null : String(job.conclusion).slice(0, 50);
        const elapsed = Date.parse(String(job.completed_at)) - Date.parse(String(job.started_at));
        return {
          name: job.name.slice(0, 160),
          status,
          conclusion,
          durationMs: Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : null,
          failedSteps: job.steps
            .map(record)
            .filter((step) => step.conclusion === 'failure')
            .map((step) => String(step.name).slice(0, 160)),
        };
      });
      let artifactInventoryStatus:'available'|'unavailable'='available';
      const response=await get(run + '/artifacts?per_page=100').catch(()=>{artifactInventoryStatus='unavailable';return {artifacts:[],total_count:0} as Row;});
      if (
        !Array.isArray(response.artifacts) ||
        response.artifacts.length > 100 ||
        typeof response.total_count !== 'number' ||
        response.total_count > 100
      )
        throw Error('Unbounded artifact inventory');
      const artifacts = response.artifacts
        .map(record)
        .filter((item) => typeof item.name === 'string' && (names.has(item.name)||item.name==='console-evidence-recovery-'+run+'-'+attempt+'-'+commit.slice(0,12)))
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
        status: String(details.status).slice(0, 50),
        conclusion: details.conclusion === null ? null : String(details.conclusion).slice(0, 50),
        attempt: Number.isSafeInteger(details.run_attempt) ? details.run_attempt : null,
        artifacts,
        artifactInventoryStatus,
        jobs,
        verifiedSource: 'github-api',
        artifactContentsVerified: false,
      };
    } catch (error) {
      if (error instanceof InputError) throw error;
      throw new InputError('Configured GitHub evidence is unavailable.', 502);
    }
  };
}
