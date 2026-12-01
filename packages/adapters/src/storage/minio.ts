import { S3Client, type S3ClientConfig } from '@aws-sdk/client-s3';
import { S3StorageAdapter } from '../aws/index.js';

/** Use the existing tenant-scoped S3 adapter with a trusted MinIO endpoint. */
export function createMinioStorage(
  options: { endpoint: string; bucket: string; maxDownloadBytes?: number },
  config: Omit<S3ClientConfig, 'endpoint' | 'forcePathStyle'>,
) {
  const endpoint = new URL(options.endpoint);
  if (
    endpoint.protocol !== 'https:' ||
    endpoint.origin !== options.endpoint ||
    !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(options.bucket) ||
    !config.credentials
  )
    throw new Error('Trusted MinIO HTTPS endpoint, bucket and explicit credentials required');
  const client = new S3Client({ ...config, endpoint: endpoint.origin, forcePathStyle: true });
  return {
    storage: new S3StorageAdapter(client, options.bucket, undefined, options.maxDownloadBytes),
    close: () => client.destroy(),
  };
}
