/** Keep workload and probe paths on their configured target origin. */
export function resolveTarget(base: string, path: string): URL {
  const origin = new URL(base);
  const target = new URL(path, origin);
  if (target.origin !== origin.origin || target.username || target.password)
    throw new Error('Refusing off-origin quality target');
  return target;
}
