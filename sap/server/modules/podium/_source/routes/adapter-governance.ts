import { trackRequest } from '../hosting-security.js';
import { Router } from 'express';
import { InputError } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import type { ConsoleStore } from '../store.js';

export function adapterGovernanceRoutes(store: ConsoleStore) {
  const router = Router();
  const base = '/projects/:projectId/tenants/:tenantId/environments/:environment/adapters';
  const scope = (params: Record<string, string | string[]>) => {
    const { projectId, tenantId, environment } = params;
    if (
      typeof projectId !== 'string' ||
      typeof tenantId !== 'string' ||
      typeof environment !== 'string'
    )
      throw new InputError('Invalid adapter scope.');
    return { project: projectId, tenant: tenantId, environment };
  };
  const adapter = (value: unknown) => {
    if (typeof value !== 'string') throw new InputError('Invalid adapter key.');
    return value;
  };
  router.get(base, (req, res) => {
    const { query, category, verification, implementation } = req.query;
    res.json(
      store.adapters.catalog(
        currentOperator(res),
        scope(req.params),
        query,
        category,
        verification,
        implementation,
      ),
    );
  });
  router.get(base + '/:adapter', (req, res) => {
    res.json(
      store.adapters.detail(currentOperator(res), scope(req.params), adapter(req.params.adapter)),
    );
  });
  router.get(base + '/:adapter/:action', (req, res) => {
    const s = scope(req.params),
      id = adapter(req.params.adapter),
      actor = currentOperator(res);
    if (req.params.action === 'replacement') {
      res.json(store.adapters.replacementPreview(actor, s, id, req.query.target));
      return;
    }
    const raw = req.query.before;
    if (raw !== undefined && (typeof raw !== 'string' || !/^[1-9]\d{0,15}$/.test(raw)))
      throw new InputError('Invalid adapter cursor.');
    const before = raw === undefined ? undefined : Number(raw);
    if (req.params.action === 'history') res.json(store.adapters.history(actor, s, id, before));
    else if (req.params.action === 'resilience') res.json(store.adapters.resilience(actor, s, id));
    else if (req.params.action === 'audit') res.json(store.adapters.audit(actor, s, id, before));
    else throw new InputError('Unknown adapter action.', 404);
  });
  router.post(base + '/:adapter/:action', async (req, res) =>
    trackRequest(req, async () => {
      const s = scope(req.params),
        id = adapter(req.params.adapter),
        actor = currentOperator(res);
      switch (req.params.action) {
        case 'resilience':
          res.json(store.adapters.configureResilience(actor, s, id, req.body));
          return;
        case 'preflight':
          res.json(await store.adapters.preflight(actor, s, id, req.body));
          return;
        case 'draft':
          res.status(201).json(store.adapters.draft(actor, s, id, req.body));
          return;
        case 'approve':
          res.json(store.adapters.approve(actor, s, id, req.body));
          return;
        case 'rollback':
          res.status(201).json(store.adapters.rollback(actor, s, id, req.body));
          return;
        case 'deactivate':
        case 'revoke':
          res.json(store.adapters.revoke(actor, s, id, req.body));
          return;
        case 'probe':
          res.json(await store.adapters.probe(actor, s, id, req.body));
          return;
        default:
          throw new InputError('Unknown adapter action.', 404);
      }
    }),
  );
  const tools =
    '/projects/:projectId/tenants/:tenantId/environments/:environment/integration-tools';
  router.get(tools, (req, res) =>
    res.json(store.integrationTools.inventory(currentOperator(res), scope(req.params))),
  );
  router.post(tools + '/:action', async (req, res) =>
    trackRequest(req, async () => {
      const actor = currentOperator(res),
        s = scope(req.params);
      switch (req.params.action) {
        case 'review-plugin':
          res.json(store.integrationTools.review(actor, s, req.body));
          return;
        case 'activate-plugin':
          res.json(store.integrationTools.activate(actor, s, req.body));
          return;
        case 'revoke-plugin':
          res.json(store.integrationTools.revoke(actor, s, req.body));
          return;
        case 'invoke-plugin':
          res.json(await store.integrationTools.invoke(actor, s, req.body));
          return;
        case 'rebuild-index':
          res.json(store.integrationTools.start(actor, s, req.body));
          return;
        case 'advance-index':
          res.json(store.integrationTools.advance(actor, s, req.body));
          return;
        case 'query-index':
          res.json(await store.integrationTools.query(actor, s, req.body));
          return;
        default:
          throw new InputError('Unknown integration tool action.', 404);
      }
    }),
  );
  return router;
}
