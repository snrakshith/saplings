/** Replace an existing JSON field while preserving untouched branches and array shape. */
export function replaceField<T>(values: T, path: readonly (string | number)[], value: unknown): T {
  function visit(node: unknown, depth: number): unknown {
    if (depth === path.length) return value;
    const key = path[depth];
    if (!node || typeof node !== 'object' || !Object.hasOwn(node, key))
      throw new Error('Unknown form field');
    if (Array.isArray(node)) {
      if (typeof key !== 'number' || !Number.isSafeInteger(key) || key < 0 || key >= node.length)
        throw new Error('Invalid array field');
      const copy = node.slice();
      copy[key] = visit(node[key], depth + 1);
      return copy;
    }
    if (typeof key !== 'string' || Object.getPrototypeOf(node) !== Object.prototype)
      throw new Error('Invalid object field');
    return { ...node, [key]: visit((node as Record<string, unknown>)[key], depth + 1) };
  }
  return visit(values, 0) as T;
}
