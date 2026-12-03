import { createHash } from 'node:crypto';
import { Router } from 'express';
import {
  ResourceService,
  transactionalHttpOperation,
  type ActorContext,
  type SaplingSDK,
  type ResourceRecord,
} from '@saplings/sdk';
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
      transitions: definition.transitions ?? {},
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
  router.post(path + '/transition', async (req, res) => {
    const ctx = await actor(req);
    const app = await sdk();
    await app.authorize(ctx, collection + ':write');
    const input = body(req);
    const { id, from, to } = input;
    const key = req.get('idempotency-key');
    if (
      Object.keys(input).length !== 3 ||
      typeof id !== 'string' ||
      !/^[a-f0-9-]{36}$/.test(id) ||
      typeof from !== 'string' ||
      typeof to !== 'string' ||
      !key ||
      !/^[A-Za-z0-9_-]{8,128}$/.test(key)
    )
      throw new RequestError('Invalid lifecycle operation.');
    const transitions = definition.transitions ?? {};
    if (!Object.hasOwn(transitions, from) || !transitions[from].includes(to))
      throw new RequestError('Lifecycle transition is not allowed.', 409);
    const response = await transactionalHttpOperation(
      app.store,
      ctx,
      { operation: collection + ':transition', key, method: 'POST', input },
      async (tx) => {
        const row = await tx.get<ResourceRecord>(ctx.tenantId, collection, id);
        if (!row || row.ownerId !== ctx.actorId) throw new RequestError('Record not found.', 404);
        await app.access.requireService(ctx, collection + ':write', row, tx);
        const current = row.result as Record<string, unknown>;
        if (current.status !== from)
          throw new RequestError('Record changed; reload before updating.', 409);
        const result = { ...current, status: to };
        const next = { ...row, result, updatedAt: new Date().toISOString() };
        await app.access.requireService(ctx, collection + ':write', next, tx);
        await tx.put(ctx.tenantId, collection, next);
        await app.audit.record(ctx, collection + '.transitioned', collection, id, { from, to }, tx);
        return { status: 200, body: { id, result, createdAt: row.createdAt } };
      },
      async (tx) => {
        const row = await tx.get<ResourceRecord>(ctx.tenantId, collection, id);
        if (!row || row.ownerId !== ctx.actorId) throw new RequestError('Record not found.', 404);
        await app.access.requireService(ctx, collection + ':write', row, tx);
      },
    );
    res.status(response.status).set('Cache-Control', 'no-store').json(response.body);
  });
  return router;
}
