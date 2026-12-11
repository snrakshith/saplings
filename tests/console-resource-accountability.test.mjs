import { test } from 'vitest';
import assert from 'node:assert/strict';
import { resourceAccountability } from '../platforms/podium/src/server/governance/resource-accountability.ts';

test('resource inventory shares current organization ownership without fallback', async () => {
  let binding = {
    organizationId: 'org',
    projectId: 'project',
    revision: 1,
    team: { id: 'team-a', name: 'Platform', revision: 1 },
  };
  const directory = {
    enabled: true,
    async owner(project) {
      assert.equal(project, 'project');
      return binding;
    },
  };
  assert.deepEqual(await resourceAccountability(directory, 'project'), {
    state: 'verified',
    source: 'organization-project',
    ...binding,
  });
  binding = { ...binding, revision: 2, team: { id: 'team-b', name: 'Delivery', revision: 1 } };
  assert.equal((await resourceAccountability(directory, 'project')).team.id, 'team-b');
  binding = null;
  assert.deepEqual(await resourceAccountability(directory, 'project'), {
    state: 'unavailable',
    source: 'organization-project',
    projectId: 'project',
    team: null,
  });
  assert.equal(await resourceAccountability(undefined, 'project'), undefined);
  assert.equal(
    await resourceAccountability({ ...directory, enabled: false }, 'project'),
    undefined,
  );
});
