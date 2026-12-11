import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { test } from 'vitest';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import { createConfigReader } from '../packages/uikit/dist/remote-config/browser.js';
import { createServiceAuth } from '../platforms/podium/templates/starter/backend/src/services/auth.ts';
import { configRoutes } from '../platforms/podium/templates/starter/backend/src/services/config-routes.ts';
import {
  createServices,
  starterScope,
  publicTenantId,
} from '../platforms/podium/templates/starter/backend/src/services/runtime.ts';

test('Batch 43: configuration review, restoration, public ETag and private HTTP isolation', async () => {
  const services = createServices(new InMemoryStore(), { reviewPolicy: 'distinct-reviewer' });
  const principal = (userId, tenantId = starterScope.tenantId) => ({
    userId,
    tenantId,
    roles: [],
    permissions: ['config:read', 'config:edit', 'config:review', 'config:public'],
  });
  const actors = new Map([
    ['author', principal('author')],
    ['reviewer', principal('reviewer')],
    ['foreign', principal('foreign', 'unrelated-tenant')],
  ]);
  const auth = createServiceAuth(
    {
      bearer: async (token) => actors.get(token),
      session: async () => undefined,
      signIn: async () => {
        throw new Error('Not used in this fixture');
      },
    },
    'fixture-secret-not-for-production-1234567890',
    false,
  );
  const app = express();
  app.use(express.json());
  app.use(configRoutes(services, auth, starterScope, publicTenantId));
  app.use((err, _req, res, _next) => res.status(err.status ?? 500).json({ error: err.message }));
  const server = app.listen(0, '127.0.0.1');
  try {
    if (!server.listening) await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    const read = (path, headers = {}) => fetch(base + path, { headers });
    const change = (actor, key, action, revision, extra = {}) =>
      fetch(base + '/api/services/config/' + key, {
        method: 'POST',
        headers: { authorization: 'Bearer ' + actor, 'content-type': 'application/json' },
        body: JSON.stringify({ action, revision, ...extra }),
      });
    async function expectChange(actor, key, action, revision, extra = {}) {
      const response = await change(actor, key, action, revision, extra);
      const value = await response.json();
      assert.equal(response.status, 200, action + ': ' + JSON.stringify(value));
      return value;
    }
    const publicPath = '/api/public/config/welcome';
    assert.equal((await read(publicPath)).status, 404);
    await expectChange('author', 'welcome', 'save', 0, { value: { message: 'first' } });
    const submitted = await expectChange('author', 'welcome', 'submit', 1);
    assert.equal(submitted.state, 'submitted');
    assert.equal((await read(publicPath)).status, 404);
    assert.equal((await change('author', 'welcome', 'approve', 1)).status, 403);
    assert.equal((await change('foreign', 'welcome', 'approve', 1)).status, 403);
    await expectChange('reviewer', 'welcome', 'approve', 1);

    const initial = await read(publicPath);
    assert.equal(initial.status, 200);
    assert.equal(initial.headers.get('cache-control'), 'public, no-cache');
    const etag = initial.headers.get('etag');
    assert.ok(etag);
    assert.deepEqual(await initial.json(), { value: { message: 'first' }, revision: 1 });
    const conditional = await read(publicPath, { 'If-None-Match': etag });
    assert.equal(conditional.status, 304);
    assert.equal(conditional.headers.get('etag'), etag);
    assert.equal(await conditional.text(), '');

    const statuses = [];
    const reader = createConfigReader(
      base + publicPath,
      { message: 'fallback' },
      {
        refreshMs: 100,
        fetch: async (url, options) => {
          const response = await fetch(url, options);
          statuses.push(response.status);
          return response;
        },
      },
    );
    assert.deepEqual(await reader.read(0), { message: 'first' });
    assert.deepEqual(await reader.read(120), { message: 'first' });
    assert.deepEqual(statuses, [200, 304]);

    await expectChange('author', 'welcome', 'save', 1, { value: { message: 'rejected' } });
    await expectChange('author', 'welcome', 'submit', 2);
    await expectChange('reviewer', 'welcome', 'reject', 2);
    assert.equal((await change('reviewer', 'welcome', 'approve', 2)).status, 409);
    assert.equal((await read(publicPath, { 'If-None-Match': etag })).status, 304);
    await expectChange('author', 'welcome', 'restore', 2, { from: 1, expectedPublished: 1 });
    await expectChange('author', 'welcome', 'submit', 3);
    await expectChange('reviewer', 'welcome', 'approve', 3);
    const restored = await read(publicPath, { 'If-None-Match': etag });
    assert.equal(restored.status, 200);
    assert.notEqual(restored.headers.get('etag'), etag);
    assert.deepEqual(await restored.json(), { value: { message: 'first' }, revision: 3 });

    await expectChange('author', 'workspace', 'save', 0, { value: { message: 'private-fixture' } });
    await expectChange('author', 'workspace', 'submit', 1);
    await expectChange('reviewer', 'workspace', 'approve', 1);
    const privateRead = await read('/api/config/workspace', { authorization: 'Bearer author' });
    assert.equal(privateRead.status, 200);
    assert.equal(privateRead.headers.get('cache-control'), 'private, no-cache');
    assert.deepEqual(await privateRead.json(), {
      value: { message: 'private-fixture' },
      revision: 1,
    });
    assert.equal((await read('/api/config/workspace')).status, 401);
    assert.equal(
      (await read('/api/config/workspace', { authorization: 'Bearer foreign' })).status,
      403,
    );
    for (const headers of [{}, { authorization: 'Bearer author' }]) {
      const denied = await read('/api/public/config/workspace', headers);
      assert.equal(denied.status, 404);
      assert.ok(!(await denied.text()).includes('private-fixture'));
    }
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
