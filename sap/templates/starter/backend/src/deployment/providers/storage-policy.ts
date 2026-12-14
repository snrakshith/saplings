import { createHash } from 'node:crypto';

export function storageCursorKey(value: string | undefined) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value) || /^0{64}$/.test(value))
    throw Error('SAPLINGS_STORAGE_CURSOR_KEY must be 32 random bytes encoded as lowercase hex.');
  return Buffer.from(value, 'hex');
}
const scopes = ['all', 'documents', 'reports', 'attachments', 'exports'] as const;
export function storageQuotaDigest(limits: Record<string, { bytes: number; count: number }>) {
  if (!limits || Object.keys(limits).length !== scopes.length) throw Error('Invalid quota policy');
  const rows = scopes.map((scope) => {
    const limit = limits[scope];
    if (
      !limit ||
      Object.keys(limit).length !== 2 ||
      !Number.isSafeInteger(limit.bytes) ||
      limit.bytes < 0 ||
      !Number.isSafeInteger(limit.count) ||
      limit.count < 0
    )
      throw Error('Invalid quota policy');
    return [scope, limit.bytes, limit.count];
  });
  return createHash('sha256')
    .update(JSON.stringify(['storage-quota-v1', rows]))
    .digest('hex');
}
/** Check persisted policy inside the same transaction that changes reservations. */
export function assertStoragePolicy(
  row: { identity: string; quotaDigest?: string } | undefined,
  identity: string,
  quotaDigest: string,
) {
  if (!row || row.identity !== identity || row.quotaDigest !== quotaDigest)
    throw Object.assign(
      Error('Governed storage binding or quota policy changed; migration required.'),
      { statusCode: 503 },
    );
}
/** Keep credential-bearing headers out of browser-visible grants. Exact upload
 * bytes/type are still independently enforced by the broker/native provider. */
export function signedStorageHeaders(
  raw: unknown,
  upload?: { bytes: number; contentType: string },
) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length > 8)
    throw Error('Invalid signed storage headers');
  const result: Record<string, string> = {};
  const allowed = [
    'content-type',
    'content-length',
    'if-none-match',
    'x-amz-checksum-sha256',
    'x-amz-checksum-crc32',
    'x-amz-checksum-crc32c',
    'x-amz-checksum-crc64nvme',
    'x-amz-sdk-checksum-algorithm',
  ];
  for (const [key, value] of Object.entries(raw)) {
    if (
      !allowed.includes(key) ||
      typeof value !== 'string' ||
      value.length > 256 ||
      /[\x00-\x1f\x7f]/.test(value)
    )
      throw Error('Invalid signed storage header');
    if (!upload) throw Error('Download grant must not require request headers');
    if (
      (key === 'content-type' && value !== upload.contentType) ||
      (key === 'content-length' && value !== String(upload.bytes)) ||
      (key === 'if-none-match' && value !== '*')
    )
      throw Error('Signed upload header conflicts with reservation');
    result[key] = value;
  }
  if (upload && result['content-type'] !== upload.contentType)
    throw Error('Signed upload content type required');
  return result;
}
