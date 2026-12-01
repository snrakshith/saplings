import { test } from 'vitest';
import assert from 'node:assert/strict';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import {
  createWorkosEnterpriseSso,
  createWorkosDirectorySync,
} from '../packages/adapters/dist/authentication/workos.js';

test('enterprise SSO binds state and browser, verifies connection, and consumes callback once', async () => {
  const store = new InMemoryStore();
  let calls = 0;
  const adapter = createWorkosEnterpriseSso({
    store,
    tenantId: 'tenant',
    organizationId: 'org_example',
    connectionId: 'conn_example',
    clientId: 'client_example',
    clientSecret: () => 'fixture',
    redirectUri: 'https://app.example.test/callback',
    resolveMembership: async () => ({
      tenantId: 'tenant',
      userId: 'user',
      roles: [],
      permissions: [],
    }),
    fetch: async (_url, init) => {
      calls++;
      assert.equal(JSON.parse(init.body).code_verifier.length, 43);
      return Response.json({
        profile: {
          id: 'prof_example',
          organization_id: 'org_example',
          connection_id: 'conn_example',
        },
      });
    },
  });
  const flow = await adapter.begin();
  const url = new URL(flow.url);
  const state = url.searchParams.get('state');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  await assert.rejects(adapter.complete({ state, binding: 'A'.repeat(43), code: 'code' }));
  assert.equal(calls, 0);
  assert.equal(
    (await adapter.complete({ state, binding: flow.binding, code: 'code' })).userId,
    'user',
  );
  await assert.rejects(adapter.complete({ state, binding: flow.binding, code: 'code' }));
  assert.equal(calls, 1);
});

test('directory reconciliation rejects cross-organization and stale provisioning changes', async () => {
  const store = new InMemoryStore();
  let organization = 'org_other';
  let state = 'active';
  let updatedAt = 2000;
  const sync = createWorkosDirectorySync({
    store,
    tenantId: 'tenant',
    organizationId: 'org_example',
    directoryId: 'directory_example',
    apiKey: () => 'fixture',
    applyMembership: (tx, tenant, user) =>
      tx.put(tenant, 'members', { id: user.subject, active: user.active }),
    fetch: async () =>
      Response.json({
        id: 'directory_user_example',
        directory_id: 'directory_example',
        organization_id: organization,
        state,
        updated_at: new Date(updatedAt).toISOString(),
      }),
  });
  await assert.rejects(sync.syncUser('directory_user_example'), /mismatch/);
  organization = 'org_example';
  await sync.syncUser('directory_user_example');
  state = 'inactive';
  updatedAt = 3000;
  await sync.syncUser('directory_user_example');
  state = 'active';
  updatedAt = 1000;
  assert.equal((await sync.syncUser('directory_user_example')).applied, false);
  assert.equal((await store.get('tenant', 'members', 'directory_user_example')).active, false);
});
