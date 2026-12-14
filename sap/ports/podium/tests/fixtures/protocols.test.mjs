import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { test } from 'vitest';
import {
  createIdentityFixture,
  createAwsFixture,
  createWebhookReceiver,
  verifyFixtureAttestation,
  createSdkFixture,
  createPlatformFixture,
} from './index.mjs';

test('identity transport rejects wrong PKCE, replay, unknown membership, expiry and revoked access', async () => {
  const f = createIdentityFixture();
  const attempt = f.client.begin();
  const code = f.issueCode(attempt.url);
  await assert.rejects(f.client.exchange(code, f.client.begin().verifier));
  const accepted = await f.client.exchange(code, attempt.verifier);
  const header = 'Bearer ' + accepted.accessToken;
  assert.equal((await f.authenticate(header)).id, 'sso:fixture-user');
  await assert.rejects(f.client.exchange(code, attempt.verifier));
  f.revoke(accepted.accessToken);
  assert.equal(await f.authenticate(header), undefined);
  const other = f.client.begin();
  const unknown = await f.client.exchange(f.issueCode(other.url, 'unknown'), other.verifier);
  assert.equal(await f.authenticate('Bearer ' + unknown.accessToken), undefined);
  const expired = f.client.begin();
  const expiredCode = f.issueCode(expired.url);
  f.advance(61);
  await assert.rejects(f.client.exchange(expiredCode, expired.verifier));
});

test('real AWS adapters exercise injected commands, versioning, paging, tenant scope and faults', async () => {
  const f = createAwsFixture();
  const tenant = 'fixture-alpha';
  const first = await f.storage.put(tenant, 'reports/a', new Uint8Array([1]));
  await f.storage.put(tenant, 'reports/a', new Uint8Array([2]));
  await f.storage.put(tenant, 'reports/b', new Uint8Array([3]));
  assert.deepEqual([...(await f.storage.get(tenant, 'reports/a', first.version)).data], [1]);
  const page = await f.storage.page(tenant, 'reports/', 1);
  assert.equal(page.next, 'reports/a');
  assert.equal((await f.storage.page(tenant, 'reports/', 1, page.next)).items[0].key, 'reports/b');
  assert.equal(await f.storage.get('fixture-beta', 'reports/a'), undefined);
  f.faults.arm('aws.deleteobjectcommand');
  await assert.rejects(f.storage.delete(tenant, 'reports/a'));
  assert.ok(await f.storage.get(tenant, 'reports/a'));
  await f.storage.delete(tenant, 'reports/a');
  assert.equal(await f.storage.get(tenant, 'reports/a'), undefined);
  const message = {
    tenantId: tenant,
    channel: 'email',
    to: 'fixture@example.invalid',
    body: 'fixture',
  };
  f.faults.arm('aws.ses');
  await assert.rejects(f.notifications.send(message));
  assert.equal((await f.notifications.send(message)).status, 'sent');
});

test('webhook receiver checks scope, signature, replay and transaction rollback', async () => {
  const f = createSdkFixture();
  try {
    const receiver = createWebhookReceiver(f.sdk.webhooks);
    const event = { tenantId: 'fixture-alpha', id: 'event-1', type: 'fixture' };
    const signed = receiver.sign(event);
    await assert.rejects(receiver.receive('fixture-beta', signed));
    await assert.rejects(
      receiver.receive('fixture-alpha', { ...signed, payload: signed.payload + ' ' }),
    );
    receiver.faults.arm('webhook.receive', 'after');
    await assert.rejects(receiver.receive('fixture-alpha', signed));
    assert.deepEqual(await receiver.receive('fixture-alpha', signed), { duplicate: false });
    assert.deepEqual(await receiver.receive('fixture-alpha', signed), { duplicate: true });
    await assert.rejects(
      receiver.receive('fixture-alpha', receiver.sign({ ...event, type: 'different' })),
    );
    assert.equal(
      (await receiver.store.list('fixture-alpha', 'fixture-webhook-receipts')).length,
      1,
    );
  } finally {
    await f.close();
  }
});

test('fixture provenance rejects untrusted keys, wrong commit and different bytes', async () => {
  const f = createPlatformFixture();
  try {
    const sample = f.signedSample();
    assert.equal(
      verifyFixtureAttestation(sample, sample.publicKey, f.commit, 'fixture-artifact'),
      true,
    );
    assert.equal(
      verifyFixtureAttestation(sample, sample.publicKey, 'b'.repeat(40), 'fixture-artifact'),
      false,
    );
    assert.equal(verifyFixtureAttestation(sample, sample.publicKey, f.commit, 'tampered'), false);
    assert.equal(
      verifyFixtureAttestation(
        sample,
        generateKeyPairSync('ed25519').publicKey,
        f.commit,
        'fixture-artifact',
      ),
      false,
    );
  } finally {
    await f.close();
  }
});

test('tenant fixture revocation fences existing tokens and preserves foreign tenant tokens', async () => {
  const f = createSdkFixture();
  try {
    const principal = (tenantId) => ({
      tenantId,
      userId: 'fixture-user',
      roles: [],
      permissions: [],
    });
    const a = f.issueToken(principal('fixture-alpha'));
    const b = f.issueToken(principal('fixture-beta'));
    f.blockTenant('fixture-alpha');
    assert.equal(await f.providers.authentication.verifyAccessToken(a), undefined);
    assert.throws(() => f.issueToken(principal('fixture-alpha')));
    assert.ok(await f.providers.authentication.verifyAccessToken(b));
    f.unblockTenant('fixture-alpha');
    assert.equal(await f.providers.authentication.verifyAccessToken(a), undefined);
  } finally {
    await f.close();
  }
});
