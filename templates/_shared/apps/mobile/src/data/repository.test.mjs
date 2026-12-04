import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createWorkspaceRepository } from './repository.ts';

const seed = JSON.parse(readFileSync(new URL('./workspace.json', import.meta.url), 'utf8'));
test('local workspace edits persist, serialize and survive reopening', async () => {
  let raw = null;
  const storage = {
    getItem: async () => raw,
    setItem: async (_key, value) => {
      raw = value;
    },
  };
  const repo = createWorkspaceRepository(storage, seed);
  await repo.load();
  await Promise.all([
    repo.update((d) => ({ ...d, profile: { ...d.profile, name: 'Updated' } })),
    repo.update((d) => ({ ...d, plan: 'pro' })),
  ]);
  const reopened = createWorkspaceRepository(storage, seed);
  await reopened.load();
  assert.equal(reopened.getSnapshot().profile.name, 'Updated');
  assert.equal(reopened.getSnapshot().plan, 'pro');
  assert.equal(seed.profile.name, 'Alex Morgan');
  const snapshot = reopened.getSnapshot();
  await assert.rejects(reopened.update((d) => ({ ...d, version: 999 })));
  assert.equal(reopened.getSnapshot(), snapshot);
});
test('invalid persisted data fails closed without resetting storage', async () => {
  const repo = createWorkspaceRepository(
    {
      getItem: async () => '{}',
      setItem: async () => assert.fail('Unexpected write'),
    },
    seed,
  );
  await assert.rejects(repo.load());
  assert.equal(repo.getSnapshot(), undefined);
});
