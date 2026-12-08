import assert from 'node:assert/strict';
import { test } from 'vitest';
import { nativeResourceAllowed, resourcePermission } from '../console/src/server/middleware/native-resource-policy.ts';

test('native policy maps resource operations and fails closed on denied or malformed responses', async () => {
  assert.deepEqual(resourcePermission('POST', '/projects/a/catalog-components/c/archive'), { project: 'a', permission: 'catalog:archive' });
  assert.deepEqual(resourcePermission('POST', '/projects/a/software-releases/r'), { project: 'a', permission: 'releases:publish' });
  const actor = { id: 'sso:user', role: 'editor', projects: ['a'], environments: ['shared'], organizationEnforced: true,
    platformOrganizations: [{ id: 'org', projects: ['a'], role: 'org-member', name: 'Org' }] };
  const path = '/projects/a/applications';
  let response = { status: 200, data: { allowed: true } };
  const enterprise = { organizationAdminEnabled: true, async organizationOperation(auth, org, op, projects) {
    assert.equal(org, 'org');
    assert.deepEqual(op, { action: 'project-access', projectId: 'a', permission: 'applications:write' });
    assert.deepEqual(projects, ['a']);
    return response;
  }};
  assert.equal(await nativeResourceAllowed(enterprise, actor, 'Bearer fixture', 'POST', path), true);
  response = { status: 200, data: { allowed: 'true' } };
  assert.equal(await nativeResourceAllowed(enterprise, actor, 'Bearer fixture', 'POST', path), false);
  assert.equal(await nativeResourceAllowed(enterprise, actor, undefined, 'POST', path), false);
  assert.equal(await nativeResourceAllowed(enterprise, actor, 'Bearer fixture', 'POST', '/projects/b/applications'), false);
});
