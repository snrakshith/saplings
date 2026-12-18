import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const readManifest = (directory) =>
  JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));

export function publicPackageManifests(root = process.cwd()) {
  const packages = join(root, 'packages');
  const manifests = new Map();
  for (const entry of readdirSync(packages, { withFileTypes: true })) {
    const directory = join(packages, entry.name);
    if (!entry.isDirectory() || !existsSync(join(directory, 'package.json'))) continue;
    const manifest = readManifest(directory);
    if (manifest.private === true) continue;
    assert.match(manifest.name, /^@saplings\/[a-z0-9-]+$/, 'Unexpected public package name');
    assert.equal(manifest.publishConfig?.access, 'public', manifest.name);
    assert.ok(!manifests.has(manifest.name), `Duplicate public package ${manifest.name}`);
    manifests.set(manifest.name, { manifest, directory: realpathSync(directory) });
  }
  assert.ok(manifests.size, 'No public packages found under packages/');
  return manifests;
}

export function assertReleaseScope(workspaces, root = process.cwd()) {
  root = realpathSync(root);
  assert.equal(readManifest(root).private, true, 'The root workspace must be private');
  const allowed = publicPackageManifests(root);
  const seen = new Set();
  assert.ok(Array.isArray(workspaces) && workspaces.length, 'Expected pnpm workspace list');
  for (const workspace of workspaces) {
    const directory = realpathSync(resolve(root, workspace.path));
    const manifest = readManifest(directory);
    if (manifest.private === true) continue;
    const candidate = allowed.get(manifest.name);
    assert.equal(
      candidate?.directory,
      directory,
      `Public workspace ${manifest.name} at ${directory} must be a public library directly under packages/; mark apps and templates private`,
    );
    assert.ok(!seen.has(manifest.name), `Duplicate workspace package ${manifest.name}`);
    seen.add(manifest.name);
  }
  assert.deepEqual(
    [...seen].sort(),
    [...allowed.keys()].sort(),
    'Public packages missing from workspace',
  );
  return [...allowed.values()].map(({ manifest }) => manifest);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const workspaces = JSON.parse(
    execFileSync('pnpm', ['--recursive', 'list', '--depth', '-1', '--json'], {
      encoding: 'utf8',
    }),
  );
  const packages = assertReleaseScope(workspaces);
  console.log(`Verified npm release scope: ${packages.length} public libraries in packages/ only`);
}
