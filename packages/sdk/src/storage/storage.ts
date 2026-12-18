import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import type { StorageAdapter, ActorContext } from '../types.js';
import { SaplingError } from '../types.js';
import { AccessService } from '../kingsman/saas-access.js';
import { AuditService } from '../audit/audit.js';
interface Version {
  version: string;
  data: Uint8Array;
  metadata: Record<string, string>;
}
function cleanKey(key: string) {
  if (
    !key ||
    key.length > 1024 ||
    key.startsWith('/') ||
    key.includes('\\') ||
    key.split('/').some((s) => s === '..' || s === '.' || !s) ||
    /[\x00-\x1f]/.test(key)
  )
    throw new SaplingError('BAD_OBJECT_KEY', 'Unsafe object key');
  return key;
}
function compareKeys(a: string, b: string) {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  for (let i = 0; i < Math.min(left.length, right.length); i++)
    if (left[i] !== right[i]) return left[i] - right[i];
  return left.length - right.length;
}
export class InMemoryStorage implements StorageAdapter {
  private data = new Map<string, Version[]>();
  private key(tenant: string, key: string) {
    return JSON.stringify([tenant, cleanKey(key)]);
  }
  async put(
    tenantId: string,
    key: string,
    data: Uint8Array,
    metadata: Record<string, string> = {},
  ) {
    const version = randomUUID(),
      k = this.key(tenantId, key),
      versions = this.data.get(k) ?? [];
    versions.push({ version, data: new Uint8Array(data), metadata: { ...metadata } });
    this.data.set(k, versions);
    return { key, version, size: data.byteLength };
  }
  async get(tenantId: string, key: string, version?: string) {
    const versions = this.data.get(this.key(tenantId, key)) ?? [];
    const item = version ? versions.find((v) => v.version === version) : versions.at(-1);
    return item
      ? { version: item.version, data: new Uint8Array(item.data), metadata: { ...item.metadata } }
      : undefined;
  }
  async list(tenantId: string, prefix = '') {
    const result: { key: string; version: string; size: number }[] = [];
    for (const [encoded, versions] of this.data) {
      const [tenant, key] = JSON.parse(encoded) as [string, string];
      if (tenant !== tenantId || !key.startsWith(prefix)) continue;
      const latest = versions.at(-1);
      if (latest) result.push({ key, version: latest.version, size: latest.data.byteLength });
    }
    return result;
  }
  async page(tenantId: string, prefix: string, limit: number, after?: string) {
    const rows = (await this.list(tenantId, prefix))
      .sort((a, b) => compareKeys(a.key, b.key))
      .filter((row) => after === undefined || compareKeys(row.key, after) > 0)
      .slice(0, limit + 1);
    const items = rows.slice(0, limit);
    return { items, next: rows.length > limit ? items[items.length - 1].key : undefined };
  }
  async delete(tenantId: string, key: string) {
    this.data.delete(this.key(tenantId, key));
  }
}
export class StorageService {
  private readonly cursorKey: Uint8Array;

