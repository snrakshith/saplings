export type JourneyScope = {
  project: string;
  application: string;
  tenant: string;
  release: string;
  environment: string;
};
export type RuntimeObservation = JourneyScope & {
  authenticated: true;
  status: 'healthy' | 'unhealthy';
  mode: 'mock' | 'live';
  observedAt: number;
  receipt: string;
};
export type DirectDependency = { name: string; kind: string; range: string; manifests: string[] };
export type ReviewedPlan = {
  files: { path: string; content: string }[];
  commands?: string[];
  notes?: string[];
};
export type JourneyMetric = { stage: string; outcome: string; durationMs: number; attempt: number };

export function runtimeObservation(
  value: RuntimeObservation,
  scope: JourneyScope,
  now: number,
): RuntimeObservation {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Invalid runtime evidence');
  if (
    value.project !== scope.project ||
    value.application !== scope.application ||
    value.tenant !== scope.tenant ||
    value.release !== scope.release ||
    value.environment !== scope.environment ||
    value.authenticated !== true ||
    !['healthy', 'unhealthy'].includes(value.status) ||
    !['mock', 'live'].includes(value.mode) ||
    !Number.isSafeInteger(value.observedAt) ||
    value.observedAt < 0 ||
    value.observedAt > now ||
    now - value.observedAt >= 300000 ||
    typeof value.receipt !== 'string' ||
    !/^[A-Za-z0-9_.:-]{1,128}$/.test(value.receipt)
  )
    throw Error('Invalid runtime evidence');
  return {
    project: scope.project,
    application: scope.application,
    tenant: scope.tenant,
    release: scope.release,
    environment: scope.environment,
    authenticated: true,
    status: value.status,
    mode: value.mode,
    observedAt: value.observedAt,
    receipt: value.receipt,
  };
}

export function healthView(
  observation: RuntimeObservation | null | undefined,
  scope: JourneyScope,
  now: number,
  maxAge = 300000,
) {
  if (
    !observation ||
    observation.project !== scope.project ||
    observation.application !== scope.application ||
    observation.tenant !== scope.tenant ||
    observation.release !== scope.release ||
    observation.environment !== scope.environment ||
    observation.authenticated !== true ||
    !Number.isSafeInteger(observation.observedAt) ||
    observation.observedAt > now ||
    now - observation.observedAt >= maxAge
  )
    return {
      status: 'unknown',
      observedAt: observation?.observedAt ?? null,
      reason: 'Missing, stale or scope-mismatched authenticated evidence',
    };
  return {
    status: observation.status,
    observedAt: observation.observedAt,
    mode: observation.mode,
    receipt: observation.receipt,
  };
}

export function handoff(plan: ReviewedPlan) {
  if (!plan || !Array.isArray(plan.files)) throw Error('Invalid reviewed plan');
  const commands = Array.isArray(plan.commands)
    ? plan.commands
        .filter((c) => typeof c === 'string')
        .slice(0, 40)
        .map((c) => c.slice(0, 500))
    : [];
  const dependencies = new Map<string, DirectDependency>();
  for (const file of plan.files) {
    if (
      !file ||
      typeof file.path !== 'string' ||
      typeof file.content !== 'string' ||
      !/(^|\/)package\.json$/.test(file.path)
    )
      continue;
    const manifest = JSON.parse(file.content);
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest))
      throw Error('Invalid package manifest');
    for (const field of [
      'dependencies',
      'devDependencies',
      'peerDependencies',
      'optionalDependencies',
    ]) {
      const values = manifest[field];
      if (!values || typeof values !== 'object' || Array.isArray(values)) continue;
      for (const [name, range] of Object.entries(values)) {
        if (typeof range !== 'string') continue;
        const k = JSON.stringify([name, field, range]);
        const entry = dependencies.get(k) ?? { name, kind: field, range, manifests: [] };
        if (!entry.manifests.includes(file.path)) entry.manifests.push(file.path);
        dependencies.set(k, entry);
      }
    }
  }
  return {
    commands,
    dependencies: [...dependencies.values()].sort(
      (a, b) =>
        a.name.localeCompare(b.name) ||
        a.kind.localeCompare(b.kind) ||
        a.range.localeCompare(b.range),
    ),
    readmes: plan.files
      .filter((f) => typeof f?.path === 'string' && /(^|\/)README(?:\.[a-z0-9]+)?$/i.test(f.path))
      .map((f) => f.path),
  };
}

export function stageMetric(
  stage: string,
  outcome: string,
  startedAt: number,
  finishedAt: number,
  attempt: number,
): JourneyMetric {
  if (
    !['review', 'provision', 'deploy', 'connect'].includes(stage) ||
    !['complete', 'retryable', 'permanent', 'unknown'].includes(outcome) ||
    !Number.isSafeInteger(startedAt) ||
    !Number.isSafeInteger(finishedAt) ||
    !Number.isSafeInteger(attempt) ||
    attempt < 1
  )
    throw Error('Invalid stage metric');
  return { stage, outcome, durationMs: Math.max(0, finishedAt - startedAt), attempt };
}
