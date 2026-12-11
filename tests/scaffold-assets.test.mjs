import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { readScaffoldManifest, readScaffoldAssets } from '../scripts/scaffold-assets.mjs';

test('shared scaffold loader reads Podium sources but preserves archive paths and asset bounds', () => {
  const root = mkdtempSync(join(tmpdir(), 'podium-scaffold-'));
  try {
    const base = join(root, 'platforms/podium/templates/starter/scaffolds');
    mkdirSync(join(base, 'node'), { recursive: true });
    const profiles = [{ id: 'node', files: ['server.mjs'] }];
    writeFileSync(join(base, 'manifest.json'), JSON.stringify({ profiles }));
    writeFileSync(join(base, 'node/server.mjs'), 'export const server = true;');
    assert.deepEqual(readScaffoldManifest(root).profiles, profiles);
    assert.deepEqual(readScaffoldAssets(root, profiles), {
      'scaffold-node': [
        { path: 'starter/scaffolds/node/server.mjs', content: 'export const server = true;' },
      ],
    });
    assert.throws(() => readScaffoldAssets(root, [{ id: '../node', files: [] }]));
    assert.throws(() => readScaffoldAssets(root, [{ id: 'node', files: ['../manifest.json'] }]));
    writeFileSync(join(base, 'node/server.mjs'), 'x'.repeat(65537));
    assert.throws(() => readScaffoldAssets(root, profiles), /exceeds limit/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
