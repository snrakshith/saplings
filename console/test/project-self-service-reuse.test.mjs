import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSourceArchive, loadSnapshot } from '@saplings/mcp';
import {
  createTemplateSource,
  canonicalFiles,
  validateInput,
  sourceProvenance,
} from '../dist/server/projects/provisioning/preview.js';
const base = {
  id: 'reuse-example',
  name: 'Example',
  category: 'mobile-saas',
  foundation: 'local',
  owner: 'example-org',
  repository: 'reuse-example',
  visibility: 'private',
};
test('shared schema trims metadata and rejects unknown fields, controls and public mode', () => {
  assert.equal(
    validateInput({ ...base, description: '  Project metadata  ' }, ['example-org']).description,
    'Project metadata',
  );
  for (const input of [
    { ...base, description: 'bad\ncontrol' },
    { ...base, path: '../' },
    { ...base, visibility: 'public' },
  ])
    assert.throws(() => validateInput(input, ['example-org']));
});
test('existing MCP archive is byte deterministic and review binds exact generated package and asset metadata', () => {
  const snapshot = loadSnapshot();
  const result = createTemplateSource(base, snapshot);
  assert.equal(
    result.provenance.archiveSha256,
    createSourceArchive({ files: result.files }).sha256,
  );
  assert.match(result.provenance.assetDigest, /^[a-f0-9]{64}$/);
  assert.equal(result.provenance.fileMode, '100644');
  assert.throws(() => canonicalFiles([{ path: 'file', content: 'x', mode: '120000' }]));
  const bad = sourceProvenance(base, snapshot, [
    {
      path: 'package.json',
      content: JSON.stringify({ dependencies: { '@saplings/sdk': 'workspace:*' } }),
    },
  ]);
  assert.ok(bad.blockers.length);
});

import { mkdtemp, rm, readdir, readFile, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { planDigest } from '../dist/server/projects/provisioning/preview.js';
test('all three existing CLI materializations match the reviewed MCP archive bytes', async () => {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'pss-cli-parity-'));
  const cli = fileURLToPath(new URL('../../packages/cli/dist/index.js', import.meta.url));
  try {
    for (const category of ['api-as-a-service', 'internal-enterprise-tools', 'mobile-saas']) {
      const input = {
        ...base,
        category,
        foundation: category === 'mobile-saas' ? 'local' : 'starter',
      };
      const generated = createTemplateSource(input, loadSnapshot()),
        target = join(root, category);
      execFileSync(
        process.execPath,
        [
          cli,
          'create',
          '--template',
          category,
          '--foundation',
          input.foundation,
          '--name',
          input.id,
          '--path',
          target,
          '--confirm',
        ],
        { timeout: 120000, stdio: 'pipe' },
      );
      const actual = [];
      async function visit(directory) {
        for (const entry of await readdir(directory, { withFileTypes: true })) {
          const path = join(directory, entry.name);
          if (entry.isDirectory()) await visit(path);
          else {
            assert.ok(entry.isFile());
            actual.push({
              path: relative(target, path).replaceAll('\\', '/'),
              content: await readFile(path, 'utf8'),
            });
          }
        }
      }
      await visit(target);
      assert.deepEqual(canonicalFiles(actual), generated.files);
      assert.equal(
        createSourceArchive({ files: canonicalFiles(actual) }).sha256,
        generated.provenance.archiveSha256,
      );
      const tampered = generated.files.map((file, i) =>
        i ? file : { ...file, content: file.content + '\nchanged' },
      );
      assert.notEqual(
        planDigest(
          input,
          generated.snapshotDigest,
          generated.sourceCommit,
          canonicalFiles(tampered),
        ),
        generated.digest,
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test('MCP bounds and archive policy reject traversal, case collisions, oversized source and reserved manifest', () => {
  for (const files of [
    [{ path: '../bad', content: 'x' }],
    [
      { path: 'a', content: 'x' },
      { path: 'A', content: 'y' },
    ],
    [{ path: 'x', content: 'x'.repeat(1024 * 1024 + 1) }],
    Array.from({ length: 257 }, (_, i) => ({ path: 'f' + i, content: 'x' })),
  ])
    assert.throws(() => canonicalFiles(files));
  assert.throws(() =>
    createSourceArchive({ files: [{ path: 'saplings-source-manifest.json', content: '{}' }] }),
  );
});
