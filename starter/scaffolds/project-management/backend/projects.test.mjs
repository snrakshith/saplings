import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSapling, defineSaplingConfig } from '@saplings/sdk';
import { projectService } from './projects.mjs';
test('tenant separation and role enforcement in the SDK fixture', async () => {
  const sdk = createSapling(
    defineSaplingConfig({ app: { id: 'projects', environment: 'development' } }),
  );
  const service = projectService(sdk);
  const a = { tenantId: 'a', actorId: 'owner', permissions: ['projects:read', 'projects:write'] };
  const b = { tenantId: 'b', actorId: 'viewer', permissions: ['projects:read'] };
  const project = await service.create(a, { name: 'Tenant A' });
  assert.equal((await service.list(a)).length, 1);
  assert.equal((await service.list(b)).length, 0);
  await assert.rejects(service.create(b, { name: 'Denied' }));
  assert.equal((await service.list(b)).length, 0);
  assert.ok(project.id);
});
