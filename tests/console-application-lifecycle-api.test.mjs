import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'vitest';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';

test('application metadata HTTP endpoints enforce project, owner, viewer and host-driver fences', async () => {
  const store = new ConsoleStore(':memory:');
  store.addProject({ id: 'alpha', name: 'Alpha' });
  store.addProject({ id: 'beta', name: 'Beta' });
  const admin = randomBytes(32).toString('base64url');
  const delegates = ['owner', 'viewer', 'other', 'foreign'].map((id) => {
    const token = randomBytes(32).toString('base64url');
    return {
      id,
      token,
      role: id === 'viewer' ? 'viewer' : 'editor',
      projects: [id === 'foreign' ? 'beta' : 'alpha'],
      environments: ['shared'],
      tokenSha256: createHash('sha256').update(token).digest('hex'),
    };
  });
  const [owner, viewer, other, foreign] = delegates.map((x) => x.token);
  const server = createConsoleApp({
    store,
    token: admin,
    operators: delegates.map(({ token: _token, ...grant }) => grant),
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port + '/api';
  const request = (token, path, body) =>
    fetch(origin + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const base = '/projects/alpha/applications';
  const body = {
    id: 'sample',
    name: 'sample',
    team: 'platform',
    description: 'Example',
    tags: ['node'],
  };
  try {
    assert.equal(
      (
        await request(owner, '/projects/alpha/developer-teams', {
          id: 'platform',
          name: 'Platform',
        })
      ).status,
      201,
    );
    assert.equal((await request(viewer, base, body)).status, 403);
    assert.equal((await request(other, base, body)).status, 403);
    assert.equal((await request(foreign, base, body)).status, 403);
    assert.equal((await request(owner, base, body)).status, 201);
    assert.equal((await request(owner, base, body)).status, 409);
    assert.equal(
      (await request(owner, base + '/sample/transition', { revision: 1, state: 'ready' })).status,
      409,
    );
    const page = await (await request(viewer, base + '?tag=node')).json();
    assert.equal(page.items[0].id, 'sample');
    assert.equal((await request(foreign, base + '/sample')).status, 403);
    assert.equal(
      (await request(owner, '/projects/alpha/application-operations/unknown/advance', {})).status,
      403,
    );
    assert.equal(
      (await request(admin, '/projects/alpha/application-operations/unknown/advance', {})).status,
      503,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});
