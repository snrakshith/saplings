import assert from 'node:assert/strict';
import { test } from 'vitest';
import { MemoryIdentityStore } from '../packages/sdk/src/kingsman/store.ts';
import {
  activeProjectBindings,
  projectBindingOperation,
} from '../packages/sdk/src/kingsman/organization-project-bindings.ts';

test('native project bindings are revision fenced, environment constrained, and cannot move to a foreign organization', async () => {
  const store = new MemoryIdentityStore(),
    realm = 'platform';
  const call = (op, organizationId = 'org') =>
    store.transaction(realm, (tx) =>
      projectBindingOperation({
        tx,
        realm,
        organizationId,
        actor: 'owner',
        allowedProjects: ['a'],
        op,
        now: 1,
      }),
    );
  const input = {
    action: 'project-binding-set',
    projectId: 'a',
    active: true,
    environments: ['shared'],
    ceiling: ['shared', 'staging'],
    revision: 0,
  };
  await assert.rejects(call({ ...input, projectId: 'foreign' }), /outside/);
  await assert.rejects(call({ ...input, environments: ['production'] }), /ceiling/);
  assert.equal((await call(input)).revision, 1);
  assert.equal((await activeProjectBindings(store, realm, ['org'])).length, 1);
  await assert.rejects(call(input), /changed/);
  await assert.rejects(call(input, 'foreign'), /another organization/);
  await call({ ...input, active: false, revision: 1 });
  assert.deepEqual(await activeProjectBindings(store, realm, ['org']), []);
  assert.equal((await call({ action: 'project-binding-list' })).items[0].revision, 2);
  assert.equal((await call({ ...input, revision: 2 })).revision, 3);
});
