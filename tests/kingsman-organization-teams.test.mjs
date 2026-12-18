import { test } from 'vitest';
import assert from 'node:assert/strict';
import { MemoryIdentityStore } from '../packages/sdk/src/kingsman/store.ts';
import {
  organizationTeamOperation,
  removeOrganizationTeamMember,
} from '../packages/sdk/src/kingsman/organization-teams.ts';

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
  const review = { action: 'team-access-review', teamId: team.id, revision: assigned.revision };
  const snapshot = await call('owner', review);
  assert.equal(snapshot.coverage, 'native-team-bindings-only');
  assert.deepEqual(
    snapshot.items.map((item) => ({
      userId: item.userId,
      active: item.active,
      permissions: item.teamPermissions,
    })),
    [{ userId: 'member', active: true, permissions: ['teams:read', 'teams:rename'] }],
  );
  await assert.rejects(call('member', review), /administrator/);
  await assert.rejects(call('owner', review, ['a']), /unavailable/);
  await assert.rejects(call('owner', { ...review, revision: 1 }), /changed/);
  await assert.rejects(call('owner', review, ['a', 'b'], { ...org, id: 'org-b' }), /unavailable/);
  await store.put(realm, 'users', { id: 'member', enabled: false });
  const disabled = await call('owner', review);
  assert.equal(disabled.items[0].active, false);
  assert.deepEqual(disabled.items[0].teamPermissions, []);
  await store.put(realm, 'users', { id: 'member', enabled: true });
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

test('temporary read approvals are independent, scoped, revision fenced and expire', async () => {
  const store = new MemoryIdentityStore();
  const realm = 'platform';
  const org = {
    id: 'org-a',
    ownerId: 'owner',
    members: { owner: 'org-owner', member: 'org-member' },
  };
  await store.put(realm, 'users', { id: 'member', enabled: true });
  let now = 1;
  const call = (actor, op, allowedProjects = ['a']) =>
    store.transaction(realm, (tx) =>
      organizationTeamOperation({ tx, realm, org, actor, allowedProjects, op, now }),
    );
  const team = await call('owner', { action: 'team-create', name: 'Team', projects: ['a'] });
  const enabled = await call('owner', {
    action: 'team-requestable',
    teamId: team.id,
    revision: team.revision,
    enabled: true,
  });
  await assert.rejects(
    call('member', { action: 'access-request', teamId: team.id, reason: 'Review' }, []),
    /unavailable/,
  );
  const request = await call('member', {
    action: 'access-request',
    teamId: team.id,
    reason: 'Review',
  });
  assert.deepEqual((await call('member', { action: 'teams' })).items, []);
  await assert.rejects(
    call('member', { action: 'access-approve', requestId: request.id, revision: 1 }),
    /administrator/,
  );
  const approved = await call('owner', {
    action: 'access-approve',
    requestId: request.id,
    revision: 1,
  });
  await assert.rejects(
    call('owner', { action: 'access-approve', requestId: request.id, revision: 1 }),
    /changed/,
  );
  const visible = (await call('member', { action: 'teams' })).items;
  assert.equal(visible[0].canRename, false);
  assert.equal(visible[0].revision, enabled.revision + 1);
  await assert.rejects(
    call('member', {
      action: 'team-rename',
      teamId: team.id,
      revision: visible[0].revision,
      name: 'No',
    }),
    /permission denied/,
  );
  now = approved.expiresAt;
  assert.deepEqual((await call('member', { action: 'teams' })).items, []);
  assert.equal((await call('member', { action: 'access-list' })).items[0].status, 'expired');
  const next = await call('member', {
    action: 'access-request',
    teamId: team.id,
    reason: 'Review again',
  });
  await call('owner', { action: 'access-approve', requestId: next.id, revision: 1 });
  await call('member', { action: 'access-revoke', requestId: next.id, revision: 2 });
  assert.deepEqual((await call('member', { action: 'teams' })).items, []);
});

