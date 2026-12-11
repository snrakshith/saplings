import { assertStoragePolicy, storageQuotaDigest, signedStorageHeaders } from './storage-policy.js';
import { randomUUID } from 'node:crypto';
import type { ActorContext, Store } from '@saplings/sdk';
import {
  createGovernedStorage,
  type GovernedStorageProvider,
  type StorageAuthorization,
} from '@saplings/sdk/storage';

const domains = ['all', 'documents', 'reports', 'attachments', 'exports'] as const;
type Domain = (typeof domains)[number];
type Limit = { bytes: number; count: number };
type Scope = { projectId: string; tenantId: string; environment: string };
type Binding = {
  endpoint: string;
  namespace: string;
  downloadOrigin: string;
  uploadOrigin: string;
  limits: Record<Domain, Limit>;
};
const object = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== 'object' || Array.isArray(v))
    throw Error('Invalid governed storage response or configuration');
  return v as Record<string, unknown>;
};
const exact = (v: Record<string, unknown>, keys: readonly string[]) => {
  if (Object.keys(v).length !== keys.length || keys.some((k) => !Object.hasOwn(v, k)))
    throw Error('Invalid governed storage fields');
};
const identifier = (v: unknown) => {
  if (typeof v !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(v))
    throw Error('Invalid storage identifier');
  return v;
};
const version = (v: unknown) => {
  if (typeof v !== 'string' || !v || v.length > 512 || /[\x00-\x1f\x7f]/.test(v))
    throw Error('Invalid storage version');
  return v;
};
const integer = (v: unknown) => {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0)
    throw Error('Invalid storage integer');
  return v;
};
function https(value: unknown, originOnly = false) {
  if (typeof value !== 'string' || value.length > 8192) throw Error('Invalid storage URL');
  const url = new URL(value);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.hash ||
    (originOnly && (url.pathname !== '/' || url.search))
  )
    throw Error('Invalid storage HTTPS URL');
  return url;
}
export function governedStorageBinding(raw: unknown): Binding {
  const v = object(raw);
  exact(v, ['endpoint', 'namespace', 'downloadOrigin', 'uploadOrigin', 'limits']);
  const endpoint = https(v.endpoint);
  if (endpoint.search) throw Error('Storage broker endpoint cannot contain query parameters');
  const limits = object(v.limits);
  exact(limits, domains);
  const entries = domains.map((domain) => {
    const limit = object(limits[domain]);
    exact(limit, ['bytes', 'count']);
    return [domain, { bytes: integer(limit.bytes), count: integer(limit.count) }];
  });
  return {
    endpoint: endpoint.href,
    namespace: identifier(v.namespace),
    downloadOrigin: https(v.downloadOrigin, true).origin,
    uploadOrigin: https(v.uploadOrigin, true).origin,
    limits: Object.fromEntries(entries) as Record<Domain, Limit>,
  };
}

/** Host-selected HTTPS broker, not a generic S3 presigner. The broker must enforce
 * isolated namespace, create-only exact-size upload, terminal evidence and atomic conditional delete. */
