/** Bounded JSON pointer comparison; no field values leave this helper. */
export function changedPaths(left: unknown, right: unknown): string[] {
  const result: string[] = [];
  const object = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === 'object' && !Array.isArray(value);
  function walk(a: unknown, b: unknown, path: string, depth: number) {
    if (result.length >= 200 || Object.is(a, b)) return;
    if (depth >= 24 || Array.isArray(a) || Array.isArray(b)) {
      if (JSON.stringify(a) !== JSON.stringify(b)) result.push(path || '/');
      return;
    }
    if (object(a) && object(b)) {
      for (const key of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
        if (result.length >= 200) break;
        const pointer = path + '/' + key.replace(/~/g, '~0').replace(/\//g, '~1');
        if (!Object.hasOwn(a, key) || !Object.hasOwn(b, key)) result.push(pointer);
        else walk(a[key], b[key], pointer, depth + 1);
      }
    } else if (a !== b) result.push(path || '/');
  }
  walk(left, right, '', 0);
  return result;
}