test('canonical project ownership is revision fenced and prevents orphaned team references', async () => {
  const store = new MemoryIdentityStore();
  const realm = 'platform';
  const org = {
    id: 'org-a',
    ownerId: 'owner',
    members: { owner: 'org-owner', member: 'org-member' },
  };
  await store.put(realm, 'users', { id: 'member', enabled: true });
  const call = (actor, op, allowedProjects = ['a', 'b']) =>
    store.transaction(realm, (tx) =>
      organizationTeamOperation({ tx, realm, org, actor, allowedProjects, op, now: 1 }),
    );
  const one = await call('owner', { action: 'team-create', name: 'One', projects: ['a', 'b'] });
  const two = await call('owner', { action: 'team-create', name: 'Two', projects: ['a'] });
  const assign = (teamId, revision) => ({
    action: 'ownership-assign',
    projectId: 'a',
    teamId,
    revision,
  });
  await assert.rejects(call('member', assign(one.id, 0)), /administrator/);
  const first = await call('owner', assign(one.id, 0));
  assert.equal(first.revision, 1);
  await assert.rejects(call('owner', assign(two.id, 0)), /changed/);
  await assert.rejects(call('owner', assign(two.id, 1), ['a']), /outside granted/);
  await assert.rejects(
    call('owner', { action: 'team-archive', teamId: one.id, revision: one.revision }),
    /Transfer owned/,
  );
  await assert.rejects(
    call('owner', {
      action: 'team-projects',
      teamId: one.id,
      revision: one.revision,
      projects: ['b'],
    }),
    /Transfer owned/,
  );
  assert.deepEqual((await call('member', { action: 'ownership-list' })).items, []);
  const role = await call('owner', {
    action: 'role-create',
    name: 'Ownership reader',
    permissions: ['teams:read', 'ownership:read'],
  });
  const assigned = await call('owner', {
    action: 'team-member-set',
    teamId: one.id,
    revision: one.revision,
    userId: 'member',
    roleId: role.id,
  });
  assert.equal((await call('member', { action: 'ownership-list' })).items[0].teamId, one.id);
  assert.equal((await call('member', { action: 'ownership-list' }, ['a'])).items.length, 0);
  const transferred = await call('owner', assign(two.id, 1));
  assert.equal(transferred.id, first.id);
  assert.equal(transferred.revision, 2);
  assert.equal(
    (await call('owner', { action: 'team-archive', teamId: one.id, revision: assigned.revision }))
      .archived,
    true,
  );
});

test('native owning team resource decisions deny missing, foreign, revoked and unassigned roles', async () => {
  const store = new MemoryIdentityStore();
  const realm = 'platform';
  const org = {
    id: 'org',
    ownerId: 'owner',
    members: { owner: 'org-owner', member: 'org-member' },
  };
  await store.put(realm, 'users', { id: 'member', enabled: true });
  const call = (actor, op, allowedProjects = ['a']) =>
    store.transaction(realm, (tx) =>
      organizationTeamOperation({ tx, realm, org, actor, allowedProjects, op, now: 1 }),
    );
  const check = (permission, projectId = 'a') => ({
    action: 'project-access',
    projectId,
    permission,
  });
  assert.deepEqual(await call('owner', check('catalog:read')), { allowed: false });
  const team = await call('owner', { action: 'team-create', name: 'Team', projects: ['a'] });
  await call('owner', { action: 'ownership-assign', projectId: 'a', teamId: team.id, revision: 0 });
  const role = await call('owner', {
    action: 'role-create',
    name: 'Reader',
    permissions: ['teams:read', 'catalog:read'],
  });
  const updated = await call('owner', {
    action: 'team-member-set',
    teamId: team.id,
    revision: 1,
    userId: 'member',
    roleId: role.id,
  });
  assert.deepEqual(await call('member', check('catalog:read')), { allowed: true });
  assert.deepEqual(await call('member', check('catalog:write')), { allowed: false });
  assert.deepEqual(await call('member', check('catalog:read', 'foreign')), { allowed: false });
  await call('owner', {
    action: 'team-member-remove',
    teamId: team.id,
    revision: updated.revision,
    userId: 'member',
  });
  assert.deepEqual(await call('member', check('catalog:read')), { allowed: false });
});

