import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { openNativeStorageBroker } from './native-broker.mjs';
import { createNativeBrokerServer } from './server.mjs';

const scope = { projectId: 'portal', tenantId: 'tenant-a', environment: 'staging' },
  namespace = 'portal-v1';
const limits = (bytes = 20, count = 3) =>
  Object.fromEntries(
    ['all', 'documents', 'reports', 'attachments', 'exports'].map((d) => [d, { bytes, count }]),
  );
const recovery = 'starter-storage-recovery',
  auth = 't'.repeat(48);
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const token = (grant) => new URL(grant.url).pathname.split('/').at(-1);
function fixture(t, quota = limits()) {
  const root = mkdtempSync(join(tmpdir(), 'saplings-native-storage-'));
  const database = join(root, 'data.sqlite'),
    handles = [];
  let now = 1700000000000;
  const actorRules = {
    author: {
      domains: ['documents', 'reports', 'attachments', 'exports'],
      actions: [
        'head',
        'issue-upload',
        'inspect-upload',
        'issue-download',
        'delete-if-version',
        'inspect-deletion',
      ],
    },
    reader: { domains: ['documents'], actions: ['head', 'issue-download'] },
    other: { domains: ['reports'], actions: ['head'] },
  };
  const config = {
    database,
    namespace,
    scope,
    actorRules,
    uploadOrigin: 'https://upload.invalid',
    downloadOrigin: 'https://download.invalid',
    limits: quota,
    signingKey: Buffer.alloc(32, 19),
    clock: () => now,
  };
  const open = (overrides = {}) => {
    const broker = openNativeStorageBroker({ ...config, ...overrides });
    handles.push(broker);
    return broker;
  };
  t.after(() => {
    for (const b of handles) {
      try {
        b.close();
      } catch {}
    }
    rmSync(root, { recursive: true, force: true });
  });
  const envelope = (action, input = {}, actor = 'author', extra = {}) => ({
    requestId: randomUUID(),
    schema: 'saplings-governed-storage-v1',
    scope,
    namespace,
    action,
    ...(action === 'attest' ? {} : { actor }),
    input,
    ...extra,
  });
  const call = (b, action, input = {}, actor = 'author', extra = {}) =>
    b.control(envelope(action, input, actor, extra)).result;
  const row = (id, key = 'documents/a.txt', bytes = 4) => ({
    id,
    key,
    domain: key.split('/')[0],
    bytes,
    contentType: 'text/plain',
    expiresAt: now + 300000,
    requestedBy: 'author',
    status: 'reserved',
  });
  return {
    open,
    call,
    envelope,
    row,
    advance: (ms) => {
      now += ms;
    },
    now: () => now,
    config,
  };
}
test('scope, actor and persistent database identity fail closed', (t) => {
  const f = fixture(t),
    b = f.open();
  assert.equal(f.call(b, 'attest').empty, true);
  assert.throws(
    () =>
      f.call(b, 'head', { key: 'documents/a' }, 'author', {
        scope: { ...scope, tenantId: 'other' },
      }),
    /envelope/,
  );
  assert.throws(() => f.call(b, 'issue-upload', f.row('a'), recovery), /Recovery actor/);
  assert.throws(() => f.call(b, 'issue-upload', f.row('a'), 'other'), /access denied/);
  assert.throws(() => f.call(b, 'head', { key: 'reports/a' }, 'reader'), /access denied/);
  assert.throws(() => f.call(b, 'head', { key: 'documents/a' }, 'unknown'), /access denied/);
  assert.throws(
    () => f.open({ actorRules: { author: { domains: ['documents'], actions: ['head'] } } }),
    /binding/,
  );
  assert.throws(() => f.open({ namespace: 'other' }), /binding/);
  assert.throws(() => f.open({ limits: limits(21) }), /policy/);
  assert.throws(() => f.open({ scope: { x: 'a', y: 'b', z: 'c' } }), /scope|configuration/);
});
test('create-only exact-byte/type upload; no overwrite, replay or cross-operation grant', (t) => {
  const f = fixture(t),
    b = f.open(),
    row = f.row('a'),
    grant = f.call(b, 'issue-upload', row);
  assert.deepEqual(grant.headers, { 'content-type': 'text/plain', 'if-none-match': '*' });
  assert.equal(f.call(b, 'issue-upload', row).url, grant.url);
  assert.throws(() => f.call(b, 'issue-upload', { ...row, bytes: 5 }), /changed/);
  assert.throws(() => b.upload(token(grant), Buffer.from('abc'), 'text/plain', '*'), /mismatch/);
  assert.throws(() => b.upload(token(grant), Buffer.from('abcd'), 'image/png', '*'), /mismatch/);
  assert.throws(
    () => b.upload(token(grant), Buffer.from('abcd'), 'text/plain', undefined),
    /condition/,
  );
  assert.throws(
    () => b.upload(token(grant) + 'x', Buffer.from('abcd'), 'text/plain', '*'),
    /grant/,
  );
  const written = b.upload(token(grant), Buffer.from('abcd'), 'text/plain', '*');
  assert.equal(written.sha256, digest('abcd'));
  assert.throws(
    () => b.upload(token(grant), Buffer.from('abcd'), 'text/plain', '*'),
    /unavailable/,
  );
  assert.throws(() => f.call(b, 'issue-upload', f.row('b')), /exists/);
  assert.deepEqual(f.call(b, 'inspect-upload', row, recovery), {
    status: 'complete',
    version: written.version,
    bytes: 4,
    contentType: 'text/plain',
  });
  const download = f.call(
    b,
    'issue-download',
    { key: row.key, version: written.version, expiresAt: f.now() + 60000 },
    'reader',
  );
  assert.throws(
    () =>
      f.call(
        b,
        'issue-download',
        { key: row.key, version: written.version, expiresAt: f.now() + 60000 },
        'other',
      ),
    /access denied/,
  );
  assert.equal(Buffer.from(b.download(token(download)).data).toString(), 'abcd');
  assert.throws(() => b.download(token(grant)), /grant/);
  assert.throws(
    () =>
      f.call(b, 'issue-download', { key: row.key, version: 'wrong', expiresAt: f.now() + 60000 }),
    /version/,
  );
  f.advance(60000);
  assert.throws(() => b.download(token(download)), /Expired/);
});
test('native quota accounts committed and reserved bytes across independent database handles', (t) => {
  const f = fixture(t, limits(8, 2)),
    a = f.open(),
    b = f.open();
  const r1 = f.row('a', 'documents/a', 5),
    r2 = f.row('b', 'reports/b', 4);
  const grant = f.call(a, 'issue-upload', r1);
  assert.throws(() => f.call(b, 'issue-upload', r2), /quota/);
  a.upload(token(grant), Buffer.from('abcde'), 'text/plain', '*');
  assert.throws(() => f.call(b, 'issue-upload', r2), /quota/);
  const r3 = f.row('c', 'reports/c', 3);
  f.call(b, 'issue-upload', r3);
  assert.throws(() => f.call(a, 'issue-upload', f.row('d', 'exports/d', 1)), /quota/);
  assert.throws(() => a.freezeInventory(), /Pending/);
  f.advance(300000);
  assert.deepEqual(f.call(b, 'inspect-upload', r3, recovery), { status: 'failed' });
  const inv = b.freezeInventory();
  assert.deepEqual(inv.usage[0], {
    id: 'all',
    bytes: 5,
    count: 1,
    reservedBytes: 0,
    reservedCount: 0,
  });
  assert.deepEqual(inv.usage[1], {
    id: 'documents',
    bytes: 5,
    count: 1,
    reservedBytes: 0,
    reservedCount: 0,
  });
});
test('expiry tombstone and completed receipts survive restart and deny late signing', (t) => {
  const f = fixture(t),
    a = f.open(),
    row = f.row('a'),
    missing = f.row('missing', 'reports/missing');
  const grant = f.call(a, 'issue-upload', row);
  a.close();
  const b = f.open();
  f.advance(300000);
  assert.deepEqual(f.call(b, 'inspect-upload', row, recovery), { status: 'failed' });
  assert.deepEqual(f.call(b, 'inspect-upload', missing, recovery), { status: 'failed' });
  assert.throws(() => f.call(b, 'issue-upload', missing), /expiry/);
  assert.throws(() => b.upload(token(grant), Buffer.from('abcd'), 'text/plain', '*'), /Expired/);
  const fresh = f.row('fresh', row.key);
  const next = f.call(b, 'issue-upload', fresh),
    result = b.upload(token(next), Buffer.from('abcd'), 'text/plain', '*');
  b.close();
  const c = f.open();
  assert.equal(f.call(c, 'inspect-upload', fresh).version, result.version);
});
test('native hold, retention, exact version and durable deletion receipt', (t) => {
  const f = fixture(t),
    a = f.open(),
    row = f.row('a'),
    grant = f.call(a, 'issue-upload', row);
  const { version } = a.upload(token(grant), Buffer.from('abcd'), 'text/plain', '*');
  const op = (operation, v = version) => ({ key: row.key, version: v, operation });
  a.setProtection(row.key, version, { legalHold: true, retainedUntil: f.now() + 1000 });
  assert.throws(() => f.call(a, 'delete-if-version', op('held')), /denied/);
  assert.equal(f.call(a, 'inspect-deletion', op('held'), recovery), 'not-deleted');
  assert.throws(
    () => a.setProtection(row.key, version, { legalHold: false, retainedUntil: 0 }),
    /shorten/,
  );
  a.setProtection(row.key, version, { legalHold: false, retainedUntil: f.now() + 1000 });
  assert.throws(() => f.call(a, 'delete-if-version', op('retained')), /denied/);
  assert.throws(() => f.call(a, 'delete-if-version', op('drift', 'wrong')), /denied/);
  f.advance(1000);
  assert.equal(
    f.call(a, 'inspect-deletion', op('cancel-before-dispatch'), recovery),
    'not-deleted',
  );
  assert.throws(() => f.call(a, 'delete-if-version', op('cancel-before-dispatch')), /denied/);
  assert.deepEqual(f.call(a, 'delete-if-version', op('delete')), { accepted: true });
  a.close();
  const b = f.open();
  assert.equal(f.call(b, 'inspect-deletion', op('delete'), recovery), 'deleted');
  assert.deepEqual(f.call(b, 'delete-if-version', op('delete')), { accepted: true });
  assert.equal(f.call(b, 'head', { key: row.key }), null);
  assert.equal(f.call(b, 'inspect-deletion', op('never-dispatched'), recovery), 'pending');
  assert.throws(() => f.call(b, 'inspect-deletion', op('delete', 'wrong'), recovery), /identity/);
  const inv = b.freezeInventory();
  assert.equal(inv.usage[0].bytes, 0);
});
test('bounded historical import preserves exact evidence; freeze and quota migration fence old replicas', (t) => {
  const f = fixture(t),
    a = f.open(),
    empty = a.freezeInventory();
  const data = Buffer.from('historical');
  const manifest = [
    {
      key: 'documents/old.txt',
      domain: 'documents',
      version: 'legacy-1',
      bytes: data.length,
      contentType: 'text/plain',
      sha256: digest(data),
      legalHold: true,
      retainedUntil: 0,
    },
  ];
  const entries = manifest.map((r) => ({ ...r, data })),
    hash = digest(JSON.stringify(manifest));
  assert.throws(() => a.importInventory(empty.digest, entries, 'wrong'), /manifest/);
  assert.throws(
    () =>
      a.importInventory(empty.digest, [{ ...entries[0], data: Buffer.from('corrupted!') }], hash),
    /evidence/,
  );
  const imported = a.importInventory(empty.digest, entries, hash);
  assert.deepEqual(imported.objects, manifest);
  assert.equal(imported.usage[0].bytes, data.length);
  assert.throws(() => f.call(a, 'issue-upload', f.row('a')), /frozen/);
  assert.throws(() => a.resumeInventory(empty.digest), /changed/);
  assert.throws(() => a.migrateQuota(imported.digest, limits(2)), /quota/);
  const next = limits(25),
    policy = a.migrateQuota(imported.digest, next);
  assert.throws(() => a.frozenInventory(), /policy/);
  const b = f.open({ limits: next }),
    current = b.frozenInventory();
  assert.equal(current.quotaDigest, policy);
  b.resumeInventory(current.digest);
  assert.equal(f.call(b, 'head', { key: manifest[0].key }).legalHold, true);
});
test('real HTTP control and data endpoints authenticate, transfer and reconcile bytes', async (t) => {
  const f = fixture(t),
    b = f.open(),
    server = createNativeBrokerServer(b, auth);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const control = async (action, input, actor, authorized = true) =>
    fetch(base + '/governed', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(authorized ? { authorization: 'Bearer ' + auth } : {}),
      },
      body: JSON.stringify(f.envelope(action, input, actor)),
    });
  assert.equal((await control('attest', {}, undefined, false)).status, 401);
  const row = f.row('a'),
    response = await control('issue-upload', row);
  assert.equal(response.status, 200);
  const grant = (await response.json()).result,
    path = new URL(grant.url).pathname;
  const wrong = await fetch(base + path, {
    method: 'PUT',
    headers: { ...grant.headers },
    body: 'abc',
  });
  assert.equal(wrong.status, 409);
  const ok = await fetch(base + path, {
    method: 'PUT',
    headers: { ...grant.headers },
    body: 'abcd',
  });
  assert.equal(ok.status, 201);
  const written = await ok.json();
  assert.equal(
    (await fetch(base + path, { method: 'PUT', headers: grant.headers, body: 'abcd' })).status,
    409,
  );
  const download = (
    await (
      await control('issue-download', {
        key: row.key,
        version: written.version,
        expiresAt: f.now() + 60000,
      })
    ).json()
  ).result;
  const got = await fetch(base + new URL(download.url).pathname);
  assert.equal(got.status, 200);
  assert.equal(got.headers.get('cache-control'), 'no-store');
  assert.equal(await got.text(), 'abcd');
  assert.equal(
    (
      await fetch(base + new URL(download.url).pathname, {
        headers: { authorization: 'Bearer ' + auth },
      })
    ).status,
    400,
  );
});

