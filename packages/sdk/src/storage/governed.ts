import { createHash } from 'node:crypto';
import type { ActorContext, Store } from '../types.js';

export type StorageUsage = {
  id: string;
  bytes: number;
  count: number;
  reservedBytes: number;
  reservedCount: number;
};
export type StorageAuthorization = {
  url: string;
  expiresAt: number;
  headers?: Record<string, string>;
};
export type StorageUpload = {
  id: string;
  key: string;
  domain: string;
  bytes: number;
  contentType: string;
  expiresAt: number;
  requestedBy: string;
  status: string;
  version?: string;
};
type StorageObject = {
  id: string;
  key: string;
  domain: string;
  status: string;
  reservation?: string;
  version: string;
  bytes: number;
  metadata: Record<string, unknown>;
  revision: number;
  deletion?: string | null;
};
type StorageDelete = {
  id: string;
  key: string;
  version: string;
  reason: string;
  requestedBy: string;
  status: string;
  expiresAt: number;
  approvedBy?: string;
};
export type StorageUploadInput = {
  requestId: string;
  key: string;
  bytes: number;
  contentType: string;
};
/** Host must enforce immutable create-only uploads, exact byte/content type, expiration, single-use
 * or equivalent atomic no-overwrite semantics, and terminal cancellation before failed evidence.
 * Deletion must be atomic conditional on current version and native retention/hold; unknown is pending.
 * All provider methods must enforce tenant isolation and object policy, not trust client keys. */
export interface GovernedStorageProvider {
  head(
    ctx: ActorContext,
    key: string,
  ): Promise<
    { version: string; bytes: number; legalHold: boolean; retainedUntil: number } | undefined
  >;
  issueUpload(ctx: ActorContext, row: StorageUpload): Promise<StorageAuthorization>;
  inspectUpload(
    ctx: ActorContext,
    row: StorageUpload,
  ): Promise<
    | { status: 'pending' }
    | { status: 'failed' }
    | { status: 'complete'; version: string; bytes: number; contentType: string }
  >;
  issueDownload(
    ctx: ActorContext,
    key: string,
    version: string,
    expiresAt: number,
  ): Promise<StorageAuthorization>;
  deleteIfVersion(
    ctx: ActorContext,
    key: string,
    version: string,
    operation: string,
  ): Promise<void>;
  inspectDeletion(
    ctx: ActorContext,
    key: string,
    version: string,
    operation: string,
  ): Promise<'pending' | 'deleted' | 'not-deleted'>;
}
export interface GovernedStorageDependencies {
  store: Store;
  provider: GovernedStorageProvider;
  authorize(ctx: ActorContext, permission: string, key: string): Promise<void>;
  quota(ctx: ActorContext, domain: string, tx: Store): Promise<{ bytes: number; count: number }>;
  /** Optional durable host policy fence, checked under every tenant transaction. */
  assertPolicy?(ctx: ActorContext, tx: Store): Promise<void>;
  clock(): number;
  id(): string;
  audit(ctx: ActorContext, action: string, resource: string, tx: Store): Promise<void>;
}

