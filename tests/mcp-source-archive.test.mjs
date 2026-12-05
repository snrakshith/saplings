import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { createSourceArchive } from '../packages/mcp/src/source-archive.ts';

test('source archive is deterministic, regular-file only and includes per-file digests', () => {
  const plan = {
    files: [{ path: 'src/index.ts', content: 'export const app = 1;\n' }],
    commands: [],
    notes: [],
  };
  const first = createSourceArchive(plan);
  const second = createSourceArchive(plan);
  assert.deepEqual(first.archive, second.archive);
  assert.equal(first.archive.subarray(0, 100).toString().replace(/\0+$/, ''), 'src/index.ts');
  assert.equal(first.archive[156], 48);
  assert.equal(
    first.archive.subarray(512, 512 + Buffer.byteLength(plan.files[0].content)).toString(),
    plan.files[0].content,
  );
  assert.equal(
    first.manifest.files[0].sha256,
    createHash('sha256').update(plan.files[0].content).digest('hex'),
  );
  assert.equal(first.sha256, createHash('sha256').update(first.archive).digest('hex'));
  for (const path of ['../escape', '/absolute', 'saplings-source-manifest.json', '.git/config'])
    assert.throws(() => createSourceArchive({ files: [{ path, content: 'no' }] }));
  assert.throws(() =>
    createSourceArchive({
      files: [
        { path: 'a', content: '' },
        { path: 'A/b', content: '' },
      ],
    }),
  );
});

test('canonical source TAR extracts with standard tar and every file matches its manifest', () => {
  const root = mkdtempSync(join(tmpdir(), 'saplings-source-'));
  try {
    const plan = {
      files: [
        { path: 'src/index.ts', content: 'export const value = 1;\n' },
        { path: 'README.md', content: 'Fixture ✓\n' },
      ],
    };
    const artifact = createSourceArchive(plan);
    const path = join(root, 'source.tar');
    writeFileSync(path, artifact.archive);
    execFileSync('tar', ['-xf', path, '-C', root], { timeout: 10000 });
    const manifest = JSON.parse(readFileSync(join(root, 'saplings-source-manifest.json'), 'utf8'));
    assert.deepEqual(manifest, artifact.manifest);
    for (const file of manifest.files) {
      const data = readFileSync(join(root, file.path));
      assert.equal(createHash('sha256').update(data).digest('hex'), file.sha256);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('source archive rejects excessive bytes and file counts before allocation', () => {
  assert.throws(
    () =>
      createSourceArchive({ files: [{ path: 'large.txt', content: 'x'.repeat(1024 * 1024 + 1) }] }),
    /exceeds limit/,
  );
  assert.throws(
    () =>
      createSourceArchive({
        files: Array.from({ length: 257 }, (_, i) => ({ path: i + '.txt', content: '' })),
      }),
    /file count/,
  );
  assert.throws(
    () =>
      createSourceArchive({
        files: [{ path: 'saplings-source-manifest.json/nested', content: '' }],
      }),
    /Reserved/,
  );
});
