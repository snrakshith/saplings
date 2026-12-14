import { Router } from 'express';
import type { SaplingSDK } from '@saplings/sdk';
import { body, RequestError, type createServiceAuth } from '../services/auth.js';
import {
  sandboxActor,
  sandboxAI,
  simulateSubscription,
  simulateCheckout,
} from '../services/sandbox.js';

const prefix = '/api/starter/sandbox';

export function sandboxRoutes(
  sdk: () => Promise<SaplingSDK>,
  auth: ReturnType<typeof createServiceAuth>,
  enabled: boolean,
): Router {
  const router = Router();
  async function actor(req: import('express').Request) {
    if (req.get('authorization')) throw new RequestError('Browser session required.', 401);
    const user = await auth.identity(req, true);
    if (!user || !user.permissions.includes('category-records:write'))
      throw new RequestError('Sandbox permission required.', 403);
    return { tenantId: user.tenantId, actorId: user.userId, permissions: user.permissions };
  }
  router.get(prefix, async (req, res) => {
    await actor(req);
    res.json({ enabled, mode: enabled ? 'mock' : 'off' });
  });
  router.post(prefix + '/subscription', async (req, res) => {
    const ctx = await actor(req);
    if (!enabled) throw new RequestError('Sandbox is disabled.', 503);
    res.json(await simulateSubscription(await sdk(), ctx, body(req)));
  });
  router.post(prefix + '/checkout', async (req, res) => {
    const ctx = await actor(req);
    if (!enabled) throw new RequestError('Sandbox is disabled.', 503);
    res.json(await simulateCheckout(await sdk(), ctx, body(req)));
  });
  router.post(prefix + '/ai', async (req, res) => {
    const ctx = await actor(req);
    if (!enabled) throw new RequestError('Sandbox is disabled.', 503);
    const input = body(req);
    const ai = sandboxAI((await sdk()).store);
    res.json({ mode: 'mock', ...(await ai.generate(sandboxActor(ctx), input)) });
  });
  router.get(prefix + '/ai', async (req, res) => {
    const ctx = await actor(req);
    if (!enabled) throw new RequestError('Sandbox is disabled.', 503);
    res.json({ mode: 'mock', ...(await sandboxAI((await sdk()).store).status(sandboxActor(ctx))) });
  });
  return router;
}
