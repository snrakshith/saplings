import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Package names can survive a greenfield consolidation. Their published versions
// cannot be reset: npm versions are immutable and latest must not move backwards.
function versionParts(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(version);
  if (!match) throw new Error(`Invalid package version: ${version}`);
  return { base: match.slice(1, 4).map(BigInt), pre: match[4]?.split('.') ?? [] };
}
function compare(a, b) {
  if (a === b) return 0;
  return a > b ? 1 : -1;
}
export function compareVersions(a, b) {
  const left = versionParts(a);
  const right = versionParts(b);
  for (let i = 0; i < 3; i++) {
    const result = compare(left.base[i], right.base[i]);
    if (result) return result;
  }
  if (!left.pre.length || !right.pre.length) return compare(!left.pre.length, !right.pre.length);
  for (let i = 0; i < Math.min(left.pre.length, right.pre.length); i++) {
    const x = left.pre[i];
    const y = right.pre[i];
    const xn = /^\d+$/.test(x);
    const yn = /^\d+$/.test(y);
    const result =
      xn && yn ? compare(BigInt(x), BigInt(y)) : xn !== yn ? (xn ? -1 : 1) : compare(x, y);
    if (result) return result;
  }
  return compare(left.pre.length, right.pre.length);
}
export function registryLatest(result, name) {
  let data;
  try {
    data = JSON.parse(result.stdout);
  } catch {
    // A missing package is reported as E404; all other lookup errors fail closed.
  }
  if (result.status !== 0 || result.error) {
    if (!result.error && data?.error?.code === 'E404') return undefined;
    throw new Error(
      `Unable to verify npm version floor for ${name}: ${result.error?.message ?? result.stderr ?? result.status}`,
    );
  }
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new Error(`Invalid registry response for ${name}`);
  if (data.latest !== undefined && typeof data.latest !== 'string')
    throw new Error(`Invalid npm latest tag for ${name}`);
  return data.latest;
}
export function assertVersionFloor(name, current, latest) {
  versionParts(current);
  if (latest && compareVersions(current, latest) < 0) {
    throw new Error(
      `${name} source version ${current} is below published latest ${latest}; restore the version floor before generating a release.`,
    );
  }
}

function verifyPublishedVersions() {
  const root = new URL('../../packages/', import.meta.url);
  for (const directory of readdirSync(root, { withFileTypes: true }).filter((entry) =>
    entry.isDirectory(),
  )) {
    const path = new URL(`${directory.name}/package.json`, root);
    if (!existsSync(path)) continue;
    const manifest = JSON.parse(readFileSync(path, 'utf8'));
    if (manifest.private) continue;
    const { name, version } = manifest;
    if (!/^@saplings\/[a-z0-9-]+$/.test(name))
      throw new Error(`Unexpected public package: ${name}`);
    const result = spawnSync(
      'npm',
      ['view', name, 'dist-tags', '--json', '--registry=https://registry.npmjs.org/'],
      {
        encoding: 'utf8',
        timeout: 60000,
      },
    );
    const latest = registryLatest(result, name);
    assertVersionFloor(name, version, latest);
    console.log(`${name}: source ${version}; registry latest ${latest ?? 'not published'}`);
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  verifyPublishedVersions();
