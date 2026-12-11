import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  projectEnvironment,
  restoreWorkspaceContext,
  validProjectPreferences,
  workspaceEnvironments,
} from '../platforms/podium/src/web/app/workspace/workspace-context.ts';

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
    id: 'editor',
    role: 'editor',
    environments: ['staging', 'production'],
    projectEnvironments: { alpha: ['staging'], beta: ['production', 'development'] },
  };
  assert.deepEqual(workspaceEnvironments(operator, 'alpha'), ['staging']);
  assert.deepEqual(workspaceEnvironments(operator, 'beta'), ['production']);
  assert.equal(
    restoreWorkspaceContext(projects, operator, { projectId: 'beta', environment: 'staging' })
      .environment,
    '',
  );
  assert.equal(
    restoreWorkspaceContext(projects, operator, { projectId: 'beta', environment: 'production' })
      .environment,
    'production',
  );
});

test('project preferences do not cross scope or survive grant revocation', () => {
  const projects = [
    { id: 'alpha', name: 'Alpha', tenants: [] },
    { id: 'beta', name: 'Beta', tenants: [] },
  ];
  const operator = {
    id: 'editor',
    role: 'editor',
    environments: ['staging', 'production', 'shared'],
    projectEnvironments: { alpha: ['staging', 'shared'], beta: ['production'] },
  };
  const preferences = validProjectPreferences(projects, operator, {
    alpha: 'staging',
    beta: 'production',
    removed: 'production',
    token: 'secret-not-a-preference',
  });
  assert.deepEqual(preferences, { alpha: 'staging', beta: 'production' });
  assert.equal(projectEnvironment(projects, operator, 'alpha', preferences), 'staging');
  assert.equal(projectEnvironment(projects, operator, 'beta', preferences), 'production');
  assert.equal(projectEnvironment(projects, operator, 'removed', preferences), '');
  assert.deepEqual(validProjectPreferences(projects.slice(0, 1), operator, preferences), {
    alpha: 'staging',
  });
  assert.equal(projectEnvironment(projects, operator, 'alpha', { alpha: 'production' }), 'shared');
  assert.equal(projectEnvironment(projects, operator, 'beta', { beta: 'staging' }), '');
  assert.deepEqual(validProjectPreferences(projects, operator, ['staging']), {});
  assert.equal(
    restoreWorkspaceContext(projects, operator, { projectId: 'removed', environment: 'staging' })
      .environment,
    '',
  );
});
