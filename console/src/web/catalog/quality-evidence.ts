type RecordValue = Record<string, unknown>;
type EvidenceRow = { name: string; value: string };
export type QualityEvidence = {
  kind: 'coverage' | 'sarif' | 'preflight';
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
  if (text.length > 2 * 1024 * 1024) throw new Error('Evidence exceeds 2 MiB.');
  const input = record(JSON.parse(text));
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
