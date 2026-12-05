import { Router } from 'express';
import { isEnvironment } from '../../environments.js';
import { InputError, object } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import { environmentAllowed } from '../middleware/operator-policy.js';
import type { ConsoleStore } from '../store.js';
import {
  projectRuntimeStatus,
  type TenantRuntimeProvider,
  type TenantRuntimeTarget,
} from '../runtime-tenant.js';

export function runtimeTenantRoutes(store: ConsoleStore, provider?: TenantRuntimeProvider) {
  const router = Router();
  const base = '/projects/:projectId/tenants/:tenantId/environments/:environment/runtime-tenant';
  function target(params: Record<string, string | string[]>): TenantRuntimeTarget {
    const { projectId, tenantId, environment } = params;
    if (
      typeof projectId !== 'string' ||
      typeof tenantId !== 'string' ||
      typeof environment !== 'string' ||
      !isEnvironment(environment)
    )
      throw new InputError('Invalid tenant runtime target.');
    store.tenant(projectId, tenantId);
    return { projectId, tenantId, environment };
  }
  const available = (scope: TenantRuntimeTarget) =>
    provider && (provider.mode === 'live' || ['development', 'test'].includes(scope.environment));
  router.get(base, async (req, res) => {
    const scope = target(req.params);
    const grant = currentOperator(res);
    if (!environmentAllowed(grant, scope.environment)) throw new InputError('Forbidden.', 403);
    if (!provider || !available(scope)) {
      res.json({ configured: false, mode: null, record: null });
      return;
    }
    const record = await provider.status(scope, grant.id);
    res.json({
      configured: true,
      mode: provider.mode,
      record: record === null ? null : projectRuntimeStatus(record),
    });
  });
  router.post(base, async (req, res) => {
    const scope = target(req.params);
    const grant = currentOperator(res);
    if (
      !['admin', 'operator'].includes(grant.role) ||
      !environmentAllowed(grant, scope.environment)
    )
      throw new InputError('Runtime operator required.', 403);
    if (!provider || !available(scope)) throw new InputError('Tenant runtime not configured.', 503);
    const { action, revision } = object(req.body);
    if (
      Object.keys(req.body).length !== 2 ||
      typeof revision !== 'number' ||
      !Number.isSafeInteger(revision)
    )
      throw new InputError('Invalid tenant lifecycle request.');
    try {
      if (action === 'provision' && revision === 0) {
        const tenant = store.tenant(scope.projectId, scope.tenantId);
        res.json({
          mode: provider.mode,
          record: projectRuntimeStatus(await provider.provision(scope, grant.id, tenant.name)),
        });
      } else if ((action === 'activate' || action === 'suspend') && revision >= 1) {
        res.json({
          mode: provider.mode,
          record: projectRuntimeStatus(await provider.transition(scope, grant.id, revision, action)),
        });
      } else throw new InputError('Invalid tenant lifecycle action.');
    } catch (error) {
      if (error instanceof InputError) throw error;
      const status = (error as { statusCode?: unknown })?.statusCode;
      throw new InputError('Tenant lifecycle request rejected.', status === 409 ? 409 : 502);
    }
  });
  return router;
}
