import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import { openNativeStorageBroker } from '../platforms/podium/runtime/storage/native-broker.mjs';
import {
  reviewLegacyS3Import,
  applyLegacyS3Import,
} from '../platforms/podium/templates/starter/backend/src/deployment/providers/storage-legacy-import.ts';
import { extractLegacyStarterInventory } from '../platforms/podium/templates/starter/backend/src/deployment/providers/storage-legacy-s3.ts';
const tenantId = 'tenant-a',
  actor = 'actor-a',
  bucket = 'legacy-bucket',
  expectedBucketOwner = '123456789012';
const key =
  'tenants/' +
  Buffer.from(tenantId).toString('base64url') +
  '/starter/' +
  actor +
  '/12345678-1234-1234-1234-123456789012.txt';
const data = Buffer.from('abc'),
  etag = '"etag"';
function fixture({
  drift = false,
  lock = false,
  foreign = false,
  body = data,
  unknownLock = false,
} = {}) {
  let listings = 0;
  const calls = [];
  return {
    calls,
    client: {
      async send(command) {
        const name = command.constructor.name,
          input = command.input;
        calls.push(name);
        assert.equal(input.Bucket, bucket);
        assert.equal(input.ExpectedBucketOwner, expectedBucketOwner);
        switch (name) {
          case 'GetBucketVersioningCommand':
            return { Status: 'Enabled' };
          case 'GetObjectLockConfigurationCommand':
            if (lock) return { ObjectLockConfiguration: { ObjectLockEnabled: 'Enabled' } };
            throw Object.assign(Error('lock'), {
              name: unknownLock ? 'AccessDenied' : 'ObjectLockConfigurationNotFoundError',
            });
          case 'ListObjectsV2Command':
            listings++;
            return {
              Contents: [
                {
                  Key: foreign ? 'tenants/foreign/key' : key,
                  Size: 3,
                  ETag: drift && listings > 1 ? '"changed"' : etag,
                },
              ],
              IsTruncated: false,
            };
          case 'HeadObjectCommand':
            assert.equal(input.IfMatch, etag);
            return {
              ETag: etag,
              ContentLength: 3,
              VersionId: 's3-version',
              Metadata: { texttype: 'plain' },
              ContentType: 'application/octet-stream',
            };
          case 'GetObjectCommand':
            assert.equal(input.VersionId, 's3-version');
            assert.equal(input.IfMatch, etag);
            return {
              ETag: etag,
              ContentLength: 3,
              VersionId: 's3-version',
              Body: {
                transformToWebStream: () =>
                  new ReadableStream({
                    start(c) {
                      c.enqueue(body);
                      c.close();
                    },
                  }),
              },
            };
          case 'GetObjectLegalHoldCommand':
            return { LegalHold: { Status: 'ON' } };
          case 'GetObjectRetentionCommand':
            return {
              Retention: { Mode: 'COMPLIANCE', RetainUntilDate: new Date('2030-01-01T00:00:00Z') },
            };
          default:
            throw Error('Unexpected or mutating command ' + name);
        }
      },
    },
  };
}
const opts = { tenantId, bucket, expectedBucketOwner };
test('exports exact owner-scoped bytes, stable version alias and reviewed digests using only reads', async () => {
  const f = fixture({ lock: true }),
    r = await extractLegacyStarterInventory(f.client, opts);
  assert.equal(r.entries.length, 1);
  const e = r.entries[0];
  assert.equal(
    e.key,
    'documents/legacy/' +
      Buffer.from(actor).toString('base64url') +
      '/12345678-1234-1234-1234-123456789012.txt',
  );
  assert.equal(e.contentType, 'text/plain');
  assert.equal(e.legalHold, true);
  assert.equal(e.retainedUntil, Date.parse('2030-01-01T00:00:00Z'));
  assert.equal(e.sha256, createHash('sha256').update(data).digest('hex'));
  assert.equal(r.sourceManifest.objects[0].sourceVersion, 's3-version');
  assert.equal(
    r.importDigest,
    createHash('sha256').update(JSON.stringify(r.manifest)).digest('hex'),
  );
  assert.equal(
    (await extractLegacyStarterInventory(fixture({ lock: true }).client, opts)).sourceDigest,
    r.sourceDigest,
  );
  assert.ok(f.calls.every((n) => /^(Get|Head|List)/.test(n)));
});
test('rejects inventory drift, foreign prefix, oversized stream and unknown lock state', async () => {
  for (const [config, pattern] of [
    [{ drift: true }, /changed/],
    [{ foreign: true }, /inventory row/],
    [{ body: Buffer.from('abcd') }, /exceeds/],
    [{ unknownLock: true }, /lock/],
  ])
    await assert.rejects(extractLegacyStarterInventory(fixture(config).client, opts), pattern);
});