test('direct project role assignment is scoped, revision fenced, deny-first and revoked with membership', async () => {
  const store = new MemoryIdentityStore();
  const realm = 'platform';
  const org = {
    id: 'org',
    ownerId: 'owner',
    members: { owner: 'org-owner', member: 'org-member' },
  };
  await store.put(realm, 'users', { id: 'member', enabled: true });
  const call = (actor, op, allowedProjects = ['a', 'b']) =>
    store.transaction(realm, (tx) =>
      organizationTeamOperation({ tx, realm, org, actor, allowedProjects, op, now: 1 }),
    );
  const team = await call('owner', { action: 'team-create', name: 'Team', projects: ['a'] });
  await call('owner', { action: 'ownership-assign', projectId: 'a', teamId: team.id, revision: 0 });
  const role = await call('owner', {
    action: 'role-create',
    name: 'Writer',
    permissions: ['teams:read', 'catalog:read', 'catalog:write'],
  });
  const set = {
    action: 'project-role-set',
    projectId: 'a',
    userId: 'member',
    roleId: role.id,
    deny: ['catalog:write'],
    revision: 0,
  };
  await assert.rejects(call('member', set), /administrator/);
  await assert.rejects(call('owner', set, ['b']), /outside/);
  const binding = await call('owner', set);
  const review = { action: 'project-access-review', projectId: 'a', userId: 'member' };
  const snapshot = await call('owner', review);
  assert.equal(snapshot.coverage, 'native-resource-policy');
  assert.equal(snapshot.decisions.find((d) => d.permission === 'catalog:read').allowed, true);
  assert.equal(snapshot.decisions.find((d) => d.permission === 'catalog:write').allowed, false);
  await assert.rejects(call('member', review), /administrator/);
  await assert.rejects(call('owner', review, ['b']), /unavailable/);
  await assert.rejects(call('owner', { ...review, userId: 'foreign' }), /unavailable/);
  await store.put(realm, 'users', { id: 'member', enabled: false });
  assert.ok((await call('owner', review)).decisions.every((d) => !d.allowed));
  await store.put(realm, 'users', { id: 'member', enabled: true });
  const check = (permission, projectId = 'a') =>
    call('member', { action: 'project-access', projectId, permission });
  assert.deepEqual(await check('catalog:read'), { allowed: true });
  assert.deepEqual(await check('catalog:write'), { allowed: false });
  assert.deepEqual(await check('catalog:read', 'b'), { allowed: false });
  await assert.rejects(call('owner', set), /changed/);
  await assert.rejects(
    call('owner', { action: 'role-archive', roleId: role.id, revision: 1 }),
    /active project assignments/,
  );
  await assert.rejects(
    call(
      'owner',
      {
        action: 'role-update',
        roleId: role.id,
        revision: 1,
        name: 'New',
        permissions: ['teams:read'],
      },
      ['b'],
    ),
    /outside/,
  );
  await store.transaction(realm, (tx) => removeOrganizationTeamMember(tx, realm, org.id, 'member'));
  assert.deepEqual(await check('catalog:read'), { allowed: false });
  assert.ok((await call('owner', review)).decisions.every((d) => !d.allowed));
  const page = await call('owner', { action: 'project-role-list', projectId: 'a' });
  assert.equal(page.items[0].id, binding.id);
  assert.equal(page.items[0].revoked, true);
  assert.equal(page.items[0].revision, 2);
});