  constructor(
    private provider: StorageAdapter,
    private access: AccessService,
    private audit: AuditService,
    private maxBytes: number,
    private authorizeObject?: NonNullable<
      import('../types.js').SaplingConfig['storage']
    >['authorizeObject'],
    cursorKey?: Uint8Array,
  ) {
    if (
      cursorKey !== undefined &&
      (!(cursorKey instanceof Uint8Array) || cursorKey.byteLength !== 32)
    )
      throw new SaplingError('CONFIG_INVALID', 'Storage cursor key must be 32 bytes');
    this.cursorKey = cursorKey ? new Uint8Array(cursorKey) : randomBytes(32);
  }
  private async requireObject(
    ctx: ActorContext,
    action: 'read' | 'write' | 'delete' | 'list',
    key: string,
  ) {
    if (this.authorizeObject && !(await this.authorizeObject(ctx, action, key)))
      throw new SaplingError('FORBIDDEN', 'Object access denied', 403);
  }
  async upload(
    ctx: ActorContext,
    input: { key: string; data: Uint8Array; metadata?: Record<string, string> },
  ) {
    await this.access.requireService(ctx, 'storage:write');
    await this.requireObject(ctx, 'write', cleanKey(input.key));
    if (input.data.byteLength > this.maxBytes)
      throw new SaplingError('FILE_TOO_LARGE', 'Upload exceeds configured maximum', 413);
    const result = await this.provider.put(
      ctx.tenantId,
      cleanKey(input.key),
      input.data,
      input.metadata,
    );
    await this.audit.record(ctx, 'storage.uploaded', 'storage', input.key, {
      bytes: input.data.byteLength,
      version: result.version,
    });
    return result;
  }
  async download(ctx: ActorContext, key: string, version?: string) {
    await this.access.requireService(ctx, 'storage:read');
    await this.requireObject(ctx, 'read', cleanKey(key));
    return this.provider.get(ctx.tenantId, cleanKey(key), version);
  }
  async list(ctx: ActorContext, prefix = '') {
    await this.access.requireService(ctx, 'storage:read');
    await this.requireObject(ctx, 'list', prefix);
    const results = await this.provider.list(ctx.tenantId, prefix);
    if (!this.authorizeObject) return results;
    const visible = [];
    for (const item of results)
      if (await this.authorizeObject(ctx, 'read', item.key)) visible.push(item);
    return visible;
  }
  /** Provider-level bounded inventory. Cursor is encrypted and bound to the actor and scope. */
  async page(ctx: ActorContext, prefix = '', limit = 50, cursor?: string) {
    await this.access.requireService(ctx, 'storage:read');
    await this.requireObject(ctx, 'list', prefix);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
      throw new SaplingError('INVALID_INPUT', 'Invalid storage page size');
    if (prefix) cleanKey(prefix.endsWith('/') ? prefix.slice(0, -1) : prefix);
    if (!this.provider.page)
      throw new SaplingError('CONFIG_REQUIRED', 'Provider storage paging unavailable', 503);
    const scope = JSON.stringify([ctx.tenantId, ctx.actorId, prefix]);
    let after: string | undefined;
    if (cursor !== undefined) {
      try {
        if (typeof cursor !== 'string' || cursor.length > 4096 || !/^[A-Za-z0-9_-]+$/.test(cursor))
          throw Error('Invalid cursor');
        const bytes = Buffer.from(cursor, 'base64url');
        if (bytes.length <= 28) throw Error('Invalid cursor');
        const decipher = createDecipheriv('aes-256-gcm', this.cursorKey, bytes.subarray(0, 12));
        decipher.setAAD(Buffer.from(scope));
        decipher.setAuthTag(bytes.subarray(12, 28));
        after = cleanKey(
          Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'),
        );
      } catch {
        throw new SaplingError('INVALID_INPUT', 'Invalid or expired storage cursor', 400);
      }
    }
    const page = await this.provider.page(ctx.tenantId, prefix, limit, after);
    let previous = after;
    const items = [];
    if (page.items.length > limit)
      throw new SaplingError('PROVIDER_INVALID', 'Storage page exceeds limit', 502);
    for (const item of page.items) {
      cleanKey(item.key);
      if (!item.key.startsWith(prefix) || (previous && compareKeys(item.key, previous) <= 0))
        throw new SaplingError('PROVIDER_INVALID', 'Invalid storage page order or scope', 502);
      previous = item.key;
      if (!this.authorizeObject || (await this.authorizeObject(ctx, 'read', item.key)))
        items.push({ key: item.key, version: item.version, size: item.size });
    }
    let next: string | undefined;
    if (page.next !== undefined) {
      if (!page.items.length || page.next !== previous)
        throw new SaplingError('PROVIDER_INVALID', 'Storage cursor failed to advance', 502);
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', this.cursorKey, iv);
      cipher.setAAD(Buffer.from(scope));
      const encrypted = Buffer.concat([cipher.update(page.next, 'utf8'), cipher.final()]);
      next = Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
    }
    return { items, next };
  }
  async delete(ctx: ActorContext, key: string) {
    await this.access.requireService(ctx, 'storage:delete');
    await this.requireObject(ctx, 'delete', cleanKey(key));
    await this.provider.delete(ctx.tenantId, cleanKey(key));
    await this.audit.record(ctx, 'storage.deleted', 'storage', key);
  }
}
