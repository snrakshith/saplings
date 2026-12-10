import { createHash } from 'node:crypto';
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
const states = new Set([
  'queued',
  'in_progress',
  'completed',
  'requested',
  'waiting',
  'pending',
  'success',
  'failure',
  'cancelled',
  'skipped',
  'neutral',
  'timed_out',
  'action_required',
  'stale',
  'startup_failure',
]);
const safeState = (value: unknown) =>
  typeof value === 'string' && states.has(value) ? value : 'unknown';
export function retryEligibility(status: unknown, conclusion: unknown, attempt: number) {
  const eligible =
    status === 'completed' &&
    ['failure', 'timed_out', 'cancelled'].includes(String(conclusion)) &&
    attempt < 10;
  return {
    eligible,
    advisoryOnly: true,
    reason: eligible
      ? 'Completed unsuccessful attempt; provider permissions and retention still apply.'
      : 'No supported retry candidate.',
  };
}
const sha = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const id = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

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
  async function read(path: string, allowMissing = false): Promise<unknown> {
    const response = await send(root + path, {
      headers: {
        authorization: 'Bearer ' + token,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (allowMissing && response.status === 404) {
      await response.body?.cancel();
      return null;
    }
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
      return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
    } finally {
      reader.releaseLock();
    }
  }
  async function get(path: string) {
    return record(await read(path));
  }
  const inventory = async (run: unknown, commit: unknown, requestedAttempt: unknown) => {
    if (
      typeof run !== 'string' ||
      !/^[1-9][0-9]{0,15}$/.test(run) ||
      !Number.isSafeInteger(Number(run)) ||
      typeof commit !== 'string' ||
      !/^[a-f0-9]{40}$/.test(commit) ||
      typeof requestedAttempt !== 'string' ||
      !/^[1-9][0-9]{0,7}$/.test(requestedAttempt)
    )
      throw new InputError('Provide an exact run ID, commit SHA and attempt.');
    try {
      const attempt = Number(requestedAttempt);
      const details = await get('actions/runs/' + run + '/attempts/' + attempt);
      if (
        String(details.id) !== run ||
        details.head_sha !== commit ||
        details.run_attempt !== attempt ||
        record(details.repository).full_name !== repository
      )
        throw new InputError(
          'Run does not match the configured repository, commit and attempt.',
          409,
        );
      const jobsResponse = await get(
        'actions/runs/' + run + '/attempts/' + attempt + '/jobs?per_page=100',
      );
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
          job.head_sha !== commit ||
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
      let artifactInventoryStatus: 'available' | 'unavailable' = 'available';
      const response = await get('actions/runs/' + run + '/artifacts?per_page=100').catch(() => {
        artifactInventoryStatus = 'unavailable';
        return { artifacts: [], total_count: 0 } as Row;
      });
      if (
        !Array.isArray(response.artifacts) ||
        response.artifacts.length > 100 ||
        typeof response.total_count !== 'number' ||
        response.total_count !== response.artifacts.length
      )
        throw Error('Unbounded artifact inventory');
      const artifacts = response.artifacts
        .map(record)
        .filter(
          (item) =>
            typeof item.name === 'string' &&
            (names.has(item.name) ||
              item.name ===
                'console-evidence-recovery-' + run + '-' + attempt + '-' + commit.slice(0, 12)),
        )
        .map((item) => {
          if (item.workflow_run !== undefined && item.workflow_run !== null) {
            const origin = record(item.workflow_run);
            if (String(origin.id) !== run || origin.head_sha !== commit)
              throw Error('Invalid artifact run provenance');
          }
          return item;
        })
        .map((item) => ({
          name: item.name,
          id: id(item.id) ? item.id : null,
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
        artifactInventoryStatus,
        jobs,
        verifiedSource: 'github-api',
        // GitHub's artifact listing is run-scoped, not attempt-scoped.
        artifactAttemptVerified: false,
        artifactContentsVerified: false,
        retryEligibility: retryEligibility(details.status, details.conclusion, attempt),
      };
    } catch (error) {
      if (error instanceof InputError) throw error;
      throw new InputError('Configured GitHub evidence is unavailable.', 502);
    }
  };
  async function history(page: unknown) {
    const number =
      page === undefined
        ? 1
        : typeof page === 'string' && /^(?:[1-9]|10)$/.test(page)
          ? Number(page)
          : 0;
    if (!number) throw new InputError('Invalid run history page.');
    try {
      const result = await get('actions/runs?per_page=20&page=' + number);
      if (!Array.isArray(result.workflow_runs) || result.workflow_runs.length > 20)
        throw Error('Invalid runs');
      const items = result.workflow_runs.map(record).map((row) => {
        if (!id(row.id) || !sha(row.head_sha) || record(row.repository).full_name !== repository)
          throw Error('Invalid run provenance');
        return {
          run: String(row.id),
          commit: row.head_sha,
          status: safeState(row.status),
          conclusion: safeState(row.conclusion),
          attempt: id(row.run_attempt) ? row.run_attempt : null,
        };
      });
      return { repository, items, next: number < 10 && items.length === 20 ? number + 1 : null };
    } catch {
      throw new InputError('Configured GitHub run history is unavailable.', 502);
    }
  }
  async function protection(branch: unknown) {
    if (
      typeof branch !== 'string' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9_.\/-]{0,99}$/.test(branch) ||
      branch.includes('..') ||
      branch.split('/').some((part) => !part || part === '.' || part.endsWith('.lock'))
    )
      throw new InputError('Invalid branch name.');
    try {
      const name = encodeURIComponent(branch);
      const info = await get('branches/' + name);
      const commit = record(info.commit).sha;
      if (info.name !== branch || !sha(commit) || typeof info.protected !== 'boolean')
        throw Error('Invalid branch response');
      const [classicRaw, rulesRaw, status, checks] = await Promise.all([
        read('branches/' + name + '/protection', true),
        read('rules/branches/' + name),
        get('commits/' + commit + '/status?per_page=100'),
        get('commits/' + commit + '/check-runs?per_page=100&filter=latest'),
      ]);
      if (
        !Array.isArray(rulesRaw) ||
        rulesRaw.length > 100 ||
        status.sha !== commit ||
        !Array.isArray(status.statuses) ||
        status.statuses.length > 100 ||
        status.total_count !== status.statuses.length ||
        !Array.isArray(checks.check_runs) ||
        checks.check_runs.length > 100 ||
        checks.total_count !== checks.check_runs.length
      )
        throw Error('Incomplete required-check evidence');
      type Requirement = { context: string; appId: number | null; sources: Set<string> };
      const requirements = new Map<string, Requirement>();
      function add(context: unknown, app: unknown, source: string) {
        if (
          typeof context !== 'string' ||
          !context.length ||
          context.length > 200 ||
          !(app === null || app === undefined || app === -1 || id(app))
        )
          throw Error('Invalid check requirement');
        const appId = id(app) ? app : null;
        const key = JSON.stringify([context, appId]);
        const existing = requirements.get(key) ?? { context, appId, sources: new Set<string>() };
        existing.sources.add(source);
        requirements.set(key, existing);
        if (requirements.size > 100) throw Error('Too many required checks');
      }
      if (classicRaw !== null) {
        const classic = record(classicRaw);
        if (classic.required_status_checks != null) {
          const required = record(classic.required_status_checks);
          if (
            !Array.isArray(required.contexts) ||
            required.contexts.length > 100 ||
            !Array.isArray(required.checks) ||
            required.checks.length > 100
          )
            throw Error('Invalid classic protection checks');
          const specific = new Set<string>();
          for (const raw of required.checks) {
            const row = record(raw);
            add(row.context, row.app_id, 'classic');
            specific.add(String(row.context));
          }
          for (const context of required.contexts)
            if (!specific.has(String(context))) add(context, null, 'classic');
        }
      }
      let rulesetCount = 0;
      let unmodeledWorkflowRules = 0;
      for (const raw of rulesRaw) {
        const rule = record(raw);
        if (rule.type === 'workflows') {
          unmodeledWorkflowRules++;
          continue;
        }
        if (rule.type !== 'required_status_checks') continue;
        rulesetCount++;
        const parameters = record(rule.parameters);
        if (
          !Array.isArray(parameters.required_status_checks) ||
          parameters.required_status_checks.length > 100
        )
          throw Error('Invalid ruleset checks');
        for (const rawCheck of parameters.required_status_checks) {
          const check = record(rawCheck);
          add(check.context, check.integration_id, 'ruleset');
        }
      }
      const statuses = status.statuses.map(record);
      const runs = checks.check_runs.map(record);
      const observed = [...requirements.values()].map((requirement, index) => {
        const contexts = statuses.filter((row) => row.context === requirement.context);
        const matchingRuns = runs.filter(
          (row) => row.name === requirement.context && row.head_sha === commit,
        );
        const eligibleRuns = matchingRuns.filter(
          (row) =>
            requirement.appId === null || (row.app && record(row.app).id === requirement.appId),
        );
        const candidates = eligibleRuns.map((row) =>
          row.status === 'completed' ? safeState(row.conclusion) : safeState(row.status),
        );
        if (requirement.appId === null)
          candidates.push(...contexts.map((row) => safeState(row.state)));
        // Multiple conflicting observations are not proof. App-pinned requirements never accept commit status alone.
        const state =
          candidates.length === 0 ? 'missing' : candidates.length === 1 ? candidates[0] : 'unknown';
        return {
          check: index + 1,
          contextDigest: createHash('sha256').update(requirement.context).digest('hex'),
          appId: requirement.appId,
          sources: [...requirement.sources],
          status: state,
        };
      });
      const classicVisibility =
        classicRaw === null ? (info.protected ? 'unknown' : 'not-present') : 'observed';
      const completePolicy = classicVisibility !== 'unknown' && unmodeledWorkflowRules === 0;
      const current = await get('branches/' + name);
      if (record(current.commit).sha !== commit || current.name !== branch)
        throw Error('Branch head changed during evidence collection');
      return {
        repository,
        branch,
        commit,
        protected: info.protected,
        observed,
        rulesetCount,
        unmodeledWorkflowRules,
        classicVisibility,
        advisoryOnly: true,
        completePolicy,
        requiredChecksStatus:
          !completePolicy ||
          !observed.length ||
          observed.some((row) => ['unknown', 'missing'].includes(row.status))
            ? 'unknown'
            : observed.every((row) => ['success', 'neutral', 'skipped'].includes(row.status))
              ? 'passed'
              : 'not-passed',
      };
    } catch {
      throw new InputError('Branch-protection evidence is unavailable or incomplete.', 502);
    }
  }
  return Object.assign(inventory, { history, protection });
}
