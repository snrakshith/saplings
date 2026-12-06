import { trackRequest } from '../hosting-security.js';
import { Router } from 'express';
import { isEnvironment } from '../../environments.js';
import { InputError } from '../input.js';
import { previewSetupDraft, updateSetupDraft } from '../setup/drafts.js';
import type { DraftRepository } from '../draft-repository.js';
import { onboardingManifest } from '../setup/manifest.js';

const setupPath = '/projects/:projectId/tenants/:tenantId/setup';

export function setupRoutes(store: DraftRepository) {
  const router = Router();
  router.get(setupPath, async (req, res) =>
    trackRequest(req, async () => {
      res.json(await store.setup(req.params.projectId, req.params.tenantId));
    }),
  );
  router.put(`${setupPath}/:domain`, async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, tenantId, domain } = req.params;
      res.json(await updateSetupDraft(store, projectId, tenantId, domain, req.body));
    }),
  );
  router.post(`${setupPath}/:domain/preview`, async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, tenantId, domain } = req.params;
      res.json(await previewSetupDraft(store, projectId, tenantId, domain, req.body));
    }),
  );
  const scopedPath = '/projects/:projectId/tenants/:tenantId/environments/:environment/setup';
  router.get(scopedPath + '/manifest', async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, tenantId, environment } = req.params;
      if (!isEnvironment(environment)) throw new InputError('Unknown environment.', 404);
      res.set('Cache-Control', 'private, no-store');
      res.json(await onboardingManifest(store, projectId, tenantId, environment));
    }),
  );
  router.get(scopedPath, async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, tenantId, environment } = req.params;
      if (!isEnvironment(environment)) throw new InputError('Unknown environment.', 404);
      res.json(await store.environmentSetup(projectId, tenantId, environment));
    }),
  );
  router.put(`${scopedPath}/:domain`, async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, tenantId, environment, domain } = req.params;
      if (!isEnvironment(environment)) throw new InputError('Unknown environment.', 404);
      res.json(await updateSetupDraft(store, projectId, tenantId, domain, req.body, environment));
    }),
  );
  router.post(`${scopedPath}/:domain/preview`, async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, tenantId, environment, domain } = req.params;
      if (!isEnvironment(environment)) throw new InputError('Unknown environment.', 404);
      res.json(await previewSetupDraft(store, projectId, tenantId, domain, req.body));
    }),
  );
  return router;
}
