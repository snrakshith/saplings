import assert from 'node:assert/strict';
import { test } from 'vitest';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { ConsoleStore } from '../../src/server/store.ts';
import { createConsoleApp } from '../../src/server/app.ts';
import { createIdentityFixture } from './identity.mjs';

test('two loopback Console instances share database, mocked IdP policy, feedback and ingress budget; restore preserves data', async () => {
  const root = mkdtempSync(join(tmpdir(), 'console-shared-'));
  const path = join(root, 'console.sqlite');
  const token = randomBytes(32).toString('hex');
  const identity = createIdentityFixture();
  const attempt = identity.client.begin();
  const credential = await identity.client.exchange(
    identity.issueCode(attempt.url),
    attempt.verifier,
  );
  const auth = 'Bearer ' + credential.accessToken;
  const admin = 'Bearer ' + token;
  const stores = [];
  const servers = [];
  async function start(file, maximum = 600) {
    const store = new ConsoleStore(file);
    stores.push(store);
    const server = createConsoleApp({
      store,
      token,
      enterprise: identity.authenticate,
      serviceTargets: [],
      ingressMaximum: maximum,
    }).listen(0, '127.0.0.1');
    servers.push(server);
    await once(server, 'listening');
    return async (url, header = auth, body) =>
      fetch('http://127.0.0.1:' + server.address().port + '/api' + url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          authorization: header,
          ...(body !== undefined && { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      });
  }
  try {
    const a = await start(path);
    stores[0].addProject({ id: 'fixture-portal', name: 'Allowed' });
    stores[0].addProject({ id: 'fixture-other', name: 'Denied' });
    const b = await start(path);
    const projects = await (await b('/projects')).json();
    assert.deepEqual(
      projects.map((project) => project.id),
      ['fixture-portal'],
    );
    assert.equal(
      (
        await a('/projects/fixture-other/guide-feedback', auth, {
          topic: 'get_package_api',
          text: 'hello',
        })
      ).status,
      403,
    );
    // Mock SSO grant is development-only: shared feedback must be denied.
    assert.equal(
      (
        await b('/projects/fixture-portal/guide-feedback', auth, {
          topic: 'get_package_api',
          text: 'hello',
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await a('/projects/fixture-portal/guide-feedback', admin, {
          topic: 'get_package_api',
          text: 'x'.repeat(2001),
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await a('/projects/fixture-portal/guide-feedback', admin, {
          topic: 'get_package_api',
          text: 'Improve example',
        })
      ).status,
      201,
    );
    assert.equal(
      (await (await b('/projects/fixture-portal/guide-feedback', admin)).json())[0].text,
      'Improve example',
    );
    assert.deepEqual(await (await b('/projects/fixture-other/guide-feedback', admin)).json(), []);
    const source = new DatabaseSync(path);
    const restoredPath = join(root, 'restored.sqlite');
    try {
      await backup(source, restoredPath);
    } finally {
      source.close();
    }
    const restored = await start(restoredPath);
    assert.deepEqual(
      (await (await restored('/projects')).json()).map((project) => project.id),
      ['fixture-portal'],
    );
    assert.equal(
      (await (await restored('/projects/fixture-portal/guide-feedback', admin)).json())[0].text,
      'Improve example',
    );
    identity.revoke(credential.accessToken);
    assert.equal((await restored('/projects')).status, 401);
    // The same file already has at least seven ingress requests. A smaller
    // host-configured limit must refuse further work on both instances.
    const limitedA = await start(path, 1);
    const limitedB = await start(path, 1);
    const outcomes = await Promise.all([
      limitedA('/session', admin),
      limitedB('/session', admin),
      limitedA('/session', admin),
    ]);
    // Even across one minute boundary at most two requests can be admitted.
    assert.ok(outcomes.filter((response) => response.status === 200).length <= 2);
    assert.ok(outcomes.some((response) => response.status === 429));
  } finally {
    for (const server of servers) await new Promise((resolve) => server.close(resolve));
    for (const store of stores.reverse()) store.close();
    rmSync(root, { recursive: true, force: true });
  }
}, 30000);
