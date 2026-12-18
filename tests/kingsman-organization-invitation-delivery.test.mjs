import { test } from 'vitest';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { MemoryIdentityStore } from '../packages/sdk/src/kingsman/store.ts';
import {
  enqueueInvitationDelivery,
  flushInvitationDeliveries,
  startOrganizationInvitationWorker,
} from '../packages/sdk/src/kingsman/organization-invitation-delivery.ts';

test('invitation delivery is encrypted, retryable, deduplicated and removed on revocation', async () => {
  const store = new MemoryIdentityStore();
  const realm = 'platform';
  const attempts = [];
  let now = 100;
  const token = 'test-invitation-token';
  const port = {
    key: randomBytes(32),
    async send(input) {
      attempts.push(input);
      if (attempts.length === 1) throw Error('ambiguous receipt');
    },
  };
  const make = (id) => ({
    id,
    publicId: id,
    orgId: 'org',
    email: 'member@example.test',
    expiresAt: now + 600_000,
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

test('expired queued invitations are removed without calling the email provider', async () => {
  const store = new MemoryIdentityStore();
  const port = {
    key: randomBytes(32),
    async send() {
      assert.fail('expired invitation dispatched');
    },
  };
  await store.put('platform', 'org-invitations', {
    id: 'expired',
    publicId: 'expired',
    orgId: 'org',
    email: 'member@example.test',
    expiresAt: 100,
    delivery: enqueueInvitationDelivery(port, 'platform', 'expired', 'secret', 1),
  });
  assert.equal(await flushInvitationDeliveries(store, 'platform', port, () => 100), 0);
  assert.equal(await store.get('platform', 'org-invitations', 'expired'), undefined);
});

test('invitation worker drains in-flight work on shutdown and does not overlap', async () => {
  let finish;
  let calls = 0;
  const pending = new Promise((resolve) => {
    finish = resolve;
  });
  const worker = startOrganizationInvitationWorker(async () => {
    calls++;
    await pending;
    return 0;
  });
  await Promise.resolve();
  assert.equal(calls, 1);
  let stopped = false;
  const stop = worker.stop().then(() => {
    stopped = true;
  });
  await Promise.resolve();
  assert.equal(stopped, false);
  finish();
  await stop;
  assert.equal(stopped, true);
  assert.equal(calls, 1);
  assert.throws(() => startOrganizationInvitationWorker(async () => 0, { intervalMs: 0 }));
});

test('worker reports a generic failure without leaking the provider error', async () => {
  const errors = [];
  const worker = startOrganizationInvitationWorker(
    async () => {
      throw Error('sensitive provider response');
    },
    { onFailure: (...args) => errors.push(args) },
  );
  await worker.stop();
  assert.deepEqual(errors, [[]]);
});

test('provider acknowledgement persists without the encrypted invitation payload', async () => {
  const store = new MemoryIdentityStore();
  const port = {
    key: randomBytes(32),
    async send() {
      return { id: 'provider-123', status: 'queued' };
    },
  };
  await store.put('platform', 'org-invitations', {
    id: 'receipt-row',
    publicId: 'receipt-row',
    orgId: 'org',
    email: 'member@example.test',
    expiresAt: 60000,
    delivery: enqueueInvitationDelivery(port, 'platform', 'receipt-row', 'secret', 1),
  });
  assert.equal(await flushInvitationDeliveries(store, 'platform', port, () => 2), 1);
  const row = await store.get('platform', 'org-invitations', 'receipt-row');
  assert.deepEqual(row.delivery.receipt, { id: 'provider-123', status: 'queued' });
  assert.equal(row.delivery.sealed, undefined);
  assert.ok(!JSON.stringify(row).includes('secret'));
});
