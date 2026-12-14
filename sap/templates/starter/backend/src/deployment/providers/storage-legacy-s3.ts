import { createHash } from 'node:crypto';
import {
  GetBucketVersioningCommand,
  GetObjectLockConfigurationCommand,
  ListObjectsV2Command,
  HeadObjectCommand,
  GetObjectCommand,
  GetObjectLegalHoldCommand,
  GetObjectRetentionCommand,
  type S3Client,
} from '@aws-sdk/client-s3';

const maxObject = 10 * 1024 * 1024,
  maxTotal = 64 * 1024 * 1024,
  maxObjects = 1000;
const sha = (v: string | Uint8Array) => createHash('sha256').update(v).digest('hex');
function fail(m: string): never {
  throw Error(m);
}
const natural = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const types = new Set([
  'application/pdf',
  'application/json',
  'text/plain',
  'image/png',
  'image/jpeg',
]);
type Options = { bucket: string; expectedBucketOwner: string; tenantId: string };
type ObjectRow = { key: string; size: number; etag: string };
type Entry = {
  key: string;
  domain: 'documents';
  version: string;
  bytes: number;
  contentType: string;
  sha256: string;
  legalHold: boolean;
  retainedUntil: number;
  data: Uint8Array;
};
type SourceRow = {
  sourceKey: string;
  sourceVersion: string | null;
  etag: string;
  owner: string;
  targetKey: string;
  targetVersion: string;
  sha256: string;
  bytes: number;
  contentType: string;
  legalHold: boolean;
  retainedUntil: number;
};
type Client = Pick<S3Client, 'send'>;
function targetKey(relative: string) {
  const match =
    /^starter\/([A-Za-z0-9][A-Za-z0-9_.:-]{0,127})\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.txt)$/.exec(
      relative,
    );
  if (!match || match[1] === 'starter-storage-recovery')
    return fail('Unsupported legacy object key; explicit migration required');
  return {
    owner: match[1]!,
    key: 'documents/legacy/' + Buffer.from(match[1]!).toString('base64url') + '/' + match[2],
  };
}
async function bytesOf(body: unknown, expected: number) {
  const candidate = body as { transformToWebStream?: () => ReadableStream<Uint8Array> };
  if (!candidate || typeof candidate.transformToWebStream !== 'function')
    return fail('Missing S3 response stream');
  const reader = candidate.transformToWebStream().getReader(),
    chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > expected || length > maxObject) fail('S3 body exceeds reviewed size');
      chunks.push(part.value);
    }
    if (length !== expected) fail('S3 body size changed');
    return Buffer.concat(chunks);
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}
/** Read-only export of the complete live Starter tenant prefix. The caller must
 * first revoke legacy writes and drain old grants; two matching scans are drift
 * detection, not a substitute for an IAM freeze. Older S3 versions stay in source. */
