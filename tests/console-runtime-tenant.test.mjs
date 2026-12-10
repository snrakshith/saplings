import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'vitest';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';
import { createMockTenantRuntime } from '../platforms/podium/src/server/runtime-tenant.ts';

test('mock logical runtime provisioning is idempotent, scope-fenced and revision checked', async () => {
  const admin = randomBytes(32).toString('base64url');
  const operator = randomBytes(32).toString('base64url');
  const viewer = randomBytes(32).toString('base64url');
  const store = new ConsoleStore(':memory:');
  const fixture = createMockTenantRuntime();
  const server = createConsoleApp({
    store,
    token: admin,
    tenantRuntime: fixture.provider,
    operators: [
      ['operator', operator],
      ['viewer', viewer],
    ].map(([role, token]) => ({
      id: role,
      role,
      projects: ['alpha'],
      environments: ['development'],
      tokenSha256: createHash('sha256').update(token).digest('hex'),
    })),
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port + '/api';
  const call = (token, path, body) =>
    fetch(origin + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  try {
    for (const project of ['alpha', 'beta']) {
      await call(admin, '/projects', { id: project, name: project });
      assert.equal(
        (
          await call(admin, '/projects/' + project + '/tenants', {
            id: 'north',
            name: 'North',
            mode: 'new',
            issuerBase: 'https://auth.example.com',
          })
        ).status,
        201,
      );
    }
    const base = '/projects/alpha/tenants/north/environments/development/runtime-tenant';
    const provision = { action: 'provision', revision: 0 };
    assert.equal((await call(viewer, base, provision)).status, 403);
    assert.equal((await call(operator, base.replace('alpha', 'beta'), provision)).status, 403);
    assert.equal(
      (await call(admin, base.replace('development', 'production'), provision)).status,
      503,
    );
    assert.equal(
      (await call(admin, base.replace('development', 'staging'), provision)).status,
      503,
    );
    const first = await (await call(operator, base, provision)).json();
    assert.equal(first.mode, 'mock');
    assert.equal(first.record.status, 'active');
    assert.deepEqual(Object.keys(first.record).sort(), ['name', 'region', 'revision', 'status']);
    assert.deepEqual(await (await call(operator, base, provision)).json(), first);
    const paused = await (await call(operator, base, { action: 'suspend', revision: 1 })).json();
    assert.equal(paused.record.status, 'suspended');
    assert.equal((await call(operator, base, { action: 'activate', revision: 1 })).status, 409);
    const resumed = await (await call(operator, base, { action: 'activate', revision: 2 })).json();
    assert.equal(resumed.record.status, 'active');
    assert.equal((await (await call(admin, base.replace('alpha', 'beta'))).json()).record, null);
    assert.equal(
      (await (await call(admin, base.replace('development', 'test'))).json()).record,
      null,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fixture.close();
    store.close();
  }
});
