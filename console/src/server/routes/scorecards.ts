import { Router } from 'express';
import { InputError } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import type { ConsoleStore } from '../store.js';

export function scorecardRoutes(store: ConsoleStore) {
  const router = Router();
  const base = '/projects/:projectId/scorecards/:environment';
  router.get(base + '/:action', (req, res) => {
    const { projectId, environment, action } = req.params;
    if (typeof projectId !== 'string' || typeof environment !== 'string')
      throw new InputError('Invalid scorecard scope.');
    const project = store.project(projectId).id;
    const actor = currentOperator(res);
    const service = store.scorecards;
    switch (action) {
      case 'policy':
        res.json(service.policyStatus(actor, project, environment)); return;
      case 'report':
        res.json(service.report(actor, project, environment, req.query.commit)); return;
      case 'checklist':
        res.json(service.checklist(actor, project, environment, req.query.commit)); return;
      case 'export':
        res.json(service.export(actor, project, environment, req.query.commit)); return;
      case 'trend':
        res.json(service.trend(actor, project, environment, req.query)); return;
      case 'compare':
        res.json(service.compare(actor, project, environment, req.query)); return;
      default: throw new InputError('Unknown scorecard action.', 404);
    }
  });
  router.post(base + '/:action', (req, res) => {
    const { projectId, environment, action } = req.params;
    if (typeof projectId !== 'string' || typeof environment !== 'string')
      throw new InputError('Invalid scorecard scope.');
    const project = store.project(projectId).id;
    const actor = currentOperator(res);
    const service = store.scorecards;
    switch (action) {
      case 'draft':
        res.status(201).json(service.draft(actor, project, environment, req.body)); return;
      case 'approve':
        res.json(service.approve(actor, project, environment, req.body)); return;
      case 'ingest':
        res.json(service.ingest(actor, project, environment, req.body)); return;
      default: throw new InputError('Unknown scorecard action.', 404);
    }
  });
  return router;
}
