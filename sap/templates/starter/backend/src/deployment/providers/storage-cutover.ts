import type { Store, StorageAdapter } from '@saplings/sdk';

const collection = 'storage-governed-binding';
const deny = (): never => {
  throw Object.assign(Error('Legacy storage is unavailable after governed storage enrollment.'), {
    statusCode: 503,
  });
};

/** A durable binding is a one-way cutover fence. Removing env settings does not
 * restore the unmanaged writer. Old binaries/external IAM still need revocation. */
export async function assertLegacyStorageAvailable(store: Store, tenantId: string) {
  if (await store.get(tenantId, collection, 'binding')) deny();
}

/** Serialize old writer operations against enrollment using the same tenant lock.
 * This adapter never gives a caller a raw S3 client or a writable presigned URL. */
export function fenceLegacyStorage(store: Store, adapter: StorageAdapter): StorageAdapter {
  const run = async <T>(tenantId: string, operation: () => Promise<T>): Promise<T> => {
    if (!store.transaction) return deny();
    return store.transaction(tenantId, async (tx) => {
      await assertLegacyStorageAvailable(tx, tenantId);
      return operation();
    });
  };
  return {
    put: (tenantId, key, data, metadata) =>
      run(tenantId, () => adapter.put(tenantId, key, data, metadata)),
    get: (tenantId, key, version) => run(tenantId, () => adapter.get(tenantId, key, version)),
    list: (tenantId, prefix) => run(tenantId, () => adapter.list(tenantId, prefix)),
    ...(adapter.page && {
      page: (tenantId: string, prefix: string, limit: number, after?: string) =>
        run(tenantId, () => adapter.page!(tenantId, prefix, limit, after)),
    }),
    delete: (tenantId, key) => run(tenantId, () => adapter.delete(tenantId, key)),
  };
}

/** SDK instantiates an in-memory storage adapter when no provider is passed.
 * Explicitly block that fallback in durable deployments with no legacy provider. */
export const disabledDirectStorage: StorageAdapter = {
  async put() {
    return deny();
  },
  async get() {
    return deny();
  },
  async list() {
    return deny();
  },
  async page() {
    return deny();
  },
  async delete() {
    return deny();
  },
};

export function validateStorageMode(env: NodeJS.ProcessEnv) {
  const governed =
    env.SAPLINGS_GOVERNED_STORAGE !== undefined ||
    env.SAPLINGS_GOVERNED_STORAGE_TOKEN !== undefined;
  if (governed && env.S3_BUCKET?.trim())
    throw Error('Governed storage and legacy S3 cannot be enabled together.');
  return governed;
}
