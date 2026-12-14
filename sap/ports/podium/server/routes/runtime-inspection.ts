import { Router } from 'express';
import { isEnvironment } from '../../environments.js';
import { InputError, object } from '../input.js';
import { randomUUID } from 'node:crypto';
import { trackRequest } from '../hosting-security.js';
import { currentOperator } from '../middleware/access.js';
import { environmentAllowed } from '../middleware/operator-policy.js';
import type { ConsoleStore } from '../store.js';
import type { runtimeInspectionHost } from '../runtime-inspection.js';
export function runtimeInspectionRoutes(
  store: ConsoleStore,
  host?: ReturnType<typeof runtimeInspectionHost>,
) {
  const router = Router();
  const admin = '/projects/:projectId/tenants/:tenantId/environments/:environment/kingsman-admin';
  router.get(admin, async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, tenantId, environment } = req.params,
        actor = currentOperator(res);
      if (
        !isEnvironment(environment) ||
        !['admin', 'operator'].includes(actor.role) ||
        actor.id.startsWith('emergency:') ||
        !environmentAllowed(actor, environment)
      )
        throw new InputError('Runtime administrator required.', 403);
      store.tenant(projectId, tenantId);
      const scope = { projectId, tenantId, environment };
      if (!host?.adminConfigured(scope)) {
        res.json({ configured: false });
        return;
      }
      res.json({
        configured: true,
        result: await host.administer(scope, actor.id, randomUUID(), { action: 'status' }),
      });
    }),
  );
  router.post(admin, async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, tenantId, environment } = req.params,
        actor = currentOperator(res);
      if (
        !isEnvironment(environment) ||
        !['admin', 'operator'].includes(actor.role) ||
        actor.id.startsWith('emergency:') ||
        !environmentAllowed(actor, environment)
      )
        throw new InputError('Runtime administrator required.', 403);
      store.tenant(projectId, tenantId);
      const scope = { projectId, tenantId, environment };
      if (!host?.adminConfigured(scope))
        throw new InputError('Runtime administration unavailable.', 503);
      const body = object(req.body);
      if (
        Object.keys(body).sort().join(',') !== 'operation,operationId' ||
        typeof body.operationId !== 'string' ||
        !/^[a-f0-9-]{36}$/.test(body.operationId)
      )
        throw new InputError('Invalid operation ID.');
      const operation = object(body.operation);
      if (
        ![
          'client-create',
          'client-update',
          'client-revoke',
          'member-add',
          'member-remove',
        ].includes(String(operation.action))
      )
        throw new InputError('Invalid administrative action.');
      res.json(await host.administer(scope, actor.id, body.operationId, operation));
    }),
  );
  router.get(
    '/projects/:projectId/tenants/:tenantId/environments/:environment/runtime-inspection/:view',
    async (req, res) => {
      const { projectId, tenantId, environment, view } = req.params,
        actor = currentOperator(res);
      if (
        !isEnvironment(environment) ||
        !['kingsman', 'harbor'].includes(view) ||
        actor.id.startsWith('emergency:') ||
        !environmentAllowed(actor, environment)
      )
        throw new InputError('Runtime inspection denied.', 403);
      store.tenant(projectId, tenantId);
      const scope = { projectId, tenantId, environment };
      if (!host?.configured(scope)) return res.json({ configured: false });
      res.json({ configured: true, result: await host.read(scope, view as 'kingsman' | 'harbor') });
    },
  );
  return router;
}
