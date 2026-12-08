import { test } from 'vitest';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { MemoryIdentityStore } from '../packages/kingsman/src/store.ts';
import { enqueueInvitationDelivery, flushInvitationDeliveries } from '../packages/kingsman/src/organization-invitation-delivery.ts';

test('invitation delivery is encrypted, retryable, deduplicated and removed on revocation', async () => {
  const store = new MemoryIdentityStore();
  const realm = 'platform';
  const attempts = [];
  let now = 100;
  const token = 'test-invitation-token';
  const port = { key: randomBytes(32), async send(input) {
    attempts.push(input);
    if (attempts.length === 1) throw Error('ambiguous receipt');
  }};
  const make = (id) => ({
    id, publicId: id, orgId: 'org', email: 'member@example.test', expiresAt: now + 600_000,
    delivery: enqueueInvitationDelivery(port, realm, id, token, now),
  });
  await store.put(realm, 'org-invitations', make('one'));
  await store.put(realm, 'org-invitations', make('revoked'));
  await store.delete(realm, 'org-invitations', 'revoked');
  assert.ok(!JSON.stringify(await store.list(realm, 'org-invitations')).includes(token));
  assert.equal(await flushInvitationDeliveries(store, realm, port, () => now), 0);
  assert.equal(attempts.length, 1);
  now += 30_000;
  assert.equal(await flushInvitationDeliveries(store, realm, port, () => now), 1);
  assert.equal(attempts[0].idempotencyKey, attempts[1].idempotencyKey);
  assert.equal(attempts[1].token, token);
  const row = await store.get(realm, 'org-invitations', 'one');
  assert.equal(row.delivery.status, 'sent');
  assert.equal(row.delivery.sealed, undefined);
  assert.equal(await flushInvitationDeliveries(store, realm, port, () => now), 0);
});
