import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'vitest';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';
import { installedAdapterCatalog } from '../platforms/podium/src/server/adapter-catalog.ts';
import { createAdapterProbeFixture } from '../platforms/podium/src/server/adapters/adapter-probe-fixture.ts';

test('managed adapter HTTP routes use installed catalog and enforce project, environment and reviewer grants', async () => {
  const bindings = {
    apiKey: 'host:fixture-key',
    from: 'host:fixture-sender',
    authorize: 'host:fixture-policy',
  };
  const fixture = createAdapterProbeFixture([
    {
      project: 'alpha',
      tenant: 'acme',
      environment: 'development',
      adapter: 'resend',
      bindings,
      status: 'healthy',
    },
  ]);
  const store = new ConsoleStore(':memory:', undefined, fixture);
  store.addProject({ id: 'alpha', name: 'Alpha' });
  store.addProject({ id: 'beta', name: 'Beta' });
  // Only the logical tenant identity is needed by this service; no external provider is installed.
  store.addTenant('alpha', { id: 'acme', name: 'Acme' }, {});
  store.addTenant('alpha', { id: 'other', name: 'Other' }, {});
  const delegates = ['editor', 'operator', 'viewer', 'foreign'].map((id) => {
    const token = randomBytes(32).toString('base64url');
    return {
      id,
      token,
      role: id === 'foreign' ? 'viewer' : id,
      projects: [id === 'foreign' ? 'beta' : 'alpha'],
      environments: ['development'],
      tokenSha256: createHash('sha256').update(token).digest('hex'),
    };
  });
  const [editor, operator, viewer, foreign] = delegates.map((x) => x.token);
  const server = createConsoleApp({
    store,
    token: randomBytes(32).toString('base64url'),
    operators: delegates.map(({ token: _token, ...grant }) => grant),
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port + '/api',
    base = '/projects/alpha/tenants/acme/environments/development/adapters';
  const req = (token, path, body) =>
    fetch(origin + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  try {
    const catalog = await (await req(viewer, base)).json();
    assert.ok(
      catalog.some((x) => x.id === 'resend' && x.version === installedAdapterCatalog().version),
    );
    assert.equal((await req(foreign, base)).status, 403);
    assert.equal((await req(viewer, base.replace('development', 'production'))).status, 403);
    const draft = {
      expected: 0,
      config: { runtime: 'node', version: installedAdapterCatalog().version, bindings },
    };
    assert.equal((await req(viewer, base + '/resend/draft', draft)).status, 403);
    const result = await req(editor, base + '/resend/draft', draft);
    assert.equal(result.status, 201);
    const r = await result.json();
    assert.equal(
      (await req(editor, base + '/resend/approve', { revision: 1, digest: r.digest })).status,
      403,
    );
    assert.equal(
      (await req(operator, base + '/resend/approve', { revision: 1, digest: r.digest })).status,
      200,
    );
    const probe = await (await req(operator, base + '/resend/probe', { revision: 1 })).json();
    assert.equal(probe.health, 'healthy');
    assert.equal(probe.observation.mode, 'fixture');
    assert.equal(
      (await (await req(viewer, base.replace('/acme/', '/other/') + '/resend')).json()).latest,
      0,
    );
    assert.equal(
      (await req(operator, base + '/resend/revoke', { revision: 1, active: 1 })).status,
      200,
    );
    assert.equal((await req(operator, base + '/resend/probe', { revision: 1 })).status, 409);
    for (const foreignScope of [
      base.replace('/alpha/', '/beta/'),
      base.replace('/acme/', '/missing/'),
    ]) {
      assert.ok([403, 404].includes((await req(viewer, foreignScope + '/resend')).status));
      assert.ok(
        [403, 404].includes((await req(editor, foreignScope + '/resend/draft', draft)).status),
      );
    }
    assert.equal(
      (
        await req(operator, base.replace('/acme/', '/other/') + '/resend/approve', {
          revision: 1,
          digest: r.digest,
        })
      ).status,
      404,
    );
    assert.equal(
      (await req(operator, base + '/resend/approve', { revision: 1, digest: r.digest })).status,
      409,
    );
    const audit = await (await req(viewer, base + '/resend/audit')).json();
    assert.deepEqual(
      audit.items.map((x) => x.action),
      ['revoke', 'approve', 'draft'],
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});
