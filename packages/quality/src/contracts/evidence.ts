type RecordValue = Record<string, unknown>;
type EvidenceRow = { name: string; value: string };
export type QualityEvidence = {
  kind: 'coverage' | 'sarif' | 'preflight' | 'manifest' | 'browser' | 'performance';
  rows: EvidenceRow[];
};
function record(value: unknown): RecordValue {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Expected a JSON object.');
  return value as RecordValue;
}
function array(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max)
    throw new Error('Invalid or oversized evidence collection.');
  return value;
}
function count(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new Error('Invalid count.');
  return value;
}
const allowedStatuses = ['blocked', 'ready', 'executed-pass', 'failed', 'operator-required'];

/** Summarize explicit CI artifact formats. Never render raw report messages, URLs or logs. */
export function parseQualityEvidence(text: string): QualityEvidence {
  const maxBytes = 2 * 1024 * 1024;
  if (text.length > maxBytes || new TextEncoder().encode(text).byteLength > maxBytes)
    throw new Error('Evidence exceeds 2 MiB.');
  const input = record(JSON.parse(text));
  if (input.schema === 'saplings-console-acceptance-v1') {
    const names = [
      'developer-customer',
      'browser-identity',
      'starter-operator',
      'generated-application',
      'offline-recovery',
      'mock-payments',
      'platform-failures',
    ];
    if (
      input.commit !== null &&
      (typeof input.commit !== 'string' || !/^[a-f0-9]{40}$/.test(input.commit))
    )
      throw Error('Invalid acceptance checkout commit.');
    const results = array(input.results, names.length).map(record);
    if (
      new Set(results.map((row) => row.name)).size !== results.length ||
      results.some(
        (row) =>
          typeof row.name !== 'string' ||
          !names.includes(row.name) ||
          typeof row.status !== 'string' ||
          !['passed', 'failed'].includes(row.status),
      )
    )
      throw Error('Invalid acceptance suite record.');
    return {
      kind: 'browser',
      rows: [
        { name: 'Checkout commit', value: String(input.commit ?? 'local') },
        ...names.flatMap((name) => {
          const row = results.find((result) => result.name === name);
          return [
            { name, value: row ? String(row.status) : 'not recorded' },
            ...(row ? [{ name: name + ' duration', value: count(row.durationMs) + ' ms' }] : []),
          ];
        }),
      ],
    };
  }
  if (input.environment === 'local-loopback-in-memory') {
    const requests = count(input.requests);
    const expected = count(input.expectedCrossTenantDenials);
    const denials = count(input.crossTenantDenials);
    const errors = count(input.unexpectedErrors);
    if (!requests || expected > requests || denials > requests || errors > requests)
      throw Error('Invalid benchmark counts.');
    const metrics = ['requestsPerSecond', 'p50Ms', 'p95Ms', 'p99Ms', 'eventLoopP95Ms'];
    return {
      kind: 'performance',
      rows: [
        { name: 'Requests', value: String(requests) },
        { name: 'Concurrency', value: String(count(input.concurrency)) },
        { name: 'Cross-tenant denials', value: denials + ' / ' + expected },
        { name: 'Unexpected errors', value: String(errors) },
        ...metrics.map((name) => {
          const value = input[name];
          if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
            throw Error('Invalid performance metric.');
          return { name, value: String(value) };
        }),
      ],
    };
  }
  if (input.schema === 'saplings-ci-evidence-v1') {
    if (
      typeof input.commit !== 'string' ||
      !/^[a-f0-9]{40}$/.test(input.commit) ||
      typeof input.runId !== 'string' ||
      !/^\d{1,24}$/.test(input.runId) ||
      typeof input.attempt !== 'string' ||
      !/^\d{1,8}$/.test(input.attempt)
    )
      throw Error('Invalid evidence manifest identity.');
    const paths = [
      'coverage/coverage-summary.json',
      'scan.sarif',
      'quality-results/evidence/checks/report.json',
    ];
    const artifacts = array(input.artifacts, 3).map(record);
    if (
      artifacts.length !== paths.length ||
      new Set(artifacts.map((item) => item.path)).size !== paths.length
    )
      throw Error('Invalid evidence manifest artifacts.');
    return {
      kind: 'manifest',
      rows: [
        { name: 'Checkout commit', value: input.commit },
        { name: 'CI run', value: input.runId + '/' + input.attempt },
        ...artifacts.map((item) => {
          if (typeof item.path !== 'string' || !paths.includes(item.path))
            throw Error('Unknown artifact.');
          if (item.status === 'missing') return { name: item.path, value: 'missing' };
          if (
            item.status !== 'present' ||
            typeof item.sha256 !== 'string' ||
            !/^[a-f0-9]{64}$/.test(item.sha256)
          )
            throw Error('Invalid artifact digest.');
          return { name: item.path, value: item.sha256 + ' (' + count(item.bytes) + ' bytes)' };
        }),
      ],
    };
  }
  if (Object.hasOwn(input, 'total')) {
    const total = record(input.total);
    const rows = ['lines', 'statements', 'functions', 'branches'].map((name) => {
      const metric = record(total[name]);
      const covered = count(metric.covered);
      const size = count(metric.total);
      if (covered > size) throw new Error('Covered count exceeds total.');
      const percentage = size === 0 ? 'not measured' : ((covered * 100) / size).toFixed(2) + '%';
      return { name, value: covered + ' / ' + size + ' (' + percentage + ')' };
    });
    return { kind: 'coverage', rows };
  }
  if (input.version === '2.1.0' && Object.hasOwn(input, 'runs')) {
    const totals = new Map<string, number>();
    let findings = 0;
    for (const run of array(input.runs, 100)) {
      for (const raw of array(record(run).results ?? [], 20000)) {
        if (++findings > 20000) throw new Error('Too many findings.');
        const result = record(raw);
        const level = ['error', 'warning', 'note', 'none'].includes(String(result.level))
          ? String(result.level)
          : 'unspecified';
        totals.set(level, (totals.get(level) ?? 0) + 1);
      }
    }
    return {
      kind: 'sarif',
      rows: [
        { name: 'Findings', value: String(findings) },
        ...[...totals].sort().map(([name, value]) => ({ name, value: String(value) })),
      ],
    };
  }
  if (['preflight', 'execute'].includes(String(input.mode)) && Object.hasOwn(input, 'results')) {
    const results = array(input.results, 1000);
    const rows = results.map((raw) => {
      const result = record(raw);
      if (
        typeof result.id !== 'string' ||
        !/^[a-z0-9-]{1,128}$/.test(result.id) ||
        !allowedStatuses.includes(String(result.status))
      )
        throw new Error('Invalid release check record.');
      return { name: result.id, value: String(result.status) };
    });
    if (new Set(rows.map((row) => row.name)).size !== rows.length)
      throw new Error('Duplicate release check.');
    return { kind: 'preflight', rows };
  }
  throw new Error('Unsupported evidence format.');
}

/** Compare like formats only. A digest identifies bytes, not CI authenticity. */
export function compareQualityEvidence(previous: QualityEvidence, current: QualityEvidence) {
  if (previous.kind !== current.kind) throw Error('Compare artifacts of the same format.');
  const before = new Map(previous.rows.map((row) => [row.name, row.value]));
  const after = new Map(current.rows.map((row) => [row.name, row.value]));
  return [...new Set([...before.keys(), ...after.keys()])].sort().map((name) => ({
    name,
    before: before.get(name) ?? 'Not recorded',
    after: after.get(name) ?? 'Not recorded',
    changed: before.get(name) !== after.get(name),
  }));
}
