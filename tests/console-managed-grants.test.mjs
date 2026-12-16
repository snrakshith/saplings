import assert from 'node:assert/strict';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { ManagedGrants } from '../platforms/podium/src/server/governance/managed-grants.ts';
import { operatorMayAccess } from '../platforms/podium/src/server/middleware/operator-policy.ts';
import { accessPreview } from '../platforms/podium/src/server/governance/access-preview.ts';
import { test } from 'vitest';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';
import {
  issueManagedCredential,
  managedCredentialDigest,
} from '../packages/sdk/src/kingsman/managed-credential.ts';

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
    assert.equal(
      (await call('/operator-grants/' + grant.id + '/rotate', token, { revision: 1 })).status,
      403,
    );
    const rotated = await (
      await call('/operator-grants/' + grant.id + '/rotate', admin, { revision: grant.revision })
    ).json();
    assert.equal(rotated.grant.id, grant.id);
    assert.equal(rotated.grant.revision, 2);
    assert.equal(rotated.grant.expiresAt, grant.expiresAt);
    assert.equal((await call('/projects', token)).status, 401);
    assert.equal((await call('/projects', rotated.token)).status, 200);
    assert.equal(
      (await call('/operator-grants/' + grant.id + '/rotate', admin, { revision: 1 })).status,
      409,
    );
    assert.equal((await call('/operator-grants/' + grant.id + '/revoke', admin, {})).status, 200);
    assert.equal((await call('/projects', rotated.token)).status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});

// Use a deterministic clock and inspect persisted credentials without starting the server.
test('managed grant expiry, digest persistence, scope and read-only preview', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(`CREATE TABLE projects (id TEXT PRIMARY KEY) STRICT;
      INSERT INTO projects VALUES ('alpha'), ('beta');
      CREATE TABLE console_operator_grants (
        id TEXT PRIMARY KEY, label TEXT NOT NULL, role TEXT NOT NULL,
        projects TEXT NOT NULL CHECK(json_valid(projects)), environments TEXT NOT NULL CHECK(json_valid(environments)),
        digest TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
        revoked_at INTEGER, revision INTEGER NOT NULL DEFAULT 1, CHECK(role IN ('viewer','editor','operator'))
      ) STRICT;`);
    let now = 1000;
    const grants = new ManagedGrants(db, () => now);
    const input = {
      label: 'Staging editor',
      role: 'editor',
      projects: ['alpha'],
      environments: ['staging'],
      ttlHours: 1,
    };
    const { grant, token } = grants.issue(input);
    const persisted = db.prepare('SELECT * FROM console_operator_grants WHERE id=?').get(grant.id);
    assert.equal(persisted.digest, managedCredentialDigest(token));
    assert.equal(JSON.stringify(persisted).includes(token), false);
    assert.equal(JSON.stringify(grants.list()).includes(persisted.digest), false);
    const header = 'Bearer ' + token;
    const path = '/projects/alpha/tenants/north/environments/staging/platform';
    const authenticated = grants.authenticate(header);
    assert.ok(authenticated);
    assert.equal(operatorMayAccess(authenticated, 'PUT', path), true);
    assert.equal(
      operatorMayAccess(authenticated, 'PUT', path.replace('staging', 'production')),
      false,
    );
    assert.equal(operatorMayAccess(authenticated, 'PUT', path.replace('alpha', 'beta')), false);
    const before = JSON.stringify(db.prepare('SELECT * FROM console_operator_grants').all());
    const preview = accessPreview(authenticated, {
      project: 'alpha',
      tenant: 'north',
      environment: 'production',
    });
    assert.equal(
      preview.checks.find((check) => check.label === 'Edit environment draft').allowed,
      false,
    );
    assert.equal(JSON.stringify(db.prepare('SELECT * FROM console_operator_grants').all()), before);
    now = grant.expiresAt - 1;
    assert.ok(grants.authenticate(header));
    now = grant.expiresAt;
    assert.equal(grants.authenticate(header), undefined);
    const second = grants.issue(input);
    grants.revoke(second.grant.id);
    assert.equal(grants.authenticate('Bearer ' + second.token), undefined);
  } finally {
    db.close();
  }
});
