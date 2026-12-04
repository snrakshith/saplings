import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'vitest';
import { createConsoleApp } from '../console/src/server/app.ts';
import { ConsoleStore } from '../console/src/server/store.ts';
import { createMockDeploymentProvider } from '../packages/infra/dist/index.js';

test('console infrastructure lifecycle is scoped, approved independently and persisted', async () => {
  const admin = randomBytes(32).toString('hex');
  const editor = randomBytes(32).toString('hex');
  const operator = randomBytes(32).toString('hex');
  const grant = (role, token) => ({
    id: role,
    role,
    projects: ['portal'],
    environments: ['staging'],
    tokenSha256: createHash('sha256').update(token).digest('hex'),
  });
  const store = new ConsoleStore(':memory:');
  store.addProject({ id: 'portal', name: 'Portal' });
  const mock = createMockDeploymentProvider();
  const server = createConsoleApp({
    store,
    token: admin,
    operators: [grant('editor', editor), grant('operator', operator)],
    infrastructureProvider: mock.provider,
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = '/projects/portal/infrastructure/staging/portal-app/api';
  const call = (token, path, body) =>
    fetch('http://127.0.0.1:' + server.address().port + '/api' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  try {
    const workload = {
      name: 'api',
      namespace: 'portal-app',
      environment: 'staging',
      image: 'registry.example.invalid/api@sha256:' + 'a'.repeat(64),
      port: 3000,
      healthPath: '/health',
    };
    assert.equal((await call(editor, base.replace('staging', 'production'))).status, 403);
    assert.equal((await call(editor, base.replace('portal/', 'other/'))).status, 403);
    const response = await call(editor, base + '/propose', { workload });
    assert.equal(response.status, 201);
    const proposed = await response.json();
    assert.equal(
      (await call(editor, base + '/approve', { revision: proposed.revision })).status,
      403,
    );
    const approved = await (
      await call(operator, base + '/approve', { revision: proposed.revision })
    ).json();
    assert.equal(approved.status, 'approved');
    const deployed = await (
      await call(operator, base + '/execute', { revision: approved.revision })
    ).json();
    assert.equal(deployed.status, 'deployed');
    assert.equal(mock.applyCount, 1);
    const observed = await (await call(editor, base)).json();
    assert.equal(observed.record.revision, deployed.revision);
    assert.equal(observed.drifted, false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});