export async function extractLegacyStarterInventory(client: Client, options: Options) {
  const { bucket, expectedBucketOwner, tenantId } = options;
  if (
    !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket) ||
    !/^[0-9]{12}$/.test(expectedBucketOwner) ||
    !tenantId ||
    tenantId.length > 128
  )
    fail('Exact legacy bucket owner and tenant required');
  const base = { Bucket: bucket, ExpectedBucketOwner: expectedBucketOwner };
  const prefix = 'tenants/' + Buffer.from(tenantId).toString('base64url') + '/';
  const request = () => ({ abortSignal: AbortSignal.timeout(15000) });
  const bucketState = await client.send(new GetBucketVersioningCommand(base), request());
  if (bucketState.Status !== undefined && !['Enabled', 'Suspended'].includes(bucketState.Status))
    fail('Unknown S3 versioning state');
  let lock = false;
  try {
    const state = await client.send(new GetObjectLockConfigurationCommand(base), request());
    if (state.ObjectLockConfiguration?.ObjectLockEnabled !== 'Enabled')
      fail('Unknown S3 Object Lock state');
    lock = true;
  } catch (error) {
    if (!(error instanceof Error) || error.name !== 'ObjectLockConfigurationNotFoundError')
      throw error;
  }
  const listing = async () => {
    const rows: ObjectRow[] = [];
    let token: string | undefined;
    const seen = new Set<string>();
    for (let page = 0; page < 20; page++) {
      const result = await client.send(
        new ListObjectsV2Command({
          ...base,
          Prefix: prefix,
          MaxKeys: 100,
          ContinuationToken: token,
        }),
        request(),
      );
      for (const obj of result.Contents ?? []) {
        if (
          typeof obj.Key !== 'string' ||
          !obj.Key.startsWith(prefix) ||
          obj.Key === prefix ||
          !natural(obj.Size) ||
          obj.Size < 1 ||
          obj.Size > maxObject ||
          typeof obj.ETag !== 'string' ||
          !obj.ETag ||
          obj.ETag.length > 256 ||
          seen.has(obj.Key)
        )
          fail('Invalid S3 inventory row');
        targetKey(obj.Key.slice(prefix.length));
        seen.add(obj.Key);
        rows.push({ key: obj.Key, size: obj.Size, etag: obj.ETag });
        if (rows.length > maxObjects) fail('Legacy inventory exceeds object bound');
      }
      if (!result.IsTruncated)
        return rows.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
      if (!result.NextContinuationToken || result.NextContinuationToken === token)
        fail('Invalid S3 continuation');
      token = result.NextContinuationToken;
    }
    return fail('Legacy inventory exceeds page bound');
  };
  const first = await listing();
  if (first.reduce((n, r) => n + r.size, 0) > maxTotal) fail('Legacy inventory exceeds byte bound');
  if (first.length === 0)
    fail('No current legacy objects; use reviewed empty-namespace enrollment');
  const entries: Entry[] = [],
    source: SourceRow[] = [];
  const metadata = async (row: ObjectRow) => {
    const h = await client.send(
      new HeadObjectCommand({ ...base, Key: row.key, IfMatch: row.etag }),
      request(),
    );
    if (h.ETag !== row.etag || h.ContentLength !== row.size || h.DeleteMarker === true)
      fail('Legacy S3 object changed');
    const sourceVersion = h.VersionId ?? null;
    if (
      sourceVersion !== null &&
      (typeof sourceVersion !== 'string' ||
        !sourceVersion ||
        sourceVersion.length > 1024 ||
        /[\x00-\x1f\x7f]/.test(sourceVersion))
    )
      fail('Invalid legacy S3 version');
    if (bucketState.Status === 'Enabled' && sourceVersion === null)
      fail('Versioned source requires exact version evidence');
    const contentType =
      h.ContentType === 'application/octet-stream' || h.ContentType === undefined
        ? h.Metadata?.texttype === 'plain'
          ? 'text/plain'
          : undefined
        : h.ContentType;
    if (!contentType || !types.has(contentType))
      return fail('Legacy media type needs explicit review');
    let legalHold = false,
      retainedUntil = 0;
    if (lock) {
      if (!sourceVersion || sourceVersion === 'null')
        fail('Locked object requires immutable source version');
      const selector = { ...base, Key: row.key, VersionId: sourceVersion };
      const hold = await client.send(new GetObjectLegalHoldCommand(selector), request());
      if (hold.LegalHold?.Status !== 'ON' && hold.LegalHold?.Status !== 'OFF')
        fail('Missing native legal hold evidence');
      legalHold = hold.LegalHold.Status === 'ON';
      const retention = await client.send(new GetObjectRetentionCommand(selector), request());
      if (retention.Retention) {
        const mode = retention.Retention.Mode,
          date = retention.Retention.RetainUntilDate?.getTime();
        if (!['GOVERNANCE', 'COMPLIANCE'].includes(mode ?? '') || !natural(date))
          return fail('Missing native retention evidence');
        retainedUntil = date;
      }
    }
    return { sourceVersion, contentType, legalHold, retainedUntil };
  };
  for (const row of first) {
    const m = await metadata(row),
      target = targetKey(row.key.slice(prefix.length));
    const result = await client.send(
      new GetObjectCommand({
        ...base,
        Key: row.key,
        IfMatch: row.etag,
        ...(m.sourceVersion !== null && { VersionId: m.sourceVersion }),
      }),
      request(),
    );
    if (
      result.ETag !== row.etag ||
      result.ContentLength !== row.size ||
      (result.VersionId ?? null) !== m.sourceVersion
    )
      fail('Legacy S3 version changed during read');
    const data = await bytesOf(result.Body, row.size),
      hash = sha(data);
    // Native versions are globally unique, while S3 versions are key-scoped.
    // Preserve the original version in the review manifest and bind a stable alias to source identity and bytes.
    const version =
      's3-' +
      sha(JSON.stringify([expectedBucketOwner, bucket, row.key, m.sourceVersion, row.etag, hash]));
    entries.push({
      key: target.key,
      domain: 'documents',
      version,
      bytes: row.size,
      contentType: m.contentType,
      sha256: hash,
      legalHold: m.legalHold,
      retainedUntil: m.retainedUntil,
      data,
    });
    source.push({
      sourceKey: row.key,
      sourceVersion: m.sourceVersion,
      etag: row.etag,
      owner: target.owner,
      targetKey: target.key,
      targetVersion: version,
      sha256: hash,
      bytes: row.size,
      contentType: m.contentType,
      legalHold: m.legalHold,
      retainedUntil: m.retainedUntil,
    });
  }
  if (JSON.stringify(await listing()) !== JSON.stringify(first))
    fail('Legacy S3 inventory changed; freeze and review again');
  for (let i = 0; i < first.length; i++) {
    const m = await metadata(first[i]!),
      old = source[i]!;
    if (
      m.sourceVersion !== old.sourceVersion ||
      m.contentType !== old.contentType ||
      m.legalHold !== old.legalHold ||
      m.retainedUntil !== old.retainedUntil
    )
      fail('Legacy S3 object protection or version changed');
  }
  entries.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const manifest = entries.map(({ data, ...row }) => row);
  const sourceManifest = {
    schema: 'saplings-legacy-s3-export-v1',
    bucket,
    expectedBucketOwner,
    tenantId,
    versioning: bucketState.Status ?? 'Unversioned',
    objectLock: lock,
    objects: source,
  };
  return {
    entries,
    manifest,
    importDigest: sha(JSON.stringify(manifest)),
    sourceManifest,
    sourceDigest: sha(JSON.stringify(sourceManifest)),
  };
}
