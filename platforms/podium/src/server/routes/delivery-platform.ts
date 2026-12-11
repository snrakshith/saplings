import { Router } from 'express';
import { isEnvironment } from '../../environments.js';
import type { DeliveryPlatform } from '../../shared/delivery-platform.js';
import type { DraftRepository } from '../draft-repository.js';
import { trackRequest } from '../hosting-security.js';
import { InputError } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import { environmentAllowed, scopeForProject } from '../middleware/operator-policy.js';

export function deliveryPlatformRoutes(store: DraftRepository) {
  const router = Router();
  router.get('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform', (req, res) =>
    trackRequest(req, async () => {
      const { projectId, tenantId, environment } = req.params;
      if (!isEnvironment(environment)) throw new InputError('Unknown environment.', 404);
      const actor = scopeForProject(currentOperator(res), projectId);
      if (actor.machinePrincipal || actor.id.startsWith('emergency:') ||
          (actor.role !== 'admin' && !actor.projects.includes(projectId)) ||
          !environmentAllowed(actor, environment)) throw new InputError('Forbidden.', 403);
      await store.tenant(projectId, tenantId);
      const result: DeliveryPlatform = {
        projectId, tenantId, environment,
        flow: [
          { name: 'Mobile builds and releases', status: 'integration-pending' },
          { name: 'OTA updates', status: 'integration-pending' },
          { name: 'Website deployment', status: 'planned' },
          { name: 'Backend deployment', status: 'planned' },
        ],
        altair: [
          { name: 'PostgreSQL', status: 'integration-pending' },
          { name: 'MongoDB', status: 'integration-pending' },
          { name: 'Valkey', status: 'planned' },
          { name: 'Kafka', status: 'integration-pending' },
          { name: 'Scheduled jobs', status: 'integration-pending' },
        ],
      };
      res.json(result);
    }),
  );
  return router;
}
