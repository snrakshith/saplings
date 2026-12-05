import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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
