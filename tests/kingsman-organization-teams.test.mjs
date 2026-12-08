import { test } from 'vitest';
import assert from 'node:assert/strict';
import { MemoryIdentityStore } from '../packages/kingsman/src/store.ts';
import {
  organizationTeamOperation,
  removeOrganizationTeamMember,
} from '../packages/kingsman/src/organization-teams.ts';

test('native organization team bindings and custom roles are scope checked and revision fenced', async () => {
  const store = new MemoryIdentityStore();
  const realm = 'platform';
  const org = {
    id: 'org-a',
    ownerId: 'owner',
    members: { owner: 'org-owner', member: 'org-member' },
  };
  await store.put(realm, 'users', { id: 'member', enabled: true });
  const call = (actor, op, allowedProjects = ['a', 'b'], scope = org) =>
    store.transaction(realm, (tx) =>
      organizationTeamOperation({ tx, realm, org: scope, actor, allowedProjects, op, now: 1 }),
    );
  await assert.rejects(
    call('member', { action: 'team-create', name: 'No', projects: ['a'] }),
    /administrator/,
  );
  await assert.rejects(
    call('owner', { action: 'team-create', name: 'No', projects: ['foreign'] }),
    /scope/,
  );
  const team = await call('owner', {
    action: 'team-create',
    name: 'Platform',
    projects: ['a', 'b'],
  });
  const role = await call('owner', {
    action: 'role-create',
    name: 'Maintainer',
    permissions: ['teams:read', 'teams:rename'],
  });
  await assert.rejects(
    call('owner', { action: 'role-create', name: 'Bad', permissions: ['*'] }),
    /supported/,
  );
  assert.deepEqual((await call('member', { action: 'teams' })).items, []);
  await assert.rejects(
    call('owner', {
      action: 'team-member-set',
      teamId: team.id,
      revision: 1,
      userId: 'other',
      roleId: role.id,
    }),
    /member required/,
  );
  const assigned = await call('owner', {
    action: 'team-member-set',
    teamId: team.id,
    revision: 1,
    userId: 'member',
    roleId: role.id,
  });
  assert.equal((await call('member', { action: 'teams' })).items[0].canRename, true);
  assert.deepEqual((await call('member', { action: 'teams' }, ['a'])).items, []);
  assert.deepEqual(
    (await call('owner', { action: 'teams' }, ['a', 'b'], { ...org, id: 'org-b' })).items,
    [],
  );
  await assert.rejects(
    call('owner', { action: 'role-archive', roleId: role.id, revision: 1 }),
    /active team assignments/,
  );
  const renamed = await call('member', {
    action: 'team-rename',
    teamId: team.id,
    revision: assigned.revision,
    name: 'New',
  });
  await assert.rejects(
    call('member', {
      action: 'team-rename',
      teamId: team.id,
      revision: assigned.revision,
      name: 'Stale',
    }),
    /changed/,
  );
  await assert.rejects(
    call(
      'owner',
      {
        action: 'role-update',
        roleId: role.id,
        revision: 1,
        name: 'Reader',
        permissions: ['teams:read'],
      },
      ['a'],
    ),
    /outside granted/,
  );
  await call('owner', {
    action: 'role-update',
    roleId: role.id,
    revision: 1,
    name: 'Reader',
    permissions: ['teams:read'],
  });
  await assert.rejects(
    call('member', {
      action: 'team-rename',
      teamId: team.id,
      revision: renamed.revision,
      name: 'No',
    }),
    /permission denied/,
  );
  await store.transaction(realm, (tx) => removeOrganizationTeamMember(tx, realm, org.id, 'member'));
  assert.deepEqual((await call('member', { action: 'teams' })).items, []);
  assert.equal(
    (await call('owner', { action: 'role-archive', roleId: role.id, revision: 2 })).archived,
    true,
  );
});
