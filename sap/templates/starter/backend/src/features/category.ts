import type { ActorContext } from '@saplings/types/core';
import { createHash } from 'node:crypto';
import { Router, type Request } from 'express';
import { RateLimiterMemory } from 'rate-limiter-flexible';
import type { RateState } from '@saplings/security';
import {
  ResourceService,
  StoreRateState,
  transactionalHttpOperation,
  type SaplingSDK,
  type ResourceRecord,
  type JsonRecord,
} from '@saplings/sdk';
import { body, RequestError, type createServiceAuth } from '../services/auth.js';
import { categoryDefinition, type CategoryDefinition } from './category-definition.js';

const path = '/api/starter/category';
const collection = 'category-records';

export function categoryRoutes(
  sdk: () => Promise<SaplingSDK>,
  auth: Pick<ReturnType<typeof createServiceAuth>, 'identity'>,
  definition: CategoryDefinition | undefined = categoryDefinition(),
  rateState?: RateState,
): Router {
  const router = Router();
  if (!definition) return router;
  // A single bounded process-level bucket precedes durable peer and actor limits.
  // The mounted path is constant, so varying source addresses cannot grow this store.
  const ingress = new RateLimiterMemory({ points: 6000, duration: 60 });
  router.use(path, async (req, res, next) => {
    try {
      await ingress.consume(req.baseUrl);
    } catch {
      res.set('Retry-After', '60').status(429).json({ error: 'Too many category requests.' });
      return;
    }
    next();
  });
  async function limit(key: string, maximum: number) {
    const state = rateState ?? new StoreRateState((await sdk()).store);
    const { count } = await state.increment(key, 60_000);
    if (count > maximum) throw new RequestError('Too many category requests.', 429);
  }
  async function actor(req: Request): Promise<ActorContext> {
    // Never trust forwarded IP headers directly. Deploy behind an independently limited ingress.
    await limit(JSON.stringify(['category', 'peer', req.socket.remoteAddress ?? 'unknown']), 600);
    if (req.get('authorization')) throw new RequestError('Browser session required.', 401);
    const user = await auth.identity(req, true);
    if (!user?.tenantId || !user.userId) throw new RequestError('Sign in to continue.', 401);
    await limit(JSON.stringify(['category', 'actor', user.tenantId, user.userId]), 120);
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
      canReview: Boolean(
        definition.reviewTransitions && ctx.permissions?.includes(collection + ':review'),
      ),
      reviewTransitions: definition.reviewTransitions ?? {},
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
  router.get(path + '/reviews', async (req, res) => {
    const ctx = await actor(req);
    const app = await sdk();
    await app.authorize(ctx, collection + ':review');
    const transitions = definition.reviewTransitions;
    if (!transitions) throw new RequestError('Review not enabled.', 404);
    const records = new ResourceService(collection, app.store, app.access, app.audit);
    const items = await records.list(ctx, { limit: 100 });
    res
      .set('Cache-Control', 'no-store')
      .json(
        items
          .filter(
            (row) =>
              row.ownerId !== ctx.actorId &&
              Object.hasOwn(transitions, String((row.result as JsonRecord).status)),
          )
          .map(({ id, result, createdAt }) => ({ id, result, createdAt })),
      );
  });
  router.post(path + '/transition', async (req, res) => {
    const ctx = await actor(req);
    const app = await sdk();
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
    const reviewTransitions = definition.reviewTransitions ?? {};
    const review = Object.hasOwn(reviewTransitions, from) && reviewTransitions[from].includes(to);
    const permission = collection + (review ? ':review' : ':write');
    await app.authorize(ctx, permission);
    const transitions = definition.transitions ?? {};
    if (!review && (!Object.hasOwn(transitions, from) || !transitions[from].includes(to)))
      throw new RequestError('Lifecycle transition is not allowed.', 409);
    async function permitted(row: ResourceRecord | undefined) {
      if (!row || (!review && row.ownerId !== ctx.actorId))
        throw new RequestError('Record not found.', 404);
      if (review && row.ownerId === ctx.actorId)
        throw new RequestError('Independent reviewer required.', 403);
      return row;
    }
    const response = await transactionalHttpOperation(
      app.store,
      ctx,
      { operation: collection + ':transition', key, method: 'POST', input },
      async (tx) => {
        const row = await permitted(await tx.get<ResourceRecord>(ctx.tenantId, collection, id));
        await app.access.requireService(ctx, permission, row, tx);
        const current = row.result as Record<string, unknown>;
        if (current.status !== from)
          throw new RequestError('Record changed; reload before updating.', 409);
        const result = { ...current, status: to };
        const next = { ...row, result, updatedAt: new Date().toISOString() };
        await app.access.requireService(ctx, permission, next, tx);
        await tx.put(ctx.tenantId, collection, next);
        await app.audit.record(ctx, collection + '.transitioned', collection, id, { from, to }, tx);
        return { status: 200, body: { id, result, createdAt: row.createdAt } };
      },
      async (tx) => {
        const row = await permitted(await tx.get<ResourceRecord>(ctx.tenantId, collection, id));
        await app.access.requireService(ctx, permission, row, tx);
      },
    );
    res.status(response.status).set('Cache-Control', 'no-store').json(response.body);
  });
  return router;
}
