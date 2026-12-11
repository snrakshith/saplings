import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'vitest';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';

test('catalog API applies project, shared environment, role and revision fences', async () => {
  const store = new ConsoleStore(':memory:');
  for (const id of ['alpha', 'beta']) store.addProject({ id, name: id });
  const admin = randomBytes(32).toString('base64url');
  const delegates = ['editor', 'operator', 'viewer', 'restricted'].map((id) => {
    const token = randomBytes(32).toString('base64url');
    return {
      id,
      token,
      role: id === 'restricted' ? 'editor' : id,
      projects: ['alpha'],
      environments: [id === 'restricted' ? 'development' : 'shared'],
      tokenSha256: createHash('sha256').update(token).digest('hex'),
    };
  });
  const server = createConsoleApp({
    store,
    token: admin,
    operators: delegates.map(({ token: _token, ...grant }) => grant),
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port + '/api';
  const [editor, operator, viewer, restricted] = delegates.map((item) => item.token);
  const base = '/projects/alpha/catalog-components';
  const request = (token, path, body) =>
    fetch(origin + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const input = (id) => ({ id, name: id, kind: 'service', owner: 'platform' });
  try {
    assert.equal((await request(viewer, base, input('a'))).status, 403);
    assert.equal((await request(restricted, base, input('a'))).status, 403);
    assert.equal((await request(editor, base.replace('alpha', 'beta'), input('a'))).status, 403);
    assert.equal((await request(editor, base, input('a'))).status, 201);
    assert.equal((await request(editor, base, input('b'))).status, 201);
    assert.equal((await request(viewer, base)).status, 200);
    assert.equal((await request(viewer, base.replace('alpha', 'beta'))).status, 403);
    const dependencyPath = base + '/a/dependencies';
    assert.equal(
      (await request(operator, dependencyPath, { revision: 1, targets: ['b'] })).status,
      403,
    );
    assert.equal(
      (await request(editor, dependencyPath, { revision: 1, targets: ['b'] })).status,
      200,
    );
    assert.equal((await request(editor, dependencyPath, { revision: 1, targets: [] })).status, 409);
    assert.equal(
      (await request(editor, base + '/b/dependencies', { revision: 1, targets: ['a'] })).status,
      409,
    );
    const consumers = await (await request(viewer, base + '/b/incoming')).json();
    assert.equal(consumers.items[0].id, 'a');
    assert.equal((await request(editor, base + '/a/archive', { revision: 2 })).status, 403);
    assert.equal((await request(operator, base + '/b/archive', { revision: 1 })).status, 409);
    assert.equal((await request(operator, base + '/a/archive', { revision: 2 })).status, 200);
    assert.equal((await request(operator, base + '/b/archive', { revision: 1 })).status, 200);
    const deps = await (await request(viewer, base + '/a/outgoing')).json();
    assert.equal(deps.items[0].risk, 'archived');
    assert.ok(
      store
        .consoleAudit({ project: 'alpha' })
        .some((row) => row.action === 'catalog.component.dependencies'),
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});

test('catalog ownership audit uses the injected asynchronous audit repository', async () => {
  const store = new ConsoleStore(':memory:');
  store.addProject({ id: 'alpha', name: 'Alpha' });
  const token = randomBytes(32).toString('base64url'),
    events = [];
  const auditRepository = {
    async appendConsoleAudit(event) {
      await Promise.resolve();
      events.push({ ...event });
    },
    async consoleAudit() {
      return [];
    },
  };
  const server = createConsoleApp({ store, token, auditRepository }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin =
    'http://127.0.0.1:' + server.address().port + '/api/projects/alpha/catalog-components';
  const headers = { authorization: 'Bearer ' + token, 'content-type': 'application/json' };
  try {
    const created = await fetch(origin, {
      method: 'POST',
      headers,
      body: JSON.stringify({ id: 'a', name: 'a', kind: 'service', owner: 'missing' }),
    });
    assert.equal(created.status, 201);
    const response = await fetch(origin + '/a/ownership', { headers });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).state, 'unavailable');
    const own = events.filter((e) => e.action === 'catalog.component.ownership');
    // Middleware can use the same action, so select the route's dedicated request ID.
    assert.ok(
      own.some(
        (e) =>
          e.status === null && own.some((o) => o.requestId === e.requestId && o.status === 404),
      ),
    );
    assert.equal(
      store.consoleAudit().some((e) => e.action === 'catalog.component.ownership'),
      false,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});
