import type { ActorContext } from '@saplings/types/core';
import { createHash } from 'node:crypto';
import { Router } from 'express';
import { StoreRateState, type SaplingSDK } from '@saplings/sdk';
import { body, RequestError, type createServiceAuth } from '../services/auth.js';

const adminPath = '/api/starter/machine';
const usagePath = '/api/v1/usage';
const scopes = ['billing:read', 'billing:meter'];
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function machineRoutes(
  sdk: () => Promise<SaplingSDK>,
  auth: ReturnType<typeof createServiceAuth>,
  options: { enabled: boolean; tenantId: string; origin?: URL },
): Router {
  const router = Router();
  const period = () => new Date().toISOString().slice(0, 7);
  async function administrator(req: import('express').Request): Promise<ActorContext> {
    if (req.get('authorization')) throw new RequestError('Browser session required.', 401);
    const user = await auth.identity(req, true);
    if (
      !user ||
      user.tenantId !== options.tenantId ||
      !user.permissions.includes('machine-api:admin')
    )
      throw new RequestError('Machine API administrator required.', 403);
    return {
      tenantId: user.tenantId,
      actorId: user.userId,
      permissions: ['apikeys:read', 'apikeys:write', 'billing:write', ...scopes],
    };
  }
  function requireEnabled() {
    if (!options.enabled) throw new RequestError('Machine API disabled.', 503);
  }
  router.get(adminPath, async (req, res) => {
    const ctx = await administrator(req);
    const app = options.enabled ? await sdk() : undefined;
    res.set('Cache-Control', 'no-store').json({
      enabled: options.enabled,
      keys: app ? await app.identity.listKeys(ctx) : [],
      usage: app ? await app.billing.getUsage(ctx, 'api.requests', period()) : null,
    });
  });
  router.post(adminPath + '/keys', async (req, res) => {
    requireEnabled();
    const ctx = await administrator(req);
    const input = body(req);
    if (
      Object.keys(input).length !== 1 ||
      typeof input.name !== 'string' ||
      !input.name.trim() ||
      input.name.length > 80
    )
      throw new RequestError('Enter a key name.');
    const app = await sdk();
    const rate = new StoreRateState(app.store);
    if ((await rate.increment(hash([ctx.tenantId, ctx.actorId, 'key-create']), 60000)).count > 5)
      throw new RequestError('Key creation rate exceeded.', 429);
    if (
      (await app.identity.listKeys(ctx)).filter(
        (key) => !key.revoked && Date.parse(key.expiresAt) > Date.now(),
      ).length >= 25
    )
      throw new RequestError('Active key limit reached.', 429);
    const key = await app.identity.createApiKey(ctx, {
      name: input.name.trim(),
      scopes,
      ttlDays: 30,
    });
    res.status(201).set('Cache-Control', 'no-store').json(key);
  });
  router.post(adminPath + '/revoke', async (req, res) => {
    requireEnabled();
    const ctx = await administrator(req);
    const input = body(req);
    if (
      Object.keys(input).length !== 1 ||
      typeof input.id !== 'string' ||
      !/^[a-f0-9-]{36}$/.test(input.id)
    )
      throw new RequestError('Invalid key ID.');
    res.json({ revoked: await (await sdk()).identity.revokeApiKey(ctx, input.id) });
  });
  router.use(usagePath, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!options.enabled) return res.sendStatus(404);
    if (
      options.origin
        ? req.get('host') !== options.origin.host
        : !/^(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(req.get('host') ?? '')
    )
      return res.sendStatus(404);
    if (req.get('x-tenant-id') || req.get('x-saplings-tenant') || req.get('cookie'))
      throw new RequestError('Only scoped machine credentials are accepted.', 400);
    next();
  });
  async function machine(req: import('express').Request, permission: string) {
    const app = await sdk();
    const token = /^Bearer (spl_[a-f0-9-]{36}\.[A-Za-z0-9_-]{40,50})$/.exec(
      req.get('authorization') ?? '',
    )?.[1];
    const rate = new StoreRateState(app.store);
    if ((await rate.increment(hash([options.tenantId, 'machine-ingress']), 60000)).count > 600)
      throw new RequestError('Machine API ingress rate exceeded.', 429);
    const verified = token && (await app.identity.verifyApiKey(options.tenantId, token));
    if (!verified) throw new RequestError('Invalid machine credential.', 401);
    if (!verified.scopes.includes(permission)) throw new RequestError('Scope denied.', 403);
    if (
      (
        await rate.increment(
          // Only public principal identifiers enter this bucket, never bearer credentials.
          JSON.stringify([
            options.tenantId,
            verified.serviceAccountId ?? verified.id,
            'machine-usage',
          ]),
          60000,
        )
      ).count > 60
    )
      throw new RequestError('Machine API rate exceeded.', 429);
    const ctx = {
      tenantId: options.tenantId,
      actorId: verified.serviceAccountId
        ? 'service-account:' + verified.serviceAccountId
        : 'key:' + verified.id,
      permissions: verified.scopes,
    };
    return { app, ctx };
  }
  router.get(usagePath, async (req, res) => {
    const { app, ctx } = await machine(req, 'billing:read');
    res.json(await app.billing.getUsage(ctx, 'api.requests', period()));
  });
  router.post(usagePath, async (req, res) => {
    const { app, ctx } = await machine(req, 'billing:meter');
    const input = body(req);
    const key = req.get('idempotency-key');
    if (
      Object.keys(input).length !== 1 ||
      typeof input.quantity !== 'number' ||
      !Number.isSafeInteger(input.quantity) ||
      input.quantity < 1 ||
      input.quantity > 1000 ||
      !key ||
      !/^[A-Za-z0-9_-]{8,128}$/.test(key)
    )
      throw new RequestError('Valid quantity and idempotency key required.');
    const month = period();
    // Fixed default quota; only initialize a missing month, never override a configured limit.
    const configuration = { ...ctx, permissions: ['billing:read', 'billing:write'] };
    await app.billing.ensureQuota(configuration, 'api.requests', 1000, month);
    res.json(
      await app.billing.meter(ctx, 'api.requests', input.quantity, month, hash([ctx.actorId, key])),
    );
  });
  return router;
}
