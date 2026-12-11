import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'vitest';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';

test('mounted template routes preserve reviewed source and hide draft versions from delegates', async () => {
  const admin = randomBytes(32).toString('hex'),
    viewer = randomBytes(32).toString('hex');
  const store = new ConsoleStore(':memory:');
  store.addProject({ id: 'portal', name: 'Portal' });
  const server = createConsoleApp({
    store,
    token: admin,
    operators: [
      {
        id: 'viewer',
        role: 'viewer',
        projects: ['portal'],
        tokenSha256: createHash('sha256').update(viewer).digest('hex'),
      },
    ],
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const call = (token, path, body) =>
    fetch('http://127.0.0.1:' + server.address().port + '/api/batch-9' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  try {
    assert.equal((await call(viewer, '/usage')).status, 403);
    const catalog = await call(viewer, '/templates');
    assert.equal(catalog.status, 200);
    const templates = await catalog.json();
    const template = templates.find((t) => t.id === 'react' && !t.category);
    assert.ok(template);
    const parameters = { name: 'audit-app', references: [] };
    const previewResponse = await call(viewer, '/preview', { id: template.id, parameters });
    assert.equal(previewResponse.status, 200);
    const preview = await previewResponse.json();
    assert.match(preview.digest, /^[a-f0-9]{64}$/);
    const input = {
      id: template.id,
      version: '1.0.0',
      parameters,
      expectedDigest: preview.digest,
      expectedReviewSha256: preview.evidence.reviewSha256,
    };
    assert.equal((await call(viewer, '/versions', input)).status, 403);
    assert.equal(
      (await call(admin, '/versions', { ...input, expectedDigest: '0'.repeat(64) })).status,
      409,
    );
    assert.equal(
      (await call(admin, '/versions', { ...input, expectedReviewSha256: '0'.repeat(64) })).status,
      409,
    );
    const draft = await call(admin, '/versions', input);
    assert.equal(draft.status, 201);
    const version = await draft.json();
    const path = '/versions/' + template.id + '/1.0.0';
    assert.equal(version.state, 'draft');
    assert.deepEqual(await (await call(viewer, '/versions')).json(), []);
    assert.equal((await call(viewer, path)).status, 403);
    assert.equal((await call(viewer, path + '/source', {})).status, 403);
    const review = {
      action: 'approve',
      revision: version.revision,
      details: { reviewSha256: preview.evidence.reviewSha256 },
    };
    assert.deepEqual(await (await call(viewer, '/versions?purpose=golden-path')).json(), []);
    assert.equal(
      (
        await call(admin, path + '/lifecycle', {
          ...review,
          details: { reviewSha256: '0'.repeat(64) },
        })
      ).status,
      409,
    );
    if (!preview.evidence.sourceCommit) {
      assert.equal((await call(admin, path + '/lifecycle', review)).status, 409);
      return; // exported/dirty build cannot certify source commit
    }
    assert.equal((await call(admin, path + '/lifecycle', review)).status, 200);
    assert.equal((await call(admin, path + '/lifecycle', review)).status, 409);
    assert.equal((await (await call(viewer, '/versions?purpose=golden-path')).json()).length, 1);
    const published = await (await call(viewer, path)).json();
    assert.equal(published.digest, preview.digest);
    const archiveResponse = await call(viewer, path + '/source', {});
    assert.equal(archiveResponse.status, 200);
    const archive = await archiveResponse.json();
    assert.equal(
      createHash('sha256').update(Buffer.from(archive.base64, 'base64')).digest('hex'),
      archive.sha256,
    );
    assert.equal(archive.manifest.planSha256, preview.digest);
    const second = await (await call(viewer, path + '/source', {})).json();
    assert.equal(second.sha256, archive.sha256);
    const bad = { files: [{ path: '../escape', content: 'no' }], commands: [], notes: [] };
    assert.equal(
      (
        await call(viewer, '/source', {
          plan: bad,
          expectedDigest: createHash('sha256').update(JSON.stringify(bad)).digest('hex'),
        })
      ).status,
      400,
    );
    assert.equal(
      (await call(viewer, path + '/lifecycle', { action: 'retire', revision: 2 })).status,
      403,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});
