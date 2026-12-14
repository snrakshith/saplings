export type InstalledPackage = {
  name: string;
  version: string;
  dependencies?: Record<string, string>;
};

/** A deliberately conservative workspace dependency check. Unsupported ranges require review. */
export function installedRangeMatches(version: string, requirement: string): boolean {
  if (
    requirement === version ||
    ['workspace:*', 'workspace:^', 'workspace:~'].includes(requirement)
  )
    return true;
  const range = requirement.replace(/^workspace:/, '');
  if (range === version) return true;
  const pattern = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
  const a = pattern.exec(version),
    b = pattern.exec(range.slice(1));
  if (!a || !b || !['^', '~'].includes(range[0]!)) return false;
  const [major, minor, patch] = a.slice(1).map(Number) as [number, number, number];
  const [m, n, p] = b.slice(1).map(Number) as [number, number, number];
  if (major !== m || minor < n || (minor === n && patch < p)) return false;
  if (range[0] === '~') return minor === n;
  if (m > 0) return true;
  return minor === n && (n > 0 || patch === p);
}

/** Check the transitive installed Saplings graph from the selected package, not the whole workspace. */
export function dependencyIssue(
  root: string,
  installed: readonly InstalledPackage[],
): string | null {
  const catalog = new Map(installed.map((pkg) => [pkg.name, pkg]));
  if (catalog.size !== installed.length) return 'Duplicate installed package metadata.';
  const seen = new Set<string>();
  const pending = [root];
  for (let cursor = 0; cursor < pending.length; cursor++) {
    const name = pending[cursor]!;
    if (seen.has(name)) continue;
    seen.add(name);
    const pkg = catalog.get(name);
    if (!pkg) return `Missing installed dependency ${name}.`;
    for (const [dependency, range] of Object.entries(pkg.dependencies ?? {}).sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      if (!dependency.startsWith('@saplings/')) continue;
      const target = catalog.get(dependency);
      if (!target) return `${name} requires missing ${dependency}.`;
      if (!installedRangeMatches(target.version, range))
        return `${name} requires ${dependency} ${range}; installed ${target.version}.`;
      if (!seen.has(dependency)) pending.push(dependency);
    }
  }
  return null;
}