export function governedStorageBroker(binding: Binding, token: string, scope: Scope, send = fetch) {
  if (!/^\S{32,4096}$/.test(token)) throw Error('Invalid governed storage broker token');
  const call = async (action: string, ctx: ActorContext | undefined, input: unknown) => {
    if (ctx && ctx.tenantId !== scope.tenantId) throw Error('Storage tenant mismatch');
    const requestId = randomUUID();
    const body = JSON.stringify({
      requestId,
      schema: 'saplings-governed-storage-v1',
      scope,
      namespace: binding.namespace,
      action,
      ...(ctx && { actor: identifier(ctx.actorId) }),
      input,
    });
    if (Buffer.byteLength(body) > 16384) throw Error('Storage broker request too large');
    const response = await send(binding.endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
      headers: {
        authorization: 'Bearer ' + token,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body,
    });
    if (
      !response.ok ||
      !response.body ||
      !response.headers.get('content-type')?.startsWith('application/json')
    ) {
      await response.body?.cancel();
      throw Error('Storage broker unavailable');
    }
    const reader = response.body.getReader(),
      chunks: Uint8Array[] = [];
    let length = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        length += part.value.length;
        if (length > 32768) {
          await reader.cancel();
          throw Error('Storage broker response too large');
        }
        chunks.push(part.value);
      }
    } finally {
      reader.releaseLock();
    }
    const envelope = object(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    exact(envelope, ['requestId', 'schema', 'scope', 'namespace', 'action', 'result']);
    const returned = object(envelope.scope);
    exact(returned, ['projectId', 'tenantId', 'environment']);
    if (
      envelope.requestId !== requestId ||
      envelope.schema !== 'saplings-governed-storage-v1' ||
      envelope.namespace !== binding.namespace ||
      envelope.action !== action ||
      returned.projectId !== scope.projectId ||
      returned.tenantId !== scope.tenantId ||
      returned.environment !== scope.environment
    )
      throw Error('Storage broker response scope mismatch');
    return envelope.result;
  };
  function authorization(
    raw: unknown,
    expiresAt: number,
    origin: string,
    upload?: { bytes: number; contentType: string },
  ): StorageAuthorization {
    const v = object(raw);
    exact(v, ['url', 'expiresAt', 'headers']);
    const url = https(v.url);
    if (url.origin !== origin || v.expiresAt !== expiresAt || expiresAt <= Date.now())
      throw Error('Invalid signed storage grant');
    const headers = signedStorageHeaders(v.headers, upload);
    return { url: url.href, expiresAt, headers };
  }
  const provider: GovernedStorageProvider = {
    async head(ctx, key) {
      const raw = await call('head', ctx, { key });
      if (raw === null) return undefined;
      const v = object(raw);
      exact(v, ['version', 'bytes', 'legalHold', 'retainedUntil']);
      if (typeof v.legalHold !== 'boolean') throw Error('Missing legal hold evidence');
      return {
        version: version(v.version),
        bytes: integer(v.bytes),
        legalHold: v.legalHold,
        retainedUntil: integer(v.retainedUntil),
      };
    },
    async issueUpload(ctx, row) {
      return authorization(
        await call('issue-upload', ctx, row),
        row.expiresAt,
        binding.uploadOrigin,
        row,
      );
    },
    async inspectUpload(ctx, row) {
      const v = object(await call('inspect-upload', ctx, row));
      if (v.status === 'pending' || v.status === 'failed') {
        exact(v, ['status']);
        return { status: v.status };
      }
      exact(v, ['status', 'version', 'bytes', 'contentType']);
      if (
        v.status !== 'complete' ||
        typeof v.contentType !== 'string' ||
        v.contentType !== row.contentType
      )
        throw Error('Invalid upload evidence');
      return {
        status: 'complete',
        version: version(v.version),
        bytes: integer(v.bytes),
        contentType: v.contentType,
      };
    },
    async issueDownload(ctx, key, version, expiresAt) {
      return authorization(
        await call('issue-download', ctx, { key, version, expiresAt }),
        expiresAt,
        binding.downloadOrigin,
      );
    },
    async deleteIfVersion(ctx, key, version, operation) {
      const v = object(await call('delete-if-version', ctx, { key, version, operation }));
      exact(v, ['accepted']);
      if (v.accepted !== true) throw Error('Conditional deletion not acknowledged');
    },
    async inspectDeletion(ctx, key, version, operation) {
      const v = await call('inspect-deletion', ctx, { key, version, operation });
      if (v !== 'pending' && v !== 'deleted' && v !== 'not-deleted')
        throw Error('Invalid deletion evidence');
      return v;
    },
  };
  return {
    provider,
    async attest() {
      const v = object(await call('attest', undefined, {}));
      exact(v, [
        'exclusiveNamespace',
        'createOnly',
        'exactSizeAndType',
        'terminalEvidence',
        'conditionalDelete',
        'nativeProtection',
        'empty',
      ]);
      if (
        v.exclusiveNamespace !== true ||
        v.createOnly !== true ||
        v.exactSizeAndType !== true ||
        v.terminalEvidence !== true ||
        v.conditionalDelete !== true ||
        v.nativeProtection !== true ||
        typeof v.empty !== 'boolean'
      )
        throw Error('Governed storage broker contract not accepted');
      return { empty: v.empty };
    },
  };
}

