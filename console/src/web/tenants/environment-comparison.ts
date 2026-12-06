const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** Compare JSON structurally, without treating object key order as a change. */
function equalJson(left: unknown, right: unknown): boolean {
  const pending: [unknown, unknown][] = [[left, right]];
  while (pending.length) {
    const [a, b] = pending.pop()!;
    if (a === b) continue;
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) return false;
      for (let index = 0; index < a.length; index++) pending.push([a[index], b[index]]);
    } else if (isObject(a) && isObject(b)) {
      const keys = Object.keys(a);
      if (keys.length !== Object.keys(b).length) return false;
      for (const key of keys) {
        if (!Object.hasOwn(b, key)) return false;
        pending.push([a[key], b[key]]);
      }
    } else return false;
  }
  return true;
}

/** Bounded JSON pointer comparison; no field values leave this helper. */
export function changedPaths(left: unknown, right: unknown): string[] {
  const result: string[] = [];
  function walk(a: unknown, b: unknown, path: string, depth: number) {
    if (result.length >= 200 || Object.is(a, b)) return;
    if (depth >= 24 || Array.isArray(a) || Array.isArray(b)) {
      if (!equalJson(a, b)) result.push(path || '/');
      return;
    }
    if (isObject(a) && isObject(b)) {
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
