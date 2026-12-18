import { randomBytes, randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import type {
  SaasActorContext as ActorContext,
  SaasStore as Store,
  SaasAuditPort as AuditPort,
} from './saas-foundation.js';
import {
  SaasIdentityError as SaplingError,
  tenantActive,
  atomic,
  text,
} from './saas-foundation.js';
import { AccessService } from './saas-access.js';

export interface StoredApiKey {
  id: string;
  name: string;
  digest: string;
  scopes: string[];
  expiresAt: string;
  revoked: boolean;
  createdAt: string;
  serviceAccountId?: string;
}
export type ServiceAccount = {
  id: string;
  name: string;
  scopes: string[];
  keyId: string;
  revision: number;
  createdAt: string;
  revoked: boolean;
};
export class IdentityService {
  constructor(
    private store: Store,
    private access: AccessService,
    private audit: AuditPort,
    private defaultTtlDays: number,
  ) {}
  private machineScopes(scopes: unknown): string[] {
    if (
      !Array.isArray(scopes) ||
      !scopes.length ||
      scopes.length > 50 ||
      scopes.some(
        (s) =>
          typeof s !== 'string' || !/^[a-zA-Z0-9_.-]+:[a-zA-Z0-9_.:-]+$/.test(s) || s.length > 100,
      )
    )
      throw new SaplingError('INVALID_SCOPE', 'Explicit bounded service scopes required');
    return [...new Set(scopes as string[])];
  }
  private machineKey(account: ServiceAccount, ttlDays: number) {
    if (!Number.isSafeInteger(ttlDays) || ttlDays < 1 || ttlDays > 90)
      throw new SaplingError('INVALID_TTL', 'Service credentials require 1–90 days');
    const id = randomUUID(),
      secret = 'spl_' + id + '.' + randomBytes(32).toString('base64url');
    const row: StoredApiKey = {
      id,
      name: account.name,
      digest: createHash('sha256').update(secret).digest('hex'),
      scopes: account.scopes,
      expiresAt: new Date(Date.now() + ttlDays * 86400000).toISOString(),
      revoked: false,
      createdAt: new Date().toISOString(),
      serviceAccountId: account.id,
    };
    return { row, secret };
  }
  async createServiceAccount(
    ctx: ActorContext,
    input: { name: string; scopes: string[]; ttlDays: number },
  ) {
    if (ctx.impersonatorId)
      throw new SaplingError(
        'FORBIDDEN',
        'Support sessions cannot manage machine credentials',
        403,
      );
    const scopes = this.machineScopes(input.scopes),
      name = text(input.name, 'name', 100);
    await this.access.requireService(ctx, 'apikeys:write');
    await this.access.requireGrant(ctx, scopes);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await this.access.requireService(ctx, 'apikeys:write', undefined, tx);
      for (const scope of scopes)
        if (!(await this.access.has(ctx, scope, undefined, tx)))
          throw new SaplingError('FORBIDDEN', 'Scope grant denied', 403);
      if ((await tx.list<ServiceAccount>(ctx.tenantId, 'service-accounts')).length >= 200)
        throw new SaplingError('LIMIT', 'Service account limit reached', 429);
      const account: ServiceAccount = {
        id: randomUUID(),
        name,
        scopes,
        keyId: '',
        revision: 1,
        createdAt: new Date().toISOString(),
        revoked: false,
      };
      const { row, secret } = this.machineKey(account, input.ttlDays);
      account.keyId = row.id;
      await tx.put(ctx.tenantId, 'service-accounts', account);
      await tx.put(ctx.tenantId, 'apikeys', row);
      await this.audit.record(
        ctx,
        'service-account.created',
        'service-accounts',
        account.id,
        { keyId: row.id, scopes, revision: 1 },
        tx,
      );
      return { account, secret, expiresAt: row.expiresAt };
    });
  }
  async rotateServiceAccount(
    ctx: ActorContext,
    id: string,
    input: { revision: number; scopes: string[]; ttlDays: number },
  ) {
    if (ctx.impersonatorId)
      throw new SaplingError(
        'FORBIDDEN',
        'Support sessions cannot manage machine credentials',
        403,
      );
    const scopes = this.machineScopes(input.scopes);
    await this.access.requireService(ctx, 'apikeys:write');
    await this.access.requireGrant(ctx, scopes);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await this.access.requireService(ctx, 'apikeys:write', undefined, tx);
      for (const scope of scopes)
        if (!(await this.access.has(ctx, scope, undefined, tx)))
          throw new SaplingError('FORBIDDEN', 'Scope grant denied', 403);
      const old = await tx.get<ServiceAccount>(ctx.tenantId, 'service-accounts', id);
      if (!old || old.revoked || old.revision !== input.revision)
        throw new SaplingError('CONFLICT', 'Service account changed', 409);
      const oldKey = await tx.get<StoredApiKey>(ctx.tenantId, 'apikeys', old.keyId);
      if (!oldKey || oldKey.serviceAccountId !== old.id)
        throw new SaplingError('CONFLICT', 'Service account key missing', 409);
      const account = { ...old, scopes, revision: old.revision + 1 };
      const { row, secret } = this.machineKey(account, input.ttlDays);
      account.keyId = row.id;
      await tx.put(ctx.tenantId, 'apikeys', { ...oldKey, revoked: true });
      await tx.put(ctx.tenantId, 'apikeys', row);
      await tx.put(ctx.tenantId, 'service-accounts', account);
      await this.audit.record(
        ctx,
        'service-account.rotated',
        'service-accounts',
        id,
        { oldKeyId: oldKey.id, keyId: row.id, scopes, revision: account.revision },
        tx,
      );
      return { account, secret, expiresAt: row.expiresAt };
    });
  }
  /** Permanently disable the account and its current credential in one audited transaction. */
  async revokeServiceAccount(ctx: ActorContext, id: string, revision: number) {
    if (ctx.impersonatorId)
      throw new SaplingError(
        'FORBIDDEN',
        'Support sessions cannot manage machine credentials',
        403,
      );
    text(id, 'service account id', 200);
    if (!Number.isSafeInteger(revision) || revision < 1)
      throw new SaplingError('INVALID_INPUT', 'Invalid service account revision');
    await this.access.requireService(ctx, 'apikeys:write');
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await this.access.requireService(ctx, 'apikeys:write', undefined, tx);
      const account = await tx.get<ServiceAccount>(ctx.tenantId, 'service-accounts', id);
      if (!account || account.revoked || account.revision !== revision)
        throw new SaplingError('CONFLICT', 'Service account changed', 409);
      const key = await tx.get<StoredApiKey>(ctx.tenantId, 'apikeys', account.keyId);
      if (!key || key.serviceAccountId !== account.id)
        throw new SaplingError('CONFLICT', 'Service account key missing', 409);
      await tx.put(ctx.tenantId, 'apikeys', { ...key, revoked: true });
      const next = { ...account, revoked: true, revision: revision + 1 };
      await tx.put(ctx.tenantId, 'service-accounts', next);
      await this.audit.record(
        ctx,
        'service-account.revoked',
        'service-accounts',
        id,
        { keyId: key.id, revision: next.revision },
        tx,
      );
      return next;
    });
  }
  async listServiceAccounts(ctx: ActorContext) {
    await this.access.requireService(ctx, 'apikeys:read');
    return (await this.store.list<ServiceAccount>(ctx.tenantId, 'service-accounts')).map(
      ({ id, name, scopes, keyId, revision, createdAt, revoked }) => ({
        id,
        name,
        scopes,
        keyId,
        revision,
        createdAt,
        revoked,
      }),
    );
  }
  /** Raw secret is returned once; only its SHA-256 digest is retained. */
  async createApiKey(
    ctx: ActorContext,
    input: { name: string; scopes: string[]; ttlDays?: number },
  ) {
    await this.access.requireService(ctx, 'apikeys:write');
    await this.access.requireGrant(ctx, input.scopes);
    const ttl = input.ttlDays ?? this.defaultTtlDays;
    if (!Number.isFinite(ttl) || ttl <= 0 || ttl > 3650)
      throw new SaplingError('INVALID_TTL', 'API key TTL must be in (0, 3650] days');
    const id = randomUUID();
    const secret = randomBytes(32).toString('base64url');
    const key = `spl_${id}.${secret}`;
    const row: StoredApiKey = {
      id,
      name: input.name,
      digest: createHash('sha256').update(key).digest('hex'),
      scopes: [...new Set(input.scopes)],
      expiresAt: new Date(Date.now() + ttl * 86400000).toISOString(),
      revoked: false,
      createdAt: new Date().toISOString(),
    };
    await this.store.put(ctx.tenantId, 'apikeys', row);
    await this.audit.record(ctx, 'apikey.created', 'apikeys', id, {
      name: input.name,
      scopes: row.scopes,
    });
    return { id, secret: key, expiresAt: row.expiresAt };
  }
  async verifyApiKey(
    tenantId: string,
    key: string,
  ): Promise<{ id: string; scopes: string[]; serviceAccountId?: string } | undefined> {
    if (!(await tenantActive(this.store, tenantId))) return undefined;
    const match = /^spl_([0-9a-f-]{36})\.([A-Za-z0-9_-]{40,50})$/.exec(key);
    if (!match) return undefined;
    const row = await this.store.get<StoredApiKey>(tenantId, 'apikeys', match[1]);
    if (
      !row ||
      row.revoked ||
      !Number.isFinite(Date.parse(row.expiresAt)) ||
      Date.parse(row.expiresAt) <= Date.now()
    )
      return undefined;
    if (row.serviceAccountId) {
      const account = await this.store.get<ServiceAccount>(
        tenantId,
        'service-accounts',
        row.serviceAccountId,
      );
      if (!account || account.revoked || account.keyId !== row.id) return undefined;
    }
    const attempted = createHash('sha256').update(key).digest();
    const expected = Buffer.from(row.digest, 'hex');
    if (expected.length !== attempted.length || !(await tenantActive(this.store, tenantId)))
      return undefined;
    return timingSafeEqual(attempted, expected)
      ? {
          id: row.id,
          scopes: row.scopes,
          ...(row.serviceAccountId && { serviceAccountId: row.serviceAccountId }),
        }
      : undefined;
  }
  async revokeApiKey(ctx: ActorContext, id: string) {
    await this.access.requireService(ctx, 'apikeys:write');
    const row = await this.store.get<StoredApiKey>(ctx.tenantId, 'apikeys', id);
    if (!row) return false;
    if (row.serviceAccountId) {
      return atomic(this.store, ctx.tenantId, async (tx) => {
        await this.access.requireService(ctx, 'apikeys:write', undefined, tx);
        const current = await tx.get<StoredApiKey>(ctx.tenantId, 'apikeys', id);
        if (!current || current.revoked) return false;
        await tx.put(ctx.tenantId, 'apikeys', { ...current, revoked: true });
        await this.audit.record(ctx, 'apikey.revoked', 'apikeys', id, {}, tx);
        return true;
      });
    }
    await this.store.put(ctx.tenantId, 'apikeys', { ...row, revoked: true });
    await this.audit.record(ctx, 'apikey.revoked', 'apikeys', id);
    return true;
  }
  async listKeys(ctx: ActorContext) {
    await this.access.requireService(ctx, 'apikeys:read');
    return (await this.store.list<StoredApiKey>(ctx.tenantId, 'apikeys')).map(
      ({ id, name, scopes, expiresAt, revoked, createdAt, serviceAccountId }) => ({
        id,
        name,
        scopes,
        expiresAt,
        revoked,
        createdAt,
        ...(serviceAccountId && { serviceAccountId }),
      }),
    );
  }
}
