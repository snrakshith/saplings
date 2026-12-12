import { trackRequest } from '../hosting-security.js';
import { Router } from 'express';
import { InputError, object } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import type { ConsoleStore } from '../store.js';
import type { ApplicationDriver } from '../applications/application-lifecycle.js';
import type { DeploymentTarget } from '@saplings/infra';
import { handoff, type ReviewedPlan } from '../applications/application-journey.js';
import { resourceAccountability } from '../governance/resource-accountability.js';

export function applicationLifecycleRoutes(
  store: ConsoleStore,
  driver?: ApplicationDriver,
  targets: readonly DeploymentTarget[] = [],
) {
  const router = Router();
  const base = '/projects/:projectId/applications';
  const ops = '/projects/:projectId/application-operations';
  router.get(base, async (req, res) =>
    trackRequest(req, async () => {
      const project = store.project(req.params.projectId);
      const page = store.applications.list(project.id, currentOperator(res), req.query);
      const accountability = await resourceAccountability(res.locals.nativeDirectory, project.id);
      res.json({ ...page, ...(accountability && { accountability }) });
    }),
  );
  router.post(base, (req, res) => {
    const project = store.project(req.params.projectId);
    res.status(201).json(store.applications.create(project.id, currentOperator(res), req.body));
  });
  router.get(base + '/:appId', (req, res) => {
    const { projectId, appId } = req.params;
    if (typeof projectId !== 'string' || typeof appId !== 'string')
      throw new InputError('Invalid application scope.');
    res.json(store.applications.read(store.project(projectId).id, appId, currentOperator(res)));
  });
  router.get(base + '/:appId/journey', (req, res) => {
    const { projectId, appId } = req.params;
    if (typeof projectId !== 'string' || typeof appId !== 'string')
      throw new InputError('Invalid application scope.');
    const project = store.project(projectId).id;
    const journey = store.applications.journey(project, appId, currentOperator(res));
    const source = journey.app.release
      ? store.softwareReleases.source(project, journey.app.release)
      : null;
    res.json({
      ...journey,
      release: source
        ? {
            id: source.release.id,
            name: source.release.name,
            version: source.release.version,
            profile: source.release.profile,
            status: source.release.status,
            digest: source.release.digest,
          }
        : null,
      handoff: source ? handoff(source.plan as ReviewedPlan) : null,
    });
  });
  router.post(base + '/:appId/:action', (req, res) => {
    const { projectId, appId, action } = req.params;
    if (typeof projectId !== 'string' || typeof appId !== 'string')
      throw new InputError('Invalid application scope.');
    const project = store.project(projectId).id,
      actor = currentOperator(res);
    if (action === 'bind') res.json(store.applications.bind(project, appId, actor, req.body));
    else if (action === 'transition')
      res.json(store.applications.transition(project, appId, actor, req.body));
    else if (action === 'start') {
      store.batch11.assertExecution(project, appId, actor, targets);
      res.status(200).json(store.applications.start(project, appId, actor, req.body));
    } else throw new InputError('Unknown application operation.', 404);
  });
  router.get(ops + '/:operationId', (req, res) => {
    const { projectId, operationId } = req.params;
    if (typeof projectId !== 'string' || typeof operationId !== 'string')
      throw new InputError('Invalid operation scope.');
    res.json(
      store.applications.operation(store.project(projectId).id, operationId, currentOperator(res)),
    );
  });
  router.post(ops + '/:operationId/:action', async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, operationId, action } = req.params;
      if (typeof projectId !== 'string' || typeof operationId !== 'string')
        throw new InputError('Invalid operation scope.');
      if (Object.keys(object(req.body)).length)
        throw new InputError('Expected empty operation body.');
      const project = store.project(projectId).id,
        actor = currentOperator(res);
      if (action === 'cancel') res.json(store.applications.cancel(project, operationId, actor));
      else if (action === 'advance') {
        if (actor.role !== 'admin') throw new InputError('Console admin required.', 403);
        if (!driver) throw new InputError('Application execution driver is not configured.', 503);
        const operation = store.applications.operation(project, operationId, actor);
        store.batch11.assertExecution(project, operation.app, actor, targets);
        res.json(await store.applications.advance(project, operationId, actor, driver));
      } else throw new InputError('Unknown application operation.', 404);
    }),
  );
  return router;
}
