import { Router } from 'express';
import { loadSnapshot } from '@saplings/mcp';
import type { DeploymentTarget } from '@saplings/infra';
import { InputError } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import type { ConsoleStore } from '../store.js';

export function batch11Routes(store: ConsoleStore, targets: readonly DeploymentTarget[] = []) {
  const router = Router();
  const base = '/projects/:projectId/governance';
  const wizard = '/projects/:projectId/applications/:appId/wizard';
  const scope = (p: unknown) => {
    if (typeof p !== 'string') throw new InputError('Invalid project.');
    return store.project(p).id;
  };
  const application = (value: unknown) => {
    if (typeof value !== 'string') throw new InputError('Invalid application.');
    return value;
  };
  router.get(base, (req, res) =>
    res.json(store.batch11.preview(scope(req.params.projectId), currentOperator(res))),
  );
  router.get(base + '/transfers', (req, res) =>
    res.json(store.batch11.pending(scope(req.params.projectId), currentOperator(res))),
  );
  router.post(base + '/transition', (req, res) =>
    res.json(store.batch11.change(scope(req.params.projectId), currentOperator(res), req.body)),
  );
  router.post(base + '/transfer', (req, res) =>
    res.json(store.batch11.transfer(scope(req.params.projectId), currentOperator(res), req.body)),
  );
  router.post(base + '/approve', (req, res) =>
    res.json(store.batch11.approve(scope(req.params.projectId), currentOperator(res), req.body)),
  );
  router.get(wizard, (req, res) =>
    res.json(
      store.batch11.wizard(
        scope(req.params.projectId),
        application(req.params.appId),
        currentOperator(res),
      ),
    ),
  );
  router.get(wizard + '/candidates', (req, res) => {
    if (Object.keys(req.query).length !== 1 || typeof req.query.release !== 'string')
      throw new InputError('Exact release required.');
    res.json(
      store.batch11.reviewedCandidates(
        scope(req.params.projectId),
        application(req.params.appId),
        currentOperator(res),
        req.query.release,
      ),
    );
  });
  router.get(wizard + '/targets', (req, res) =>
    res.json(store.batch11.targets(scope(req.params.projectId), currentOperator(res), targets)),
  );
  router.post(wizard + '/review', (req, res) =>
    res.json(
      store.batch11.review(
        scope(req.params.projectId),
        application(req.params.appId),
        currentOperator(res),
        req.body,
        loadSnapshot().packages,
      ),
    ),
  );
  router.post(wizard, (req, res) =>
    res.json(
      store.batch11.save(
        scope(req.params.projectId),
        application(req.params.appId),
        currentOperator(res),
        req.body,
        loadSnapshot().packages,
        targets,
      ),
    ),
  );
  return router;
}
