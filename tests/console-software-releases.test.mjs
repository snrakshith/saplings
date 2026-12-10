import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'vitest';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';

test('software releases bind canonical generation, project scope and independent publication', async () => {
  const admin = randomBytes(32).toString('base64url');
  const editor = randomBytes(32).toString('base64url');
  const operator = randomBytes(32).toString('base64url');
  const viewer = randomBytes(32).toString('base64url');
  const store = new ConsoleStore(':memory:');
  for (const id of ['alpha', 'beta']) store.addProject({ id, name: id });
  store.developerTeams.create(
    'alpha',
    { id: 'local-admin', role: 'admin', projects: [] },
    { id: 'platform', name: 'Platform' },
  );
  store.developerTeams.create(
    'beta',
    { id: 'local-admin', role: 'admin', projects: [] },
    { id: 'foreign', name: 'Foreign' },
  );
  const operators = [
    ['editor', editor],
    ['operator', operator],
    ['viewer', viewer],
  ].map(([role, token]) => ({
    id: 'catalog-' + role,
    role,
    projects: ['alpha'],
    environments: ['shared'],
    tokenSha256: createHash('sha256').update(token).digest('hex'),
  }));
  const server = createConsoleApp({ store, token: admin, operators }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port + '/api';
  const call = (token, path, body) =>
    fetch(origin + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const base = '/projects/alpha/software-releases';
  try {
    const name = 'catalog-test';
    const response = await call(editor, '/developer-tools', {
      tool: 'create_application',
      arguments: { name, profile: 'node' },
    });
    assert.equal(response.status, 200);
    const plan = await response.json();
    const expectedDigest = createHash('sha256').update(JSON.stringify(plan)).digest('hex');
    const input = { name, profile: 'node', owner: 'platform', version: '1.0.0', expectedDigest };
    assert.equal((await call(viewer, base, input)).status, 403);
    assert.equal((await call(editor, base.replace('alpha', 'beta'), input)).status, 403);
    assert.equal(
      (await call(editor, base, { ...input, expectedDigest: '0'.repeat(64) })).status,
      409,
    );
    assert.equal((await call(editor, base, { ...input, owner: 'missing' })).status, 409);
    assert.equal((await call(editor, base, { ...input, owner: 'foreign' })).status, 409);
    const created = await call(editor, base, input);
    assert.equal(created.status, 201);
    const release = await created.json();
    assert.equal(release.status, 'draft');
    assert.equal(release.digest, expectedDigest);
    assert.equal(release.fileCount, plan.files.length);
    const artifact = await (await call(viewer, base + '/' + release.id + '/source')).json();
    assert.equal(artifact.manifest.planSha256, expectedDigest);
    assert.equal(
      createHash('sha256').update(Buffer.from(artifact.base64, 'base64')).digest('hex'),
      artifact.sha256,
    );
    assert.equal(
      (await call(viewer, base.replace('alpha', 'beta') + '/' + release.id + '/source')).status,
      403,
    );
    // Admin bypasses the project grant middleware, but release IDs remain project-local.
    const wrongProject = await call(
      admin,
      base.replace('alpha', 'beta') + '/' + release.id + '/source',
    );
    assert.equal(wrongProject.status, 404);
    const missing = await wrongProject.json();
    assert.equal(Object.hasOwn(missing, 'base64'), false);
    assert.equal(Object.hasOwn(missing, 'manifest'), false);
    const repeated = await (await call(viewer, base + '/' + release.id + '/source')).json();
    assert.deepEqual(repeated, artifact);
    assert.equal((await call(editor, base, input)).status, 409);
    assert.equal((await call(viewer, base)).status, 200);
    assert.equal((await call(viewer, base.replace('alpha', 'beta'))).status, 403);
    const path = base + '/' + release.id;
    assert.equal((await call(editor, path, { action: 'publish', revision: 1 })).status, 403);
    const published = await call(operator, path, { action: 'publish', revision: 1 });
    assert.equal(published.status, 200);
    assert.equal((await published.json()).status, 'published');
    assert.equal((await call(operator, path, { action: 'archive', revision: 1 })).status, 409);
    const archived = await call(operator, path, { action: 'archive', revision: 2 });
    assert.equal(archived.status, 200);
    assert.equal((await archived.json()).status, 'archived');
    assert.equal(
      (await call(operator, path.replace('alpha', 'beta'), { action: 'archive', revision: 3 }))
        .status,
      403,
    );
    const history = await call(viewer, path + '/history');
    assert.equal(history.status, 200);
    const events = await history.json();
    assert.deepEqual(
      events.items.map(({ revision, action }) => [revision, action]),
      [
        [1, 'create'],
        [2, 'publish'],
        [3, 'archive'],
      ],
    );
    assert.equal(events.next, null);
    const tail = await (await call(viewer, path + '/history?after=2')).json();
    assert.deepEqual(
      tail.items.map((event) => event.action),
      ['archive'],
    );
    assert.equal((await call(viewer, path + '/history?after=-1')).status, 400);
    assert.equal((await call(viewer, path.replace('alpha', 'beta') + '/history')).status, 403);
    for (const version of ['01.0.0', '1.0.0-01', '1.0.0-rc..1', '1234567890.0.0'])
      assert.equal((await call(editor, base, { ...input, version })).status, 400);
    const own = await call(admin, base, { ...input, version: '2.0.0' });
    const ownRelease = await own.json();
    assert.equal(own.status, 201);
    assert.equal(
      (await call(admin, base + '/' + ownRelease.id, { action: 'publish', revision: 1 })).status,
      403,
    );
    assert.ok(
      store
        .consoleAudit({ project: 'alpha' })
        .some((row) => row.action === 'software.release.transition'),
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});
