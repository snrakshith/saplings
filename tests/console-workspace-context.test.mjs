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
