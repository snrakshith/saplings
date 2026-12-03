import { createHash } from 'node:crypto';
import { Router } from 'express';
import { ResourceService, type ActorContext, type SaplingSDK } from '@saplings/sdk';
import { body, RequestError, type createServiceAuth } from '../services/auth.js';
import { categoryDefinition, type CategoryDefinition } from './category-definition.js';

const path = '/api/starter/category';
const collection = 'category-records';

export function categoryRoutes(
  sdk: () => Promise<SaplingSDK>,
  auth: Pick<ReturnType<typeof createServiceAuth>, 'identity'>,
  definition: CategoryDefinition | undefined = categoryDefinition(),
): Router {
  const router = Router();
  if (!definition) return router;
  async function actor(req: import('express').Request): Promise<ActorContext> {
    if (req.get('authorization')) throw new RequestError('Browser session required.', 401);
    const user = await auth.identity(req, true);
    if (!user?.tenantId || !user.userId) throw new RequestError('Sign in to continue.', 401);
    return {
      tenantId: user.tenantId,
      actorId: user.userId,
      permissions: user.permissions ?? [],
    };
  }
  router.get(path + '/schema', async (req, res) => {
    const ctx = await actor(req);
    await (await sdk()).authorize(ctx, collection + ':read');
    res.set('Cache-Control', 'no-store').json({
      title: definition.title,
      fields: definition.fields,
      canWrite: ctx.permissions?.includes(collection + ':write') ?? false,
    });
  });
  router.get(path + '/records', async (req, res) => {
    const ctx = await actor(req);
    const app = await sdk();
    const records = new ResourceService(collection, app.store, app.access, app.audit);
    const items = await records.list(ctx, { limit: 100, filter: { ownerId: ctx.actorId } });
    res.set('Cache-Control', 'no-store').json(
      items.map(({ id, result, createdAt }) => ({
        id,
        result,
        createdAt,
      })),
    );
  });
  router.post(path + '/records', async (req, res) => {
    const ctx = await actor(req);
    const app = await sdk();
    await app.authorize(ctx, collection + ':write');
    const input = body(req);
    const key = req.get('idempotency-key');
    if (!key || !/^[A-Za-z0-9_-]{8,128}$/.test(key))
      throw new RequestError('Valid idempotency key required.');
    let result;
    try {
      result = definition.prepare(input);
    } catch {
      throw new RequestError('Invalid category input.');
    }
    const inputDigest = createHash('sha256')
      .update(JSON.stringify(Object.entries(input).sort(([a], [b]) => a.localeCompare(b))))
      .digest('hex');
    const records = new ResourceService(collection, app.store, app.access, app.audit);
    const row = await records.create(ctx, { ownerId: ctx.actorId, result, inputDigest }, key);
    res.status(201).set('Cache-Control', 'no-store').json({
      id: row.id,
      result: row.result,
      createdAt: row.createdAt,
    });
  });
  return router;
}