test('persisted independent S3 review stages exact native bytes, rejects expiry and replay, keeps target frozen', async () => {
  const root = mkdtempSync(join(tmpdir(), 'saplings-legacy-import-'));
  const broker = openNativeStorageBroker({
    database: join(root, 'broker.sqlite'),
    scope: { projectId: 'portal', tenantId, environment: 'staging' },
    namespace: 'legacy-target',
    uploadOrigin: 'https://upload.invalid',
    downloadOrigin: 'https://download.invalid',
    limits: Object.fromEntries(
      ['all', 'documents', 'reports', 'attachments', 'exports'].map((d) => [
        d,
        { bytes: 100, count: 10 },
      ]),
    ),
    actorRules: { [actor]: { domains: ['documents'], actions: ['head', 'issue-download'] } },
    signingKey: Buffer.alloc(32, 9),
  });
  const store = new InMemoryStore(),
    author = { tenantId, actorId: 'proposer', permissions: ['storage:inventory:propose'] },
    approver = { tenantId, actorId: 'reviewer', permissions: ['storage:inventory:approve'] };
  let now = 1700000000000;
  const clock = () => now,
    extract = () => extractLegacyStarterInventory(fixture().client, opts);
  try {
    broker.freezeInventory();
    const { review, sourceManifest, manifest } = await reviewLegacyS3Import(
      store,
      author,
      broker,
      extract,
      clock,
    );
    assert.equal(sourceManifest.objects[0].owner, actor);
    assert.equal(manifest.length, 1);
    await assert.rejects(
      applyLegacyS3Import(
        store,
        { ...approver, actorId: author.actorId },
        broker,
        extract,
        review,
        review.reviewDigest,
        clock,
      ),
      /independent/,
    );
    await assert.rejects(
      applyLegacyS3Import(
        store,
        approver,
        broker,
        async () => {
          const r = await extract();
          now += 300000;
          return r;
        },
        review,
        review.reviewDigest,
        clock,
      ),
      /expired/,
    );
    now = 1700000000000;
    const stored = await store.get(tenantId, 'storage-legacy-s3-reviews', review.reviewDigest);
    const reorder = (v) =>
      Array.isArray(v)
        ? v.map(reorder)
        : v && typeof v === 'object'
          ? Object.fromEntries(
              Object.entries(v)
                .reverse()
                .map(([k, x]) => [k, reorder(x)]),
            )
          : v;
    await store.put(tenantId, 'storage-legacy-s3-reviews', reorder(stored));
    const result = await applyLegacyS3Import(
      store,
      approver,
      broker,
      extract,
      review,
      review.reviewDigest,
      clock,
    );
    assert.equal(broker.frozenInventory().digest, result.nativeDigest);
    assert.equal(broker.frozenInventory().objects[0].sha256, manifest[0].sha256);
    await assert.rejects(
      applyLegacyS3Import(store, approver, broker, extract, review, review.reviewDigest, clock),
      /Persisted pending/,
    );
    assert.equal((await store.list(tenantId, 'audit')).length, 1);
  } finally {
    broker.close();
    rmSync(root, { recursive: true, force: true });
  }
});