test('legacy migration preserves owner-only download and explicit independent reviewer scope', (t) => {
  const f = fixture(t),
    rules = {
      ...f.config.actorRules,
      reviewer: {
        domains: ['documents'],
        actions: ['head', 'delete-if-version', 'inspect-deletion', 'issue-download'],
        legacyOwners: ['author'],
      },
    };
  const b = f.open({ actorRules: rules }),
    key =
      'documents/legacy/' +
      Buffer.from('author').toString('base64url') +
      '/12345678-1234-1234-1234-123456789012.txt';
  const data = Buffer.from('abc'),
    manifest = [
      {
        key,
        domain: 'documents',
        version: 's3-reviewed',
        bytes: 3,
        contentType: 'text/plain',
        sha256: digest(data),
        legalHold: false,
        retainedUntil: 0,
      },
    ];
  const frozen = b.freezeInventory(),
    imported = b.importInventory(
      frozen.digest,
      [{ ...manifest[0], data }],
      digest(JSON.stringify(manifest)),
    );
  b.resumeInventory(imported.digest);
  assert.equal(f.call(b, 'head', { key }, 'author').version, 's3-reviewed');
  assert.throws(() => f.call(b, 'head', { key }, 'reader'), /Legacy object access denied/);
  assert.equal(f.call(b, 'head', { key }, 'reviewer').bytes, 3);
  const read = { key, version: 's3-reviewed', expiresAt: f.now() + 60000 };
  assert.throws(() => f.call(b, 'issue-download', read, 'reader'), /Legacy object access denied/);
  assert.throws(() => f.call(b, 'issue-download', read, 'reviewer'), /Legacy object access denied/);
  assert.equal(
    Buffer.from(b.download(token(f.call(b, 'issue-download', read, 'author'))).data).toString(),
    'abc',
  );
  assert.throws(
    () =>
      f.call(
        b,
        'delete-if-version',
        { key, version: 's3-reviewed', operation: 'foreign' },
        'reader',
      ),
    /access denied/,
  );
  assert.deepEqual(
    f.call(
      b,
      'delete-if-version',
      { key, version: 's3-reviewed', operation: 'reviewed' },
      'reviewer',
    ),
    { accepted: true },
  );
  assert.equal(
    f.call(b, 'inspect-deletion', { key, version: 's3-reviewed', operation: 'reviewed' }, recovery),
    'deleted',
  );
});
