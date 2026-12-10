import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  nativeDirectory,
  nativeResourceAllowed,
  resourcePermission,
} from '../platforms/podium/src/server/middleware/native-resource-policy.ts';

test('native policy maps resource operations and fails closed on denied or malformed responses', async () => {
  assert.deepEqual(resourcePermission('POST', '/projects/a/catalog-components/c/archive'), {
    project: 'a',
    permission: 'catalog:archive',
  });
  assert.deepEqual(resourcePermission('POST', '/projects/a/software-releases/r'), {
    project: 'a',
    permission: 'releases:publish',
  });
  const actor = {
    id: 'sso:user',
    role: 'editor',
    projects: ['a'],
    environments: ['shared'],
    organizationEnforced: true,
    platformOrganizations: [{ id: 'org', projects: ['a'], role: 'org-member', name: 'Org' }],
  };
  const path = '/projects/a/applications';
  let response = { status: 200, data: { allowed: true } };
  const enterprise = {
    organizationAdminEnabled: true,
    async organizationOperation(auth, org, op, projects) {
      assert.equal(org, 'org');
      assert.deepEqual(op, {
        action: 'project-access',
        projectId: 'a',
        permission: 'applications:write',
      });
      assert.deepEqual(projects, ['a']);
      return response;
    },
  };
  assert.equal(
    await nativeResourceAllowed(enterprise, actor, 'Bearer fixture', 'POST', path),
    true,
  );
  response = { status: 200, data: { allowed: 'true' } };
  assert.equal(
    await nativeResourceAllowed(enterprise, actor, 'Bearer fixture', 'POST', path),
    false,
  );
  assert.equal(await nativeResourceAllowed(enterprise, actor, undefined, 'POST', path), false);
  assert.equal(
    await nativeResourceAllowed(
      enterprise,
      actor,
      'Bearer fixture',
      'POST',
      '/projects/b/applications',
    ),
    false,
  );
});

test('native directory validates owner and team projections and fails closed on missing membership', async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const actor = {
    id: 'sso:user',
    role: 'viewer',
    projects: ['a'],
    environments: ['shared'],
    organizationEnforced: true,
    platformOrganizations: [{ id: 'org', projects: ['a'], role: 'org-member', name: 'Org' }],
  };
  let result = {
    status: 200,
    data: {
      organizationId: 'org',
      projectId: 'a',
      revision: 1,
      team: { id, name: 'Platform', revision: 1 },
    },
  };
  const directory = nativeDirectory(
    {
      organizationAdminEnabled: true,
      async organizationOperation() {
        return result;
      },
    },
    actor,
    'Bearer fixture',
  );
  assert.equal((await directory.owner('a')).team.id, id);
  assert.equal(await directory.owner('b'), null);
  result = { status: 200, data: { ...result.data, organizationId: 'foreign' } };
  assert.equal(await directory.owner('a'), null);
  result = {
    status: 200,
    data: { items: [{ id, name: 'Platform', members: ['private'] }], next: null },
  };
  assert.deepEqual(await directory.search('a', 'plat', ''), {
    items: [{ id, name: 'Platform' }],
    next: null,
  });
  result = { status: 503, data: {} };
  assert.deepEqual(await directory.search('a', 'plat', ''), { items: [], next: null });
});

test('application journey checks linked release read permission and fails closed on alternate export', async () => {
  const actor = {
    id: 'sso:user',
    role: 'viewer',
    projects: ['a'],
    environments: ['shared'],
    organizationEnforced: true,
    platformOrganizations: [{ id: 'org', projects: ['a'], role: 'org-member', name: 'Org' }],
  };
  const permissions = [];
  let releaseAllowed = false;
  const enterprise = {
    organizationAdminEnabled: true,
    async organizationOperation(_authorization, organization, operation, projects) {
      assert.equal(organization, 'org');
      assert.deepEqual(projects, ['a']);
      permissions.push(operation.permission);
      return {
        status: 200,
        data: { allowed: operation.permission === 'applications:read' || releaseAllowed },
      };
    },
  };
  const journey = '/projects/a/applications/app/journey';
  assert.equal(
    await nativeResourceAllowed(enterprise, actor, 'Bearer fixture', 'GET', journey),
    false,
  );
  assert.deepEqual(permissions, ['applications:read', 'releases:read']);
  permissions.length = 0;
  assert.equal(
    await nativeResourceAllowed(
      enterprise,
      actor,
      'Bearer fixture',
      'GET',
      '/projects/a/applications/app',
    ),
    true,
  );
  assert.deepEqual(permissions, ['applications:read']);
  releaseAllowed = true;
  permissions.length = 0;
  assert.equal(
    await nativeResourceAllowed(enterprise, actor, 'Bearer fixture', 'HEAD', journey + '/'),
    true,
  );
  assert.deepEqual(permissions, ['applications:read', 'releases:read']);
});

test('release evidence is not exposed through application wizard or scorecard alternate paths', async () => {
  const actor = {
    id: 'sso:user',
    role: 'editor',
    projects: ['a'],
    environments: ['shared', 'production'],
    organizationEnforced: true,
    platformOrganizations: [{ id: 'org', projects: ['a'], role: 'org-member', name: 'Org' }],
  };
  const seen = [];
  const enterprise = {
    organizationAdminEnabled: true,
    async organizationOperation(_auth, _org, operation) {
      seen.push(operation.permission);
      return { status: 200, data: { allowed: operation.permission !== 'releases:read' } };
    },
  };
  for (const [method, path] of [
    ['GET', '/projects/a/applications/app/wizard'],
    ['GET', '/projects/a/applications/app/wizard/candidates'],
    ['POST', '/projects/a/applications/app/wizard/review'],
    ['POST', '/projects/a/applications/app/bind'],
    ['POST', '/projects/a/applications/app/start'],
    ['GET', '/projects/a/scorecards/production/release/release-id'],
  ]) {
    seen.length = 0;
    assert.equal(
      await nativeResourceAllowed(enterprise, actor, 'Bearer fixture', method, path),
      false,
    );
    assert.ok(seen.includes('releases:read'));
  }
  assert.equal(
    await nativeResourceAllowed(
      enterprise,
      actor,
      'Bearer fixture',
      'GET',
      '/projects/a/applications/app/wizard/targets',
    ),
    true,
  );
});