test('canonical ownership is unique across organizations and directory reads respect project and member scope', async () => {
  const store = new MemoryIdentityStore(),
    realm = 'platform';
  const org = {
    id: 'org-a',
    ownerId: 'owner',
    members: { owner: 'org-owner', member: 'org-member' },
  };
  await store.put(realm, 'users', { id: 'member', enabled: true });
  const call = (actor, op, allowedProjects = ['a'], organization = org) =>
    store.transaction(realm, (tx) =>
      organizationTeamOperation({
        tx,
        realm,
        org: organization,
        actor,
        allowedProjects,
        op,
        now: 1,
      }),
    );
  const team = await call('owner', { action: 'team-create', name: 'Platform', projects: ['a'] });
  await call('owner', { action: 'ownership-assign', projectId: 'a', teamId: team.id, revision: 0 });
  const owner = await call('owner', { action: 'ownership-detail', projectId: 'a' });
  assert.equal(owner.team.id, team.id);
  assert.equal(owner.revision, 1);
  const search = { action: 'team-search', projectId: 'a', search: 'plat' };
  assert.deepEqual((await call('owner', search)).items, [{ id: team.id, name: 'Platform' }]);
  assert.deepEqual((await call('member', search)).items, []);
  await assert.rejects(
    call('member', { action: 'ownership-detail', projectId: 'a' }),
    /unavailable/,
  );
  const foreign = { ...org, id: 'org-b' };
  const other = await call(
    'owner',
    { action: 'team-create', name: 'Other', projects: ['a'] },
    ['a'],
    foreign,
  );
  await assert.rejects(
    call(
      'owner',
      { action: 'ownership-assign', projectId: 'a', teamId: other.id, revision: 0 },
      ['a'],
      foreign,
    ),
    /another organization/,
  );
});

test('temporary project resource approvals respect deny precedence, independent review, expiry and binding revision', async () => {
  const store = new MemoryIdentityStore(),
    realm = 'platform';
  const org = {
    id: 'org',
    ownerId: 'owner',
    members: { owner: 'org-owner', member: 'org-member' },
  };
  await store.put(realm, 'users', { id: 'member', enabled: true });
  let now = 1,
    bindingRevisions = { a: 1 };
  const call = (actor, op) =>
    store.transaction(realm, (tx) =>
      organizationTeamOperation({
        tx,
        realm,
        org,
        actor,
        allowedProjects: ['a'],
        bindingRevisions,
        op,
        now,
      }),
    );
  const team = await call('owner', { action: 'team-create', name: 'Owner', projects: ['a'] });
  await call('owner', { action: 'ownership-assign', projectId: 'a', teamId: team.id, revision: 0 });
  const request = () =>
    call('member', {
      action: 'project-permission-request',
      projectId: 'a',
      permission: 'catalog:read',
      reason: 'Review catalog',
    });
  const check = () =>
    call('member', { action: 'project-access', projectId: 'a', permission: 'catalog:read' });
  const first = await request();
  assert.deepEqual(await check(), { allowed: false });
  await assert.rejects(
    call('member', { action: 'project-permission-approve', requestId: first.id, revision: 1 }),
    /administrator/,
  );
  await call('owner', { action: 'project-permission-approve', requestId: first.id, revision: 1 });
  assert.deepEqual(await check(), { allowed: true });
  const deny = await call('owner', {
    action: 'project-role-set',
    projectId: 'a',
    userId: 'member',
    roleId: null,
    deny: ['catalog:read'],
    revision: 0,
  });
  assert.deepEqual(await check(), { allowed: false });
  await call('owner', { action: 'project-role-revoke', bindingId: deny.id, revision: 1 });
  assert.deepEqual(await check(), { allowed: true });
  bindingRevisions = { a: 2 };
  assert.deepEqual(await check(), { allowed: false });
  const second = await request();
  await call('owner', { action: 'project-permission-approve', requestId: second.id, revision: 1 });
  now += 28800000;
  assert.deepEqual(await check(), { allowed: false });
  const third = await request();
  await call('owner', { action: 'project-permission-approve', requestId: third.id, revision: 1 });
  await store.transaction(realm, (tx) => removeOrganizationTeamMember(tx, realm, org.id, 'member'));
  assert.deepEqual(await check(), { allowed: false });
});
