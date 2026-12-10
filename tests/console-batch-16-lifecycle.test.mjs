import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createSapling, createLogicalTenantLifecycle } from '../packages/sdk/dist/index.js';
import { SQLiteStore } from '../packages/adapters/src/database/sqlite.ts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMockTenantRuntime } from '../platforms/podium/src/server/runtime-tenant.ts';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';
const scope = { projectId: 'alpha', tenantId: 'north', environment: 'development' };
const request = { operationKey: 'provision-1', reason: 'Fixture acceptance', region: 'default' };
const key = (target) =>
  'fixture-' +
  createHash('sha256')
    .update(JSON.stringify([target.projectId, target.tenantId, target.environment]))
    .digest('hex');

async function durable(run) {
  const dir = mkdtempSync(join(tmpdir(), 'saplings-b16-')),
    storage = new SQLiteStore(join(dir, 'fixture.db')),
    fixture = createMockTenantRuntime(storage);
  try {
    await run(fixture.provider, storage);
  } finally {
    await fixture.close();
    await storage.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
test('IDP-03-045 concurrent identical request persists one profile, request and lifecycle event', () =>
  durable(async (provider, storage) => {
    const [first, second] = await Promise.all([
      provider.provision(scope, 'operator', 'North', request),
      provider.provision(scope, 'operator', 'North', request),
    ]);
    assert.deepEqual(first, second);
    assert.deepEqual(await provider.provision(scope, 'operator', 'North', request), first);
    assert.equal((await storage.list(key(scope), 'tenant-profile')).length, 1);
    assert.equal((await storage.list(key(scope), 'tenant-provision-requests')).length, 1);
    assert.equal((await provider.history(scope, 'operator')).items.length, 1);
  }));
test('IDP-03-046 concurrent divergent name/region settings conflict rather than create second profile', () =>
  durable(async (provider, storage) => {
    const results = await Promise.allSettled([
      provider.provision(scope, 'operator', 'North', request),
      provider.provision(scope, 'operator', 'Other', {
        ...request,
        operationKey: 'different',
        region: 'ap-south-1',
      }),
    ]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    const failure = results.find((r) => r.status === 'rejected').reason;
    assert.match(failure.message, /exists|conflict/i);
    assert.equal((await storage.list(key(scope), 'tenant-profile')).length, 1);
    assert.equal((await provider.history(scope, 'operator')).items.length, 1);
  }));
test('IDP-03-043/044 canonical offboarding blocks self approval and legal hold; independent approval advances fixture only', () =>
  durable(async (provider, storage) => {
    await provider.provision(scope, 'owner', 'North', request);
    assert.equal(await provider.offboarding(scope, 'owner', { action: 'status' }), null);
    const requested = await provider.offboarding(scope, 'owner', {
      action: 'request',
      reason: 'Fixture deletion',
    });
    assert.equal(requested.status, 'requested');
    await assert.rejects(
      provider.offboarding(scope, 'owner', { action: 'approve' }),
      /Independent/,
    );
    await storage.put(key(scope), 'legal-holds', { id: 'current', active: true });
    await assert.rejects(
      provider.offboarding(scope, 'approver', { action: 'approve' }),
      /Legal hold/,
    );
    await storage.put(key(scope), 'legal-holds', { id: 'current', active: false });
    const approved = await provider.offboarding(scope, 'approver', { action: 'approve' });
    assert.equal(approved.approvedBy, 'approver');
    for (let i = 0; i < 3; i++)
      await provider.offboarding(scope, 'approver', { action: 'advance' });
    await storage.put(key(scope), 'legal-holds', { id: 'current', active: true });
    await assert.rejects(
      provider.offboarding(scope, 'approver', { action: 'advance' }),
      /Legal hold/,
    );
    const status = await provider.offboarding(scope, 'approver', { action: 'status' });
    assert.equal(status.step, 3);
    assert.equal(status.evidence.length, 3);
    assert.equal(
      await provider.offboarding({ ...scope, projectId: 'beta' }, 'approver', { action: 'status' }),
      null,
    );
  }));
test('IDP-03-047 suspension denies service authorization and capability mutation even for wildcard actor', async () => {
  const sdk = createSapling({ app: { id: 'batch16-fixture', environment: 'test' } });
  const ctx = { tenantId: 'alpha', actorId: 'admin', permissions: ['*'] },
    beta = { ...ctx, tenantId: 'beta' };
  try {
    const lifecycle = createLogicalTenantLifecycle(sdk);
    await lifecycle.provision(ctx, 'Alpha');
    await lifecycle.provision(beta, 'Beta');
    const apiKey = await sdk.identity.createApiKey(ctx, {
      name: 'fixture',
      scopes: ['projects:read'],
    });
    assert.ok(await sdk.identity.verifyApiKey(ctx.tenantId, apiKey.secret));
    await lifecycle.transition(ctx, 1, 'suspend');
    for (const permission of [
      'projects:read',
      'projects:write',
      'roles:write',
      'billing:write',
      'memberships:write',
      'storage:write',
      'notifications:write',
      'capabilities:SAAS-025:create',
    ]) {
      await assert.rejects(sdk.access.requireService(ctx, permission), { code: 'TENANT_FROZEN' });
      await sdk.access.requireService(beta, permission);
    }
    assert.equal(await sdk.identity.verifyApiKey(ctx.tenantId, apiKey.secret), undefined);
    await assert.rejects(
      sdk.identity.createApiKey(ctx, { name: 'blocked', scopes: ['projects:read'] }),
      { code: 'TENANT_FROZEN' },
    );
    await assert.rejects(sdk.invokeCapability(ctx, 'SAAS-025', 'create', { name: 'blocked' }), {
      code: 'TENANT_FROZEN',
    });
    await lifecycle.transition(ctx, 2, 'activate');
    assert.ok(await sdk.identity.verifyApiKey(ctx.tenantId, apiKey.secret));
  } finally {
    await sdk.lifecycle.close();
  }
});
test('IDP-03-048 HTTP denies viewer/foreign project/foreign environment offboarding and Harbor mutations', async () => {
  const store = new ConsoleStore(':memory:'),
    fixture = createMockTenantRuntime(),
    admin = randomBytes(32).toString('base64url');
  const grants = ['viewer', 'operator', 'editor'].map((role) => ({
    role,
    id: role,
    token: randomBytes(32).toString('base64url'),
  }));
  const server = createConsoleApp({
    store,
    token: admin,
    tenantRuntime: fixture.provider,
    harborRuntime: store.harborRuntime,
    operators: grants.map((g) => ({
      id: g.id,
      role: g.role,
      projects: ['alpha'],
      environments: ['development'],
      tokenSha256: createHash('sha256').update(g.token).digest('hex'),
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
      assert.equal((await call(admin, '/projects', { id: project, name: project })).status, 201);
      assert.equal(
        (
          await call(admin, '/projects/' + project + '/tenants', {
            id: 'north',
            name: 'North',
            mode: 'new',
            issuerBase: 'https://id.example.invalid',
          })
        ).status,
        201,
      );
    }
    const base = '/projects/alpha/tenants/north/environments/development',
      viewer = grants[0].token,
      operator = grants[1].token,
      editor = grants[2].token;
    const body = { action: 'provision', revision: 0 };
    assert.equal((await call(viewer, base + '/runtime-tenant', body)).status, 403);
    for (const path of [base.replace('alpha', 'beta'), base.replace('development', 'test')]) {
      for (const suffix of ['/runtime-tenant', '/runtime-tenant/offboarding', '/harbor-runtime'])
        assert.equal((await call(operator, path + suffix)).status, 403);
    }
    assert.equal(
      (await call(viewer, base + '/runtime-tenant/offboarding', { action: 'approve' })).status,
      403,
    );
    assert.equal(
      (await call(editor, base + '/runtime-tenant/offboarding', { action: 'approve' })).status,
      403,
    );
    assert.equal(
      (await call(viewer, base + '/harbor-runtime/approve', { revision: 0, digest: 'x' })).status,
      403,
    );
    assert.equal(
      (
        await call(operator, base + '/harbor-runtime/propose', {
          revision: 0,
          digest: 'x',
          config: {},
        })
      ).status,
      403,
    );
    assert.equal(
      (await call(editor, base + '/harbor-runtime/approve', { revision: 0, digest: 'x' })).status,
      403,
    );
    assert.equal((await call(operator, base + '/runtime-tenant', body)).status, 200);
    assert.equal(
      (
        await call(operator, base + '/runtime-tenant/offboarding', {
          action: 'request',
          confirm: 'south',
          reason: 'wrong scope',
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await call(operator, base + '/runtime-tenant/offboarding', {
          action: 'request',
          confirm: 'north',
          reason: 'fixture',
        })
      ).status,
      200,
    );
    assert.equal(
      (await call(operator, base + '/runtime-tenant/offboarding', { action: 'approve' })).status,
      403,
    );
    assert.equal(
      (await call(admin, base + '/runtime-tenant/offboarding', { action: 'approve' })).status,
      200,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fixture.close();
    store.close();
  }
});