/** Only enroll a new, exclusive namespace; an existing ledger or namespace needs an explicit migration. */
export async function openGovernedStorage(
  store: Store,
  scope: Scope,
  env: NodeJS.ProcessEnv = process.env,
  send = fetch,
) {
  const raw = env.SAPLINGS_GOVERNED_STORAGE,
    token = env.SAPLINGS_GOVERNED_STORAGE_TOKEN;
  if (raw === undefined && token === undefined) {
    if (await store.get(scope.tenantId, 'storage-governed-binding', 'binding'))
      throw Error(
        'Existing governed storage binding requires broker configuration; legacy fallback denied',
      );
    return undefined;
  }
  if (env.S3_BUCKET?.trim())
    throw Error('Governed storage and legacy S3 cannot be enabled together.');
  if (!raw || !token || !store.transaction || !store.page)
    throw Error(
      'Governed storage requires complete broker settings and durable paged transactions',
    );
  const binding = governedStorageBinding(JSON.parse(raw)),
    broker = governedStorageBroker(binding, token, scope, send);
  const attestation = await broker.attest();
  const quotaDigest = storageQuotaDigest(binding.limits);
  const identity = JSON.stringify([
    scope.projectId,
    scope.tenantId,
    scope.environment,
    binding.endpoint,
    binding.namespace,
    binding.uploadOrigin,
    binding.downloadOrigin,
  ]);
  await store.transaction(scope.tenantId, async (tx) => {
    const old = await tx.get<{ id: string; identity: string; quotaDigest?: string }>(
      scope.tenantId,
      'storage-governed-binding',
      'binding',
    );
    if (old) {
      if (old.identity !== identity) throw Error('Governed storage namespace cannot be rebound');
      assertStoragePolicy(old, identity, quotaDigest);
      return;
    }
    if (!attestation.empty || !tx.page) throw Error('New governed namespace must be empty');
    for (const collection of [
      'storage-governed-objects',
      'storage-governed-uploads',
      'storage-governed-deletes',
      'storage-governed-usage',
      'storage-governed-pending-uploads',
      'storage-governed-pending-deletes',
      'storage-governed-quota-reviews',
      'storage-governed-inventory-reviews',
    ]) {
      if ((await tx.page(scope.tenantId, collection, 1)).items.length)
        throw Error('Existing governed ledger requires explicit migration');
    }
    await tx.put(scope.tenantId, 'storage-governed-binding', {
      id: 'binding',
      identity,
      quotaDigest,
      createdAt: Date.now(),
    });
  });
  const service = createGovernedStorage({
    store,
    provider: broker.provider,
    clock: Date.now,
    id: randomUUID,
    authorize: async (ctx, permission, key) => {
      if (ctx.tenantId !== scope.tenantId || !ctx.permissions?.includes(permission))
        throw Object.assign(Error('Storage permission denied'), { statusCode: 403 });
      if (
        key.startsWith('documents/legacy/') &&
        ctx.actorId !== 'starter-storage-recovery' &&
        ['storage:read', 'storage:write', 'storage:delete:propose'].includes(permission) &&
        !key.startsWith('documents/legacy/' + Buffer.from(ctx.actorId).toString('base64url') + '/')
      )
        throw Object.assign(Error('Legacy object access denied'), { statusCode: 403 });
    },
    assertPolicy: async (ctx, tx) =>
      assertStoragePolicy(
        await tx.get<{ identity: string; quotaDigest?: string }>(
          ctx.tenantId,
          'storage-governed-binding',
          'binding',
        ),
        identity,
        quotaDigest,
      ),
    quota: async (_ctx, domain) => {
      if (!domains.includes(domain as Domain)) throw Error('Invalid quota domain');
      return binding.limits[domain as Domain];
    },
    audit: async (ctx, action, resource, tx) =>
      tx.put(ctx.tenantId, 'audit', {
        id: randomUUID(),
        tenantId: ctx.tenantId,
        actorId: ctx.actorId,
        action,
        resourceType: 'governed-storage',
        resourceId: resource,
        at: new Date().toISOString(),
      }),
  });
  return {
    service,
    readiness: async () => {
      assertStoragePolicy(
        await store.get<{ identity: string; quotaDigest?: string }>(
          scope.tenantId,
          'storage-governed-binding',
          'binding',
        ),
        identity,
        quotaDigest,
      );
      await broker.attest();
    },
  };
}
