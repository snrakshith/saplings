import test from 'node:test';
import assert from 'node:assert/strict';
import {
  storageCursorKey,
  storageQuotaDigest,
  assertStoragePolicy,
  signedStorageHeaders,
} from '../../templates/starter/backend/src/deployment/providers/storage-policy.ts';

const limits = () =>
  Object.fromEntries(
    ['all', 'documents', 'reports', 'attachments', 'exports'].map((d) => [
      d,
      { bytes: 100, count: 2 },
    ]),
  );
test('durable cursor secret is deterministic and rejects missing or malformed configuration', () => {
  const secret = 'ab'.repeat(32);
  const a = storageCursorKey(secret),
    b = storageCursorKey(secret);
  assert.equal(a.length, 32);
  assert.deepEqual(a, b);
  a[0] = 0;
  assert.notDeepEqual(a, b);
  for (const invalid of [
    undefined,
    '',
    '0'.repeat(64),
    'a'.repeat(63),
    'AB'.repeat(32),
    'z'.repeat(64),
  ])
    assert.throws(() => storageCursorKey(invalid), /CURSOR_KEY/);
});
test('quota digest is order independent and changes for either byte or object limit', () => {
  const a = limits(),
    digest = storageQuotaDigest(a);
  assert.equal(storageQuotaDigest(Object.fromEntries(Object.entries(a).reverse())), digest);
  for (const field of ['bytes', 'count']) {
    const changed = limits();
    changed.documents[field]--;
    assert.notEqual(storageQuotaDigest(changed), digest);
  }
  for (const invalid of [-1, NaN, Number.MAX_SAFE_INTEGER + 1, 1.5]) {
    const changed = limits();
    changed.all.bytes = invalid;
    assert.throws(() => storageQuotaDigest(changed), /quota policy/);
  }
  const missing = limits();
  delete missing.exports;
  assert.throws(() => storageQuotaDigest(missing), /quota policy/);
});
test('quota policy fence rejects stale replicas, missing policy and rebinding', () => {
  const identity = 'tenant-a:namespace',
    quotaDigest = storageQuotaDigest(limits());
  assert.doesNotThrow(() => assertStoragePolicy({ identity, quotaDigest }, identity, quotaDigest));
  for (const row of [
    undefined,
    { identity },
    { identity, quotaDigest: 'wrong' },
    { identity: 'other', quotaDigest },
  ]) {
    assert.throws(
      () => assertStoragePolicy(row, identity, quotaDigest),
      (e) => e.statusCode === 503,
    );
  }
});
test('signed upload headers bind reservation and reject credentials or conflicting conditions', () => {
  const upload = { bytes: 5, contentType: 'text/plain' },
    good = { 'content-type': 'text/plain', 'content-length': '5', 'if-none-match': '*' };
  assert.deepEqual(signedStorageHeaders(good, upload), good);
  for (const changed of [
    { ...good, 'content-type': 'image/png' },
    { ...good, 'content-length': '6' },
    { ...good, 'if-none-match': 'wrong' },
    { ...good, authorization: 'secret' },
    { ...good, 'x-amz-security-token': 'secret' },
    { ...good, 'x-amz-server-side-encryption-customer-key': 'secret' },
    { ...good, 'x-amz-checksum-sha256': 'bad\nvalue' },
    {},
  ])
    assert.throws(() => signedStorageHeaders(changed, upload));
});
test('download grants require no request headers, and invalid header maps fail closed', () => {
  assert.deepEqual(signedStorageHeaders({}), {});
  for (const invalid of [
    null,
    [],
    { 'content-type': 'text/plain' },
    { 'x-amz-security-token': 'secret' },
  ])
    assert.throws(() => signedStorageHeaders(invalid));
});
