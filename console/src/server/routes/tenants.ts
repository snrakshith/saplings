import { Router } from 'express';
import { isEnvironment } from '../../environments.js';
import { InputError, object } from '../input.js';
import { validatePair } from '../tenants/platform-config.js';
import type { ConsoleStore } from '../store.js';
import { createTenantDraft, updateTenantDraft } from '../tenants/drafts.js';

export function tenantRoutes(store: ConsoleStore) {
  const router = Router();
  router.post('/projects/:projectId/tenants', (req, res) => {
    res.status(201).json(createTenantDraft(store, req.params.projectId, req.body));
  });
  router.get('/projects/:projectId/tenants/:tenantId', (req, res) => {
    res.json(store.tenant(req.params.projectId, req.params.tenantId));
  });
  router.put('/projects/:projectId/tenants/:tenantId', (req, res) => {
    const { projectId, tenantId } = req.params;
    res.json(updateTenantDraft(store, projectId, tenantId, req.body));
  });
  const platform = '/projects/:projectId/tenants/:tenantId/environments/:environment/platform';
  router.get(platform, (req, res) => {
    const { projectId, tenantId, environment } = req.params;
    if (!isEnvironment(environment)) throw new InputError('Unknown environment.', 404);
    res.json({ draft: store.environmentPlatform(projectId, tenantId, environment) });
  });
  router.put(platform, (req, res) => {
    const { projectId, tenantId, environment } = req.params;
    if (!isEnvironment(environment)) throw new InputError('Unknown environment.', 404);
    const { revision, config } = object(req.body);
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0)
      throw new InputError('Provide the current platform draft revision.');
    const pair = validatePair(config);
    if (
      pair.kingsman.metadata.environment !== environment ||
      pair.harbor.metadata.environment !== environment
    )
      throw new InputError('Both native documents must match the selected environment.');
    res.json(store.saveEnvironmentPlatform(projectId, tenantId, environment, revision, pair));
  });
  return router;
}
