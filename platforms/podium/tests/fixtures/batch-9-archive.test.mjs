import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createSourceArchive } from '../../../../packages/mcp/dist/index.js';

test('IDP-06-018 exact preview source archive, deterministic bytes and safe paths', () => {
  const plan = {
    files: [
      { path: 'src/index.ts', content: 'export const hello = "world";\n' },
      { path: 'README.md', content: '# Demo\n' },
    ],
    commands: ['must not execute'],
    notes: [],
  };
  const a = createSourceArchive(plan),
    b = createSourceArchive(plan);
  assert.deepEqual(a.archive, b.archive);
  assert.equal(a.sha256, createHash('sha256').update(a.archive).digest('hex'));
  assert.deepEqual(
    a.manifest.files.map((f) => f.path),
    plan.files.map((f) => f.path),
  );
  assert.equal(
    a.archive.subarray(512, 512 + Buffer.byteLength(plan.files[0].content)).toString(),
    plan.files[0].content,
  );
  assert.throws(() =>
    createSourceArchive({ ...plan, files: [{ path: '../../escape', content: 'no' }] }),
  );
});
