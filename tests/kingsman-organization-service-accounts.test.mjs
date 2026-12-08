import assert from 'node:assert/strict';
import { test } from 'vitest';
import { MemoryIdentityStore } from '../packages/kingsman/src/store.ts';
import { organizationServiceAccountOperation, verifyOrganizationServiceAccount } from '../packages/kingsman/src/organization-service-accounts.ts';

test('native organization account scope, rotation, expiry and host delegation', async () => {
  const store = new MemoryIdentityStore(), realm = 'platform', organizationId = 'org-a';
  await store.put(realm, 'organizations', { id: organizationId, archived: false });
  const client = { id: 'console', revision: 0, audience: 'console-browser' };
  const ceiling = { role: 'editor', projects: { a: ['staging'] } };
  let now = 1000;
  const call = (op) => store.transaction(realm, (tx) => organizationServiceAccountOperation({
    tx, realm, organizationId, actor: 'owner', client, allowedProjects: ['a'], op: { ...op, ceiling }, now,
  }));
  const verify = (token, options = { id: client.id, revision: 0, audiences: [client.audience] }) =>
    store.transaction(realm, (tx) => verifyOrganizationServiceAccount(tx, realm, token, options, now));
  const create = { action: 'service-account-create', name: 'Build', role: 'editor', projects: ['a'], environments: ['staging'], ttlHours: 1 };
  await assert.rejects(call({ ...create, role: 'operator' }), /exceeds/);
  await assert.rejects(call({ ...create, projects: ['b'] }), /exceeds/);
  await assert.rejects(call({ ...create, environments: ['production'] }), /exceeds/);
  const issued = await call(create);
  assert.ok(await verify(issued.token));
  assert.equal(await verify(issued.token, { id: 'foreign', revision: 0, audiences: [client.audience] }), undefined);
  assert.equal(await verify(issued.token, { id: client.id, revision: 1, audiences: [client.audience] }), undefined);
  assert.ok(!JSON.stringify(await call({ action: 'service-account-list' })).includes('digest'));
  assert.ok(!JSON.stringify(await store.list(realm, 'platform-service-accounts')).includes(issued.token));
  const rotated = await call({ action: 'service-account-rotate', accountId: issued.account.id, revision: 1 });
  assert.equal(rotated.account.expiresAt, issued.account.expiresAt);
  assert.equal(await verify(issued.token), undefined);
  assert.ok(await verify(rotated.token));
  await assert.rejects(call({ action: 'service-account-rotate', accountId: issued.account.id, revision: 1 }), /changed/);
  await call({ action: 'service-account-revoke', accountId: issued.account.id, revision: 2 });
  assert.equal(await verify(rotated.token), undefined);
  const second = await call(create);
  now = second.account.expiresAt;
  assert.equal(await verify(second.token), undefined);
});
