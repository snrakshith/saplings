import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, realpath, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { createReviewedScaffoldInstaller } from '../packages/mcp/src/reviewed-scaffold.ts';

test('scaffold review rejects unsafe and conflicting paths before issuing a digest', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'saplings-batch-41-plan-')));
  const args = { name: 'reviewed-app', profile: 'node' };
  const file = (path) => ({ path, content: 'fixture' });
  try {
    for (const paths of [
      ['../escape'],
      ['/absolute'],
      ['a/../escape'],
      ['a\\escape'],
      ['.git/config'],
      ['CON.txt'],
      ['a', 'A'],
      ['a', 'a/child'],
      ['dir/a', 'dir/A'],
    ]) {
      const plan = { files: paths.map(file), commands: [], notes: [] };
      const installer = createReviewedScaffoldInstaller(root, async () => plan);
      await assert.rejects(
        installer.review('create_application', args),
        /Unsafe|Duplicate|Conflicting/,
      );
      assert.deepEqual(await readdir(root), []);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('review preserves exact files and commands and rejects changed generation', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'saplings-batch-41-digest-')));
  const args = { name: 'reviewed-app', profile: 'node' };
  const plan = {
    files: [{ path: 'src/index.ts', content: 'export {};\n' }],
    commands: ['pnpm install'],
    notes: ['fixture'],
  };
  let generated = plan;
  const installer = createReviewedScaffoldInstaller(root, async () => generated);
  try {
    const reviewed = await installer.review('create_application', args);
    assert.deepEqual(reviewed.plan, plan);
    assert.equal(reviewed.digest, createHash('sha256').update(JSON.stringify(plan)).digest('hex'));
    generated = { ...plan, commands: ['pnpm build'] };
    await assert.rejects(
      installer.apply('create_application', args, reviewed.digest, args.name),
      /Generation changed/,
    );
    assert.deepEqual(await readdir(root), []);
    generated = plan;
    const installed = await installer.apply('create_application', args, reviewed.digest, args.name);
    assert.equal(installed.executed, false);
    assert.equal(
      await readFile(join(root, args.name, plan.files[0].path), 'utf8'),
      plan.files[0].content,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
