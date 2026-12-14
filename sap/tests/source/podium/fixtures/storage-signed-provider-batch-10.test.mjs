import { test } from 'vitest';
import assert from 'node:assert/strict';
import { signedStorageFixture } from './storage-signed-provider-batch-10.mjs';

function setup() {
  let now = 1000;
  const fixture = signedStorageFixture(() => now);
  const actor = { tenantId: 'alpha', actorId: 'author' };
  const row = {
    id: 'one',
    key: 'documents/a',
    bytes: 3,
    contentType: 'text/plain',
    expiresAt: 2000,
  };
  return {
    ...fixture,
    actor,
    row,
    advance: () => {
      now = 2001;
    },
    data: new Uint8Array([1, 2, 3]),
  };
}

test('signed upload policy rejects tampering, scope, wrong type, wrong length, and reuse', async () => {
  const f = setup();
  const grant = await f.provider.issueUpload(f.actor, f.row);
  const bad = grant.url.replace(/\.[\w-]+$/, '.' + 'A'.repeat(43));
  assert.throws(() => f.upload(f.actor, bad, f.data, f.row.contentType), /Invalid authorization/);
  assert.throws(
    () => f.upload({ ...f.actor, tenantId: 'beta' }, grant.url, f.data, f.row.contentType),
    /scope/,
  );
  assert.throws(
    () => f.upload({ ...f.actor, actorId: 'other' }, grant.url, f.data, f.row.contentType),
    /scope/,
  );
  assert.throws(() => f.upload(f.actor, grant.url, f.data, 'image/png'), /policy/);
  assert.throws(() => f.upload(f.actor, grant.url, new Uint8Array(4), f.row.contentType), /policy/);
  f.upload(f.actor, grant.url, f.data, f.row.contentType);
  assert.throws(() => f.upload(f.actor, grant.url, f.data, f.row.contentType), /policy/);
  assert.equal((await f.provider.inspectUpload(f.actor, f.row)).status, 'complete');
});

test('expired authorization cannot upload and terminal failure is observable', async () => {
  const f = setup();
  const grant = await f.provider.issueUpload(f.actor, f.row);
  assert.equal((await f.provider.inspectUpload(f.actor, f.row)).status, 'pending');
  f.advance();
  assert.throws(() => f.upload(f.actor, grant.url, f.data, f.row.contentType), /expiry/);
  assert.equal((await f.provider.inspectUpload(f.actor, f.row)).status, 'failed');
});

test('versioned signed read and provider-native deletion fencing', async () => {
  const f = setup();
  const grant = await f.provider.issueUpload(f.actor, f.row);
  f.upload(f.actor, grant.url, f.data, f.row.contentType);
  const version = 'version-one';
  const read = await f.provider.issueDownload(f.actor, f.row.key, version, 2000);
  assert.deepEqual(f.download(f.actor, read.url), f.data);
  assert.throws(() => f.download({ ...f.actor, tenantId: 'beta' }, read.url), /scope/);
  f.setProtection(f.actor, f.row.key, { legalHold: true, retainedUntil: 0 });
  await assert.rejects(f.provider.deleteIfVersion(f.actor, f.row.key, version, 'hold'), /denied/);
  f.setProtection(f.actor, f.row.key, { legalHold: false, retainedUntil: 2000 });
  await assert.rejects(
    f.provider.deleteIfVersion(f.actor, f.row.key, version, 'retention'),
    /denied/,
  );
  f.setProtection(f.actor, f.row.key, { legalHold: false, retainedUntil: 0 });
  await assert.rejects(f.provider.deleteIfVersion(f.actor, f.row.key, 'wrong', 'drift'), /denied/);
  f.faults.afterDelete = true;
  await assert.rejects(
    f.provider.deleteIfVersion(f.actor, f.row.key, version, 'delete'),
    /timeout/,
  );
  assert.equal(await f.provider.inspectDeletion(f.actor, f.row.key, version, 'delete'), 'deleted');
  assert.equal(await f.provider.head(f.actor, f.row.key), undefined);
  assert.throws(() => f.download(f.actor, read.url), /unavailable/);
  f.advance();
  assert.throws(() => f.download(f.actor, read.url), /expiry/);
});
