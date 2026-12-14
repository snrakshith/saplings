/** Canonical projection of signed structured measurements. No provider calls. */
type Metric =
  | 'tests.passRate'
  | 'tests.failed'
  | 'tests.skipped'
  | 'accessibility.automated'
  | 'accessibility.manual'
  | 'dependencies.freshness';
type Projection = {
  metric: Metric;
  value: number;
  unit: '%' | 'count';
  details: Record<string, unknown>;
  unavailable?: true;
};
function exact(value: unknown, fields: string[]): Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length !== fields.length ||
    fields.some((field) => !Object.hasOwn(value, field))
  )
    throw Error('Invalid scorecard measurement.');
  return value as Record<string, unknown>;
}
function count(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 1000000)
    throw Error('Invalid scorecard count.');
  return value;
}
const version = (v: unknown): string => {
  if (typeof v !== 'string' || !/^[0-9][0-9A-Za-z.+-]{0,63}$/.test(v))
    throw Error('Invalid dependency version.');
  return v;
};
export function projectScorecardMeasurements(kind: unknown, data: unknown): Projection[] | null {
  const result: Projection[] = [];
  const add = (
    metric: Metric,
    value: number,
    details: Record<string, unknown>,
    unavailable = false,
    unit: '%' | 'count' = '%',
  ) =>
    result.push({
      metric,
      value,
      unit,
      details,
      ...(unavailable ? { unavailable: true as const } : {}),
    });
  if (kind === 'tests') {
    const d = exact(data, ['passed', 'failed', 'skipped']);
    const passed = count(d.passed),
      failed = count(d.failed),
      skipped = count(d.skipped),
      details = { passed, failed, skipped };
    add(
      'tests.passRate',
      passed + failed ? (100 * passed) / (passed + failed) : 0,
      details,
      passed + failed === 0,
    );
    add('tests.failed', failed, details, false, 'count');
    add('tests.skipped', skipped, details, false, 'count');
  } else if (kind === 'accessibility') {
    const d = exact(data, [
      'automatedPassed',
      'automatedFailed',
      'manualPassed',
      'manualFailed',
      'manualEvidenceDigest',
    ]);
    const ap = count(d.automatedPassed),
      af = count(d.automatedFailed),
      mp = count(d.manualPassed),
      mf = count(d.manualFailed);
    const digest = d.manualEvidenceDigest;
    if (digest !== null && (typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)))
      throw Error('Invalid manual evidence digest.');
    add(
      'accessibility.automated',
      ap + af ? (100 * ap) / (ap + af) : 0,
      { passed: ap, failed: af },
      ap + af === 0,
    );
    add(
      'accessibility.manual',
      mp + mf ? (100 * mp) / (mp + mf) : 0,
      { passed: mp, failed: mf, manualEvidenceDigest: digest },
      mp + mf === 0 || digest === null,
    );
  } else if (kind === 'dependencies') {
    const d = exact(data, ['entries']);
    if (!Array.isArray(d.entries) || d.entries.length > 500)
      throw Error('Invalid dependency inventory.');
    const entries = d.entries.map((raw) => {
      const e = exact(raw, ['name', 'installed', 'latest']);
      if (
        typeof e.name !== 'string' ||
        e.name.length > 214 ||
        !/^(?:@[a-z0-9_.-]{1,100}\/)?[a-z0-9_.-]{1,100}$/.test(e.name)
      )
        throw Error('Invalid dependency name.');
      return {
        name: e.name,
        installed: version(e.installed),
        latest: e.latest === null ? null : version(e.latest),
      };
    });
    if (new Set(entries.map((e) => e.name)).size !== entries.length)
      throw Error('Duplicate dependency.');
    const unknown = entries.filter((e) => e.latest === null).length,
      fresh = entries.filter((e) => e.installed === e.latest).length;
    add(
      'dependencies.freshness',
      entries.length ? (100 * fresh) / entries.length : 0,
      { fresh, unknown, entries },
      !entries.length || unknown > 0,
    );
  } else return null;
  return result;
}
