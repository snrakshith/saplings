import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  restoreWorkspaceContext,
  workspaceEnvironments,
} from '../console/src/web/app/workspace-context.ts';

test('restored scope is constrained by the current grant and inventory', () => {
  const projects = [{ id: 'alpha', name: 'Alpha', tenants: [{ id: 'north', name: 'North' }] }];
  const operator = { id: 'editor', role: 'editor', environments: ['staging'] };
  assert.deepEqual(workspaceEnvironments(operator), ['staging']);
  assert.deepEqual(
    restoreWorkspaceContext(projects, operator, {
      projectId: 'foreign',
      tenantId: 'south',
      environment: 'production',
    }),
    { projectId: 'alpha', tenantId: 'north', environment: '' },
  );
  assert.deepEqual(
    restoreWorkspaceContext(projects, operator, {
      projectId: 'alpha',
      tenantId: 'north',
      environment: 'staging',
    }),
    { projectId: 'alpha', tenantId: 'north', environment: 'staging' },
  );
});


test('workspace preferences intersect project-specific and global environment ceilings', () => {
  const projects = [
    { id: 'alpha', name: 'Alpha', tenants: [] },
    { id: 'beta', name: 'Beta', tenants: [] },
  ];
  const operator = {
    id: 'editor', role: 'editor', environments: ['staging', 'production'],
    projectEnvironments: { alpha: ['staging'], beta: ['production', 'development'] },
  };
  assert.deepEqual(workspaceEnvironments(operator, 'alpha'), ['staging']);
  assert.deepEqual(workspaceEnvironments(operator, 'beta'), ['production']);
  assert.equal(restoreWorkspaceContext(projects, operator, { projectId: 'beta', environment: 'staging' }).environment, '');
  assert.equal(restoreWorkspaceContext(projects, operator, { projectId: 'beta', environment: 'production' }).environment, 'production');
});
