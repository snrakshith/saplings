import assert from 'node:assert/strict';
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'vitest';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';

test('self-service API: existing categories, scoped admin, mock-only full path and legacy compatibility', async () => {
  const store = new ConsoleStore(':memory:');
  store.addProject({ id: 'legacy', name: 'Legacy' });
  const admin = randomBytes(32).toString('base64url'),
    viewer = randomBytes(32).toString('base64url');
  const server = createConsoleApp({
    store,
    token: admin,
    projectProvisioningOwners: ['example-org'],
    projectProvisioningMock: true,
    operators: [
      {
        id: 'viewer',
        role: 'viewer',
        projects: ['legacy'],
        tokenSha256: createHash('sha256').update(viewer).digest('hex'),
      },
    ],
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port + '/api';
  const request = (token, path, body) =>
    fetch(origin + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const base = '/project-provisioning';
  try {
    assert.equal((await request(viewer, base + '/options')).status, 403);
    const configuration = await (await request(admin, base + '/options')).json();
    assert.equal(configuration.liveEnabled, false);
    assert.equal((await request(viewer, '/projects/legacy/provisioning')).status, 200);
    assert.equal(await (await request(viewer, '/projects/legacy/provisioning')).json(), null);
    assert.equal((await request(viewer, '/projects/unrelated/provisioning')).status, 403);
    assert.deepEqual(
      configuration.templates.map((t) => t.id),
      ['api-as-a-service', 'internal-enterprise-tools', 'mobile-saas'],
    );
    for (const [index, category] of configuration.templates.entries()) {
      const id = 'api-fixture-' + index;
      const input = {
        id,
        name: id,
        category: category.id,
        foundation: category.foundation,
        owner: 'example-org',
        repository: id,
        visibility: 'private',
      };
      assert.equal(
        (await request(admin, base + '/preview', { ...input, category: 'custom' })).status,
        400,
      );
      assert.equal(
        (await request(admin, base + '/preview', { ...input, owner: 'other-org' })).status,
        403,
      );
      const reviewed = await request(admin, base + '/preview', input);
      assert.equal(reviewed.status, 201);
      const plan = await reviewed.json(),
        payload = { previewId: plan.id, digest: plan.digest, idempotencyKey: randomUUID() };
      assert.equal((await request(admin, base + '/operations', payload)).status, 503);
      assert.equal((await request(viewer, base + '/mock-pipeline', payload)).status, 403);
      const result = await request(admin, base + '/mock-pipeline', payload);
      assert.equal(result.status, 200);
      const operation = await result.json();
      assert.equal(operation.mode, 'mock');
      assert.equal(operation.state, 'succeeded');
      assert.equal(await (await request(admin, '/projects/' + id + '/provisioning')).json(), null);
      assert.equal((await request(viewer, base + '/mock-pipeline/' + operation.id)).status, 403);
      const replay = await (await request(admin, base + '/mock-pipeline', payload)).json();
      assert.equal(replay.id, operation.id);
    }
    assert.equal(
      (await request(admin, '/projects', { id: 'new-legacy', name: 'New legacy' })).status,
      201,
    );
    assert.deepEqual(
      store
        .projects()
        .map((p) => p.id)
        .sort(),
      ['legacy', 'new-legacy'],
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});
