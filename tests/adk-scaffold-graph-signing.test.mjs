import { test } from 'vitest';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { affectedPackages } from '../scripts/affected-packages.mjs';
import { scaffoldApp } from '../packages/cli/dist/scaffold.js';
import { groupRows, selectPage } from '../packages/data-grid/dist/index.js';
import { verifyPluginArtifact } from '../packages/plugins/dist/index.js';

test('affected graph includes transitive dependents and falls back on shared changes', () => {
  const packages = [
    { name: 'a', directory: 'packages/a', dependencies: [] },
    { name: 'b', directory: 'packages/b', dependencies: ['a'] },
    { name: 'c', directory: 'packages/c', dependencies: ['b'] },
    { name: 'd', directory: 'packages/d', dependencies: [] },
  ];
  assert.deepEqual(affectedPackages(packages, ['packages/a/src/index.ts']), ['a', 'b', 'c']);
  assert.deepEqual(affectedPackages(packages, ['pnpm-lock.yaml']), ['a', 'b', 'c', 'd']);
  assert.deepEqual(affectedPackages(packages, []), []);
});

test('scaffolder creates runnable service files and refuses overwrite', async () => {
  const parent = await mkdtemp(join(tmpdir(), 'saplings-create-'));
  try {
    const target = join(parent, 'app');
    await scaffoldApp(target, 'my-app');
    const manifest = JSON.parse(await readFile(join(target, 'package.json'), 'utf8'));
    assert.equal(manifest.name, 'my-app');
    const { createApp } = await import(join(target, 'server.mjs'));
    const server = createApp();
    assert.equal(typeof server.listen, 'function');
    await assert.rejects(scaffoldApp(target, 'my-app'), { code: 'EEXIST' });
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test('grid groups stable rows and selection preserves off-page keys', () => {
  const rows = [
    { id: 'a', group: 1 },
    { id: 'b', group: 2 },
    { id: 'c', group: 1 },
  ];
  assert.deepEqual(
    groupRows(rows, (row) => row.group).map((group) => group.rows.length),
    [2, 1],
  );
  const initial = new Set(['outside', 'a']);
  assert.deepEqual([...selectPage(rows, (row) => row.id, initial, false)], ['outside']);
  assert.deepEqual([...initial], ['outside', 'a']);
});

test('plugin artifact verification binds content and permissions to trusted key', async () => {
  const keys = await crypto.subtle.generateKey('Ed25519', false, ['sign', 'verify']);
  const bytes = new TextEncoder().encode('plugin fixture');
  const sha256 = Buffer.from(await crypto.subtle.digest('SHA-256', bytes)).toString('hex');
  const manifest = { id: 'reports', apiVersion: 1, permissions: ['reports.read'] };
  const message = new TextEncoder().encode(
    JSON.stringify(['saplings-plugin-v1', 'reports', 1, ['reports.read'], sha256]),
  );
  const signature = new Uint8Array(await crypto.subtle.sign('Ed25519', keys.privateKey, message));
  const signed = { manifest, sha256, signature };
  assert.equal(await verifyPluginArtifact(bytes, signed, keys.publicKey), true);
  assert.equal(await verifyPluginArtifact(Uint8Array.of(1), signed, keys.publicKey), false);
  assert.equal(
    await verifyPluginArtifact(
      bytes,
      { ...signed, manifest: { ...manifest, permissions: ['reports.write'] } },
      keys.publicKey,
    ),
    false,
  );
});
