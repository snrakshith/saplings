import { Router } from 'express';
import { InputError, object } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import type { ProjectProvisioningStore } from '../projects/provisioning/store.js';

export function projectProvisioningRoutes(store: ProjectProvisioningStore, owners: string[], mockEnabled: boolean) {
  const router = Router();
  const base = '/project-provisioning';
  router.use(base, (_req, res, next) => {
    const actor = currentOperator(res);
    if (actor.role !== 'admin' || actor.id.startsWith('emergency:'))
      throw new InputError('Console admin required.', 403);
    next();
  });
  router.get(base + '/options', (_req, res) => res.json(store.options(owners, mockEnabled)));
  router.post(base + '/preview', (req, res) =>
    res.status(201).json(store.preview(currentOperator(res).id, req.body, owners)));
  router.get(base + '/mock-operations', (_req, res) => res.json(store.list(currentOperator(res).id)));
  router.post(base + '/mock-operations', (req, res) => {
    if (!mockEnabled) throw new InputError('Project provisioning simulation is disabled.', 503);
    const input = object(req.body);
    if (Object.keys(input).length !== 3 ||
        Object.keys(input).some((key) => !['previewId', 'digest', 'idempotencyKey'].includes(key)))
      throw new InputError('Invalid simulation request.');
    res.json(store.simulate(currentOperator(res).id, input.previewId, input.digest, input.idempotencyKey, owners));
  });
  return router;
}
