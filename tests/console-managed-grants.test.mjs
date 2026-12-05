import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'vitest';
import { createConsoleApp } from '../console/src/server/app.ts';
import { ConsoleStore } from '../console/src/server/store.ts';
import {
  issueManagedCredential,
  managedCredentialDigest,
} from '../packages/kingsman/src/managed-credential.ts';

test('managed credentials use opaque high-entropy tokens and deterministic digests', () => {
  const a = issueManagedCredential();
  const b = issueManagedCredential();
  assert.notEqual(a.token, b.token);
  assert.notEqual(a.token, a.digest);
  assert.equal(managedCredentialDigest(a.token), a.digest);
  assert.equal(managedCredentialDigest('invalid'), undefined);
});

test('admin issues scoped credentials once and revocation applies to subsequent requests', async () => {
  const store = new ConsoleStore(':memory:');
  const admin = 'console-admin-fixture-credential-123456789';
  store.addProject({ id: 'alpha', name: 'Alpha' });
  store.addProject({ id: 'beta', name: 'Beta' });
  const server = createConsoleApp({ store, token: admin }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port + '/api';
  const call = (path, token = admin, body) =>
    fetch(origin + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  try {
    const input = {
      label: 'Staging reader',
      role: 'viewer',
      projects: ['alpha'],
      environments: ['staging'],
      ttlHours: 24,
    };
    assert.equal((await call('/operator-grants', admin, { ...input, role: 'admin' })).status, 400);
    const response = await call('/operator-grants', admin, input);
    assert.equal(response.status, 201);
    const { grant, token } = await response.json();
    assert.ok(token.startsWith('scl_'));
    const projects = await (await call('/projects', token)).json();
    assert.deepEqual(
      projects.map((project) => project.id),
      ['alpha'],
    );
    assert.equal((await call('/operator-grants', token)).status, 403);
    const list = await (await call('/operator-grants')).json();
    assert.equal(list[0].id, grant.id);
    assert.ok(!JSON.stringify(list).includes(token));
    assert.ok(!JSON.stringify(list).includes('digest'));
    assert.equal((await call('/operator-grants/' + grant.id + '/revoke', admin, {})).status, 200);
    assert.equal((await call('/projects', token)).status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});
