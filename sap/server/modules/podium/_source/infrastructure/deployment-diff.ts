type Resource = {
  kind: string;
  metadata: { name: string; namespace: string; labels?: unknown; annotations?: unknown };
  spec?: unknown;
};
type Difference = { path: string; change: 'missing' | 'different' };
/** Compare declared fields only; Kubernetes defaults are allowed.
 * Report fixed desired-field paths, never observed values or raw objects. */
export function declaredResourceDiff(desired: Resource, observed: unknown) {
  if (
    !desired ||
    typeof desired.kind !== 'string' ||
    !desired.metadata?.name ||
    !desired.metadata.namespace
  )
    throw Error('Invalid desired resource');
  if (observed === null)
    return {
      kind: desired.kind,
      name: desired.metadata.name,
      action: 'create' as const,
      fields: [] as Difference[],
      truncated: false,
    };
  if (!observed || typeof observed !== 'object' || Array.isArray(observed))
    throw Error('Invalid observed resource');
  const row = observed as Partial<Resource>;
  if (
    row.kind !== desired.kind ||
    row.metadata?.name !== desired.metadata.name ||
    row.metadata?.namespace !== desired.metadata.namespace
  )
    throw Error('Observed resource identity mismatch');
  const fields: Difference[] = [];
  let truncated = false,
    visited = 0;
  function add(path: string, change: Difference['change']) {
    if (fields.length >= 100) {
      truncated = true;
      return;
    }
    fields.push({ path, change });
  }
  function compare(expected: unknown, actual: unknown, path: string, depth: number) {
    if (++visited > 5000 || depth > 32) {
      truncated = true;
      return;
    }
    if (expected === undefined) return;
    if (actual === undefined) {
      add(path, 'missing');
      return;
    }
    if (Array.isArray(expected)) {
      if (!Array.isArray(actual) || actual.length !== expected.length) {
        add(path, 'different');
        return;
      }
      for (let i = 0; i < expected.length; i++)
        compare(expected[i], actual[i], path + '/' + i, depth + 1);
    } else if (expected !== null && typeof expected === 'object') {
      if (!actual || typeof actual !== 'object' || Array.isArray(actual)) {
        add(path, 'different');
        return;
      }
      for (const [key, value] of Object.entries(expected)) {
        const p = path + '/' + key.replaceAll('~', '~0').replaceAll('/', '~1');
        compare(
          value,
          Object.hasOwn(actual, key) ? (actual as Record<string, unknown>)[key] : undefined,
          p,
          depth + 1,
        );
      }
    } else if (!Object.is(expected, actual)) add(path, 'different');
  }
  compare(desired.metadata.labels, row.metadata?.labels, '/metadata/labels', 0);
  compare(desired.metadata.annotations, row.metadata?.annotations, '/metadata/annotations', 0);
  compare(desired.spec, row.spec, '/spec', 0);
  return {
    kind: desired.kind,
    name: desired.metadata.name,
    action: fields.length || truncated ? ('verify-and-reapply' as const) : ('unchanged' as const),
    fields,
    truncated,
  };
}
