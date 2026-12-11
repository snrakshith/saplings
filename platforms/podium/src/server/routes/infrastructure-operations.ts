import { Router } from 'express';
import { deploymentKey, type DeploymentTarget } from '@saplings/infra';
import { InputError } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import { environmentAllowed } from '../middleware/operator-policy.js';
import { trackRequest } from '../hosting-security.js';
import {
  readActions,
  writeActions,
  type InfrastructureOperations,
} from '../infrastructure/infrastructure-operations.js';
import type { ConsoleStore } from '../store.js';

export function infrastructureOperationsRoutes(
  store: ConsoleStore,
  operations?: InfrastructureOperations,
) {
  const router = Router();
  const base = '/projects/:project/infrastructure/:environment/:namespace/:name/:operation';
  for (const action of readActions) {
    router.get(base.replace(':operation', action), async (req, res) =>
      trackRequest(req, async () => {
        const target = req.params as unknown as DeploymentTarget;
        const actor = currentOperator(res);
        try {
          deploymentKey(target);
        } catch {
          throw new InputError('Invalid infrastructure target.');
        }
        if (
          !environmentAllowed(actor, target.environment) ||
          (actor.role !== 'admin' && !actor.projects.includes(target.project))
        )
          throw new InputError('Forbidden.', 403);
        store.project(target.project);
        if (!operations) throw new InputError('Operations provider not configured.', 503);
        res.json(await operations(actor, target, action, req.query));
      }),
    );
  }
  for (const action of writeActions) {
    router.post(base.replace(':operation', action), async (req, res) =>
      trackRequest(req, async () => {
        const target = req.params as unknown as DeploymentTarget;
        const actor = currentOperator(res);
        try {
          deploymentKey(target);
        } catch {
          throw new InputError('Invalid infrastructure target.');
        }
        if (
          actor.id.startsWith('emergency:') ||
          !['admin', 'operator'].includes(actor.role) ||
          !environmentAllowed(actor, target.environment) ||
          (actor.role !== 'admin' && !actor.projects.includes(target.project))
        )
          throw new InputError('Forbidden.', 403);
        store.project(target.project);
        if (!operations) throw new InputError('Operations provider not configured.', 503);
        res.json(await operations(actor, target, action, req.body));
      }),
    );
  }
  return router;
}
