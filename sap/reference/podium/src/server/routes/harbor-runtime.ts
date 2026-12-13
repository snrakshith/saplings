import { Router } from 'express';
import { isEnvironment } from '../../environments.js';
import { InputError, object } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import { environmentAllowed } from '../middleware/operator-policy.js';
import type { ConsoleStore } from '../store.js';
import type { HarborRuntimeProvider } from '../harbor-runtime.js';
export function harborRuntimeRoutes(store: ConsoleStore, provider?: HarborRuntimeProvider) {
  const router = Router(),
    base = '/projects/:projectId/tenants/:tenantId/environments/:environment/harbor-runtime';
  function scope(params: Record<string, string | string[]>) {
    const { projectId, tenantId, environment } = params;
    if (
      typeof projectId !== 'string' ||
      typeof tenantId !== 'string' ||
      typeof environment !== 'string' ||
      !isEnvironment(environment)
    )
      throw new InputError('Invalid Harbor scope.');
    store.tenant(projectId, tenantId);
    return { projectId, tenantId, environment };
  }
  router.get(base, async (req, res) => {
    const s = scope(req.params),
      actor = currentOperator(res);
    if (!environmentAllowed(actor, s.environment)) throw new InputError('Forbidden.', 403);
    if (
      !provider ||
      (provider.mode === 'mock' && !['development', 'test'].includes(s.environment))
    ) {
      res.json({ configured: false });
      return;
    }
    res.json({
      configured: true,
      mode: provider.mode,
      inventory: await provider.inventory(s, actor),
    });
  });
  router.post(base + '/:action', async (req, res) => {
    const s = scope(req.params),
      actor = currentOperator(res),
      action = req.params.action,
      body = object(req.body);
    if (
      !environmentAllowed(actor, s.environment) ||
      !['admin', 'editor', 'operator'].includes(actor.role)
    )
      throw new InputError('Forbidden.', 403);
    if (!provider) throw new InputError('Harbor runtime not configured.', 503);
    if (
      typeof body.revision !== 'number' ||
      !Number.isSafeInteger(body.revision) ||
      body.revision < 0
    )
      throw new InputError('Invalid expected revision.');
    const rev = body.revision;
    if (action === 'preview' && Object.keys(body).length === 2 && Object.hasOwn(body, 'config')) {
      res.json(await provider.preview(s, actor, rev, body.config));
      return;
    }
    if (
      action === 'propose' &&
      ['admin', 'editor'].includes(actor.role) &&
      Object.keys(body).length === 3 &&
      typeof body.digest === 'string'
    ) {
      res.json(await provider.propose(s, actor, rev, body.config, body.digest));
      return;
    }
    if (
      action === 'rollback' &&
      ['admin', 'editor'].includes(actor.role) &&
      Object.keys(body).length === 2 &&
      typeof body.prior === 'number'
    ) {
      res.json(await provider.rollback(s, actor, rev, body.prior));
      return;
    }
    if (
      action === 'approve' &&
      ['admin', 'operator'].includes(actor.role) &&
      Object.keys(body).length === 2 &&
      typeof body.digest === 'string'
    ) {
      res.json(await provider.approve(s, actor, rev, body.digest));
      return;
    }
    throw new InputError('Invalid or unauthorized Harbor action.', 403);
  });
  return router;
}