export function createGovernedStorage(deps: GovernedStorageDependencies) {
  const { store, provider, authorize, quota, clock, id, audit } = deps;
  const objects = 'storage-governed-objects';
  const uploads = 'storage-governed-uploads';
  const deletes = 'storage-governed-deletes';
  const usage = 'storage-governed-usage';
  // Transactional pending-work projections; the authoritative records remain in uploads/deletes.
  const pendingUploads = 'storage-governed-pending-uploads';
  const pendingDeletes = 'storage-governed-pending-deletes';
  const domains = ['documents', 'reports', 'attachments', 'exports'];
  const deny = (message: string, status = 409): never => {
    throw Object.assign(new Error(message), { statusCode: status });
  };
  const keyDomain = (key: string) => {
    if (
      typeof key !== 'string' ||
      key.length > 512 ||
      !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(key) ||
      key.split('/').some((part) => !part || part === '.' || part === '..')
    )
      return deny('Invalid object key', 400);
    const domain = key.split('/')[0];
    if (!domains.includes(domain) || !key.includes('/')) return deny('Invalid storage domain', 400);
    return domain;
  };
  const validId = (value: unknown) => {
    if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(value))
      return deny('Invalid operation id', 400);
    return value;
  };
  const validVersion = (value: unknown) => {
    if (typeof value !== 'string' || !value || value.length > 512 || /[\x00-\x1f]/.test(value))
      return deny('Invalid version', 400);
    return value;
  };
  const deleteReviewDigest = (ctx: ActorContext, row: StorageDelete) =>
    createHash('sha256')
      .update(
        JSON.stringify([
          ctx.tenantId,
          row.id,
          row.key,
          row.version,
          row.reason,
          row.requestedBy,
          row.expiresAt,
        ]),
      )
      .digest('hex');
  const metadata = (value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return deny('Invalid metadata', 400);
    const fields = Object.entries(value);
    if (
      fields.length > 8 ||
      fields.some(
        ([k, v]) =>
          !['title', 'description', 'classification'].includes(k) ||
          typeof v !== 'string' ||
          v.length > 256 ||
          /[\x00-\x1f]/.test(v),
      )
    )
      return deny('Invalid metadata', 400);
    return Object.fromEntries(fields);
  };
  const tx = async <T>(ctx: ActorContext, work: (s: Store) => Promise<T>): Promise<T> => {
    if (
      !ctx.tenantId ||
      !ctx.actorId ||
      ctx.impersonatorId ||
      ctx.tenantId.startsWith('__sapling_')
    )
      return deny('Invalid actor', 403);
    if (!store.transaction) return deny('Transactional store required', 503);
    return store.transaction(ctx.tenantId, async (s) => {
      await deps.assertPolicy?.(ctx, s);
      const profile = await s.get<{ status: string }>(ctx.tenantId, 'tenant-profile', 'profile');
      if (profile && profile.status !== 'active') return deny('Tenant inactive', 403);
      return work(s);
    });
  };
  const checkHold = async (s: Store, ctx: ActorContext) => {
    const hold = await s.get<{ active: boolean }>(ctx.tenantId, 'legal-holds', 'current');
    if (hold?.active === true) return deny('Legal hold active');
  };
  const readUsage = async (s: Store, ctx: ActorContext, domain: string): Promise<StorageUsage> =>
    validateUsage(
      (await s.get<StorageUsage>(ctx.tenantId, usage, domain)) ?? {
        id: domain,
        bytes: 0,
        count: 0,
        reservedBytes: 0,
        reservedCount: 0,
      },
      domain,
    );
  function validateUsage(row: StorageUsage, scope: string) {
    if (
      row.id !== scope ||
      [
        row.bytes,
        row.count,
        row.reservedBytes,
        row.reservedCount,
        row.bytes + row.reservedBytes,
        row.count + row.reservedCount,
      ].some((n) => !Number.isSafeInteger(n) || n < 0)
    )
      return deny('Invalid usage ledger', 503);
    return row;
  }
  const readLimit = async (s: Store, ctx: ActorContext, domain: string) => {
    const limit = await quota(ctx, domain, s);
    if (
      !limit ||
      !Number.isSafeInteger(limit.bytes) ||
      limit.bytes < 0 ||
      !Number.isSafeInteger(limit.count) ||
      limit.count < 0
    )
      return deny('Storage quota not configured', 503);
    return limit;
  };
  const changeUsage = async (
    s: Store,
    ctx: ActorContext,
    domain: string,
    bytes: number,
    count: number,
    reservedBytes: number,
    reservedCount: number,
    enforce = false,
  ) => {
    for (const scope of ['all', domain]) {
      const old = await readUsage(s, ctx, scope);
      const next = {
        id: scope,
        bytes: old.bytes + bytes,
        count: old.count + count,
        reservedBytes: old.reservedBytes + reservedBytes,
        reservedCount: old.reservedCount + reservedCount,
      };
      validateUsage(next, scope);
      if (enforce) {
        const limit = await readLimit(s, ctx, scope);
        if (
          next.bytes + next.reservedBytes > limit.bytes ||
          next.count + next.reservedCount > limit.count
        )
          return deny('Storage quota exceeded', 413);
      }
      await s.put(ctx.tenantId, usage, next);
    }
  };
  const exact = async (ctx: ActorContext, key: string, version: string, deleting = false) => {
    const head = await provider.head(ctx, key);
    if (!head || head.version !== version) return deny('Object version changed or missing');
    if (!Number.isSafeInteger(head.bytes) || head.bytes < 0)
      return deny('Invalid provider metadata', 502);
    if (
      deleting &&
      (head.legalHold !== false ||
        !Number.isSafeInteger(head.retainedUntil) ||
        head.retainedUntil > clock())
    )
      return deny('Object legal hold or retention active');
    return head;
  };
  const link = (value: StorageAuthorization, expiresAt: number) => {
    if (
      !value ||
      typeof value.url !== 'string' ||
      !/^https:\/\/[^/\s]+(?:\/|$)/.test(value.url) ||
      value.expiresAt !== expiresAt ||
      expiresAt <= clock()
    )
      return deny('Invalid provider authorization', 502);
    try {
      const url = new URL(value.url);
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.hash ||
        value.url.length > 8192
      )
        return deny('Invalid provider authorization', 502);
    } catch {
      return deny('Invalid provider authorization', 502);
    }
    return value;
  };
  return {
    async requestUpload(ctx: ActorContext, input: StorageUploadInput) {
      const domain = keyDomain(input.key);
      const key = input.key;
      const operation = validId(input.requestId);
      const bytes = input.bytes;
      const contentType = input.contentType;
      if (
        !Number.isSafeInteger(bytes) ||
        bytes < 1 ||
        bytes > 10 * 1024 * 1024 ||
        !['application/pdf', 'application/json', 'text/plain', 'image/png', 'image/jpeg'].includes(
          contentType,
        )
      )
        return deny('Invalid upload size or content type', 400);
      await authorize(ctx, 'storage:write', key);
      const expiresAt = clock() + 300000;
      const reservation = {
        id: operation,
        key,
        domain,
        bytes,
        contentType,
        expiresAt,
        requestedBy: ctx.actorId,
        status: 'reserved',
      };
      await tx(ctx, async (s) => {
        if (
          (await s.get<StorageUpload>(ctx.tenantId, uploads, operation)) ||
          (await s.get<StorageObject>(ctx.tenantId, objects, key)) ||
          (await provider.head(ctx, key))
        )
          return deny('Object or request already exists');
        await changeUsage(s, ctx, domain, 0, 0, bytes, 1, true);
        await s.put(ctx.tenantId, objects, {
          id: key,
          key,
          domain,
          reservation: operation,
          status: 'reserved',
        });
        await s.put(ctx.tenantId, uploads, reservation);
        await s.put(ctx.tenantId, pendingUploads, { id: operation, status: 'reserved' });
        await audit(ctx, 'storage.upload.reserved', operation, s);
      });
      // A signing timeout is ambiguous: retain the reservation until authoritative recovery.
      const authorization = link(await provider.issueUpload(ctx, reservation), expiresAt);
      return { requestId: operation, ...authorization };
    },
    async recoverUpload(ctx: ActorContext, requestId: string) {
      const operation = validId(requestId);
      return tx(ctx, async (s) => {
        const row = await s.get<StorageUpload>(ctx.tenantId, uploads, operation);
        if (!row) return deny('Upload request not found', 404);
        await authorize(ctx, 'storage:write', row.key);
        if (row.requestedBy !== ctx.actorId) await authorize(ctx, 'storage:recover', row.key);
        if (row.status !== 'reserved') {
          await s.delete(ctx.tenantId, pendingUploads, operation);
          return { status: row.status };
        }
        const result = await provider.inspectUpload(ctx, row);
        if (result.status === 'pending') {
          await s.put(ctx.tenantId, pendingUploads, { id: operation, status: 'reserved' });
          return { status: 'reserved' };
        }
        const object = await s.get<StorageObject>(ctx.tenantId, objects, row.key);
        if (object?.reservation !== row.id || object.status !== 'reserved')
          return deny('Reservation ownership changed');
        if (result.status === 'failed') {
          // The provider must attest the authorization is permanently invalid and no object exists.
          if (await provider.head(ctx, row.key))
            return deny('Unexpected object; manual review required');
          await changeUsage(s, ctx, row.domain, 0, 0, -row.bytes, -1);
          await s.delete(ctx.tenantId, objects, row.key);
          await s.put(ctx.tenantId, uploads, { ...row, status: 'failed' });
          await s.delete(ctx.tenantId, pendingUploads, operation);
          await audit(ctx, 'storage.upload.released', operation, s);
          return { status: 'failed' };
        }
        const head = await exact(ctx, row.key, validVersion(result.version));
        if (
          head.bytes !== row.bytes ||
          result.bytes !== row.bytes ||
          result.contentType !== row.contentType
        )
          return deny('Upload evidence does not match reservation');
        await changeUsage(s, ctx, row.domain, row.bytes, 1, -row.bytes, -1);
        await s.put(ctx.tenantId, objects, {
          id: row.key,
          key: row.key,
          domain: row.domain,
          bytes: row.bytes,
          version: result.version,
          status: 'ready',
          metadata: {},
          revision: 1,
        });
        await s.put(ctx.tenantId, uploads, { ...row, status: 'complete', version: result.version });
        await s.delete(ctx.tenantId, pendingUploads, operation);
        await audit(ctx, 'storage.upload.completed', operation, s);
        return { status: 'complete' };
      });
    },
    async download(ctx: ActorContext, key: string, version: string) {
      keyDomain(key);
      validVersion(version);
      await authorize(ctx, 'storage:read', key);
      return tx(ctx, async (s) => {
        const object = await s.get<StorageObject>(ctx.tenantId, objects, key);
        if (!object || object.status !== 'ready' || object.version !== version)
          return deny('Object not available', 404);
        await exact(ctx, key, version);
        const expiresAt = clock() + 60000;
        const result = link(await provider.issueDownload(ctx, key, version, expiresAt), expiresAt);
        await audit(ctx, 'storage.download.authorized', key, s);
        return result;
      });
    },
    async editMetadata(
      ctx: ActorContext,
      input: { key: string; version: string; revision: number; metadata: unknown },
    ) {
      keyDomain(input.key);
      validVersion(input.version);
      if (
        !Number.isSafeInteger(input.revision) ||
        input.revision < 1 ||
        input.revision === Number.MAX_SAFE_INTEGER
      )
        return deny('Invalid metadata revision', 400);
      const fields = metadata(input.metadata);
      await authorize(ctx, 'storage:write', input.key);
      return tx(ctx, async (s) => {
        const row = await s.get<StorageObject>(ctx.tenantId, objects, input.key);
        if (
          !row ||
          row.status !== 'ready' ||
          row.version !== input.version ||
          row.revision !== input.revision
        )
          return deny('Object or metadata version changed');
        await exact(ctx, input.key, input.version);
        const next = { ...row, metadata: fields, revision: row.revision + 1 };
        await s.put(ctx.tenantId, objects, next);
        await audit(ctx, 'storage.metadata.updated', input.key, s);
        return next;
      });
    },
    async usage(ctx: ActorContext, domain = 'all') {
      if (domain !== 'all' && !domains.includes(domain)) return deny('Invalid domain', 400);
      await authorize(ctx, 'storage:usage', domain);
      return tx(ctx, async (s) => ({
        ...(await readUsage(s, ctx, domain)),
        limit: await readLimit(s, ctx, domain),
      }));
    },
    async proposeDelete(
      ctx: ActorContext,
      input: { key: string; version: string; reason: string },
    ) {
      keyDomain(input.key);
      validVersion(input.version);
      if (typeof input.reason !== 'string' || !input.reason.trim() || input.reason.length > 500)
        return deny('Reason required', 400);
      await authorize(ctx, 'storage:delete:propose', input.key);
      return tx(ctx, async (s) => {
        await checkHold(s, ctx);
        const object = await s.get<StorageObject>(ctx.tenantId, objects, input.key);
        if (!object || object.status !== 'ready' || object.version !== input.version)
          return deny('Object changed');
        await exact(ctx, input.key, input.version, true);
        const operation = validId(id());
        if (await s.get<StorageDelete>(ctx.tenantId, deletes, operation))
          return deny('Deletion operation already exists');
        const row = {
          id: operation,
          key: input.key,
          version: input.version,
          reason: input.reason.trim(),
          requestedBy: ctx.actorId,
          status: 'pending',
          expiresAt: clock() + 86400000,
        };
        await s.put(ctx.tenantId, deletes, row);
        await audit(ctx, 'storage.delete.proposed', row.id, s);
        return row;
      });
    },
    async reviewDelete(ctx: ActorContext, requestId: string) {
      const operation = validId(requestId);
      return tx(ctx, async (s) => {
        const row = await s.get<StorageDelete>(ctx.tenantId, deletes, operation);
        if (!row) return deny('Delete request not found', 404);
        await authorize(ctx, 'storage:delete:approve', row.key);
        return { ...row, reviewDigest: deleteReviewDigest(ctx, row) };
      });
    },
    async approveDelete(ctx: ActorContext, requestId: string, expectedReviewDigest?: string) {
      const operation = validId(requestId);
      return tx(ctx, async (s) => {
        const row = await s.get<StorageDelete>(ctx.tenantId, deletes, operation);
        if (!row) return deny('Delete request not found', 404);
        await authorize(ctx, 'storage:delete:approve', row.key);
        if (
          expectedReviewDigest !== undefined &&
          (!/^[a-f0-9]{64}$/.test(expectedReviewDigest) ||
            expectedReviewDigest !== deleteReviewDigest(ctx, row))
        )
          return deny('Delete review changed');
        if (row.requestedBy === ctx.actorId || row.status !== 'pending' || row.expiresAt <= clock())
          return deny('Independent approval and current request required', 403);
        await checkHold(s, ctx);
        await exact(ctx, row.key, row.version, true);
        const next = { ...row, status: 'approved', approvedBy: ctx.actorId };
        await s.put(ctx.tenantId, deletes, next);
        await audit(ctx, 'storage.delete.approved', operation, s);
        return next;
      });
    },
    async executeDelete(ctx: ActorContext, requestId: string) {
      const operation = validId(requestId);
      // Commit a durable claim first. Never re-dispatch an ambiguous provider operation.
      await tx(ctx, async (s) => {
        const row = await s.get<StorageDelete>(ctx.tenantId, deletes, operation);
        if (!row) return deny('Delete request not found', 404);
        await authorize(ctx, 'storage:delete:execute', row.key);
        if (
          row.status !== 'approved' ||
          !row.approvedBy ||
          row.approvedBy === row.requestedBy ||
          row.expiresAt <= clock()
        )
          return deny('Approved request required');
        await checkHold(s, ctx);
        await exact(ctx, row.key, row.version, true);
        const object = await s.get<StorageObject>(ctx.tenantId, objects, row.key);
        if (!object || object.status !== 'ready' || object.version !== row.version)
          return deny('Object changed');
        await s.put(ctx.tenantId, objects, { ...object, status: 'deleting', deletion: operation });
        await s.put(ctx.tenantId, deletes, { ...row, status: 'executing' });
        await s.put(ctx.tenantId, pendingDeletes, { id: operation, status: 'executing' });
        await audit(ctx, 'storage.delete.claimed', operation, s);
      });
      // Recheck under the same tenant transaction as the hold ledger; provider must also
      // atomically enforce exact version, retention and provider-native legal hold.
      const result = await tx(ctx, async (s) => {
        const row = await s.get<StorageDelete>(ctx.tenantId, deletes, operation);
        if (!row || row.status !== 'executing') return deny('Execution claim unavailable');
        const object = await s.get<StorageObject>(ctx.tenantId, objects, row.key);
        if (
          !object ||
          object.status !== 'deleting' ||
          object.deletion !== operation ||
          object.version !== row.version
        )
          return deny('Execution claim changed');
        try {
          await authorize(ctx, 'storage:delete:execute', row.key);
          if (!row.approvedBy || row.approvedBy === row.requestedBy || row.expiresAt <= clock())
            return deny('Execution claim changed or expired');
          await checkHold(s, ctx);
          await exact(ctx, row.key, row.version, true);
        } catch (error) {
          // The exact claim is still ours and no destructive provider method was called.
          // Keep committed usage unchanged. Reads and future proposals still require exact
          // provider version; a drifted/missing object needs inventory reconciliation.
          await s.put(ctx.tenantId, objects, { ...object, status: 'ready', deletion: null });
          await s.put(ctx.tenantId, deletes, { ...row, status: 'failed' });
          await s.delete(ctx.tenantId, pendingDeletes, operation);
          await audit(ctx, 'storage.delete.blocked-before-dispatch', operation, s);
          return { blocked: true as const, error };
        }
        // From this point any exception is ambiguous. Do not release or redispatch.
        await provider.deleteIfVersion(ctx, row.key, row.version, operation);
        await s.put(ctx.tenantId, deletes, { ...row, status: 'reconciling' });
        await s.put(ctx.tenantId, pendingDeletes, { id: operation, status: 'reconciling' });
        await audit(ctx, 'storage.delete.dispatched', operation, s);
        return { status: 'reconciling' as const };
      });
      if ('blocked' in result) throw result.error;
      return result;
    },
    async reconcileDelete(ctx: ActorContext, requestId: string) {
      const operation = validId(requestId);
      return tx(ctx, async (s) => {
        const row = await s.get<StorageDelete>(ctx.tenantId, deletes, operation);
        if (!row) return deny('Delete request not found', 404);
        await authorize(ctx, 'storage:delete:execute', row.key);
        if (row.status === 'complete' || row.status === 'failed') {
          await s.delete(ctx.tenantId, pendingDeletes, operation);
          return { status: row.status };
        }
        if (!['executing', 'reconciling'].includes(row.status))
          return deny('No deletion to reconcile');
        const evidence = await provider.inspectDeletion(ctx, row.key, row.version, operation);
        const head = await provider.head(ctx, row.key);
        const object = await s.get<StorageObject>(ctx.tenantId, objects, row.key);
        if (
          !object ||
          object.status !== 'deleting' ||
          object.deletion !== operation ||
          object.version !== row.version
        )
          return deny('Deletion ledger changed');
        if (evidence === 'deleted' && !head) {
          await changeUsage(s, ctx, object.domain, -object.bytes, -1, 0, 0);
          await s.delete(ctx.tenantId, objects, row.key);
          await s.put(ctx.tenantId, deletes, { ...row, status: 'complete' });
          await s.delete(ctx.tenantId, pendingDeletes, operation);
          await audit(ctx, 'storage.delete.completed', operation, s);
          return { status: 'complete' };
        }
        if (evidence === 'not-deleted' && head?.version === row.version) {
          await s.put(ctx.tenantId, objects, { ...object, status: 'ready', deletion: null });
          await s.put(ctx.tenantId, deletes, { ...row, status: 'failed' });
          await s.delete(ctx.tenantId, pendingDeletes, operation);
          await audit(ctx, 'storage.delete.failed', operation, s);
          return { status: 'failed' };
        }
        await s.put(ctx.tenantId, pendingDeletes, { id: operation, status: row.status });
        return { status: 'reconciling' };
      });
    },
  };
}
