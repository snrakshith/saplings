import { projectCatalogOwnership } from '@saplings/sdk/developer-platform';
import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { InputError } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import type { CatalogRouteRepositories } from '../catalog-team-repositories.js';
import { trackRequest } from '../hosting-security.js';
import { resourceAccountability } from '../resource-accountability.js';

export function catalogComponentRoutes(store: CatalogRouteRepositories) {
  const router = Router();
  const base = '/projects/:projectId/catalog-components';
  router.get(base, async (req, res) =>
    trackRequest(req, async () => {
      const project = await store.project(req.params.projectId);
      const page = await store.catalogComponents.list(project.id, req.query);
      const accountability = await resourceAccountability(res.locals.nativeDirectory, project.id);
      res.json({ ...page, ...(accountability && { accountability }) });
    }),
  );
  router.post(base, async (req, res) =>
    trackRequest(req, async () => {
      const project = await store.project(req.params.projectId);
      if (!['admin', 'editor'].includes(currentOperator(res).role))
        throw new InputError('Catalog editor required.', 403);
      res.status(201).json(await store.catalogComponents.create(project.id, req.body));
    }),
  );
  router.get(base + '/:componentId', async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, componentId } = req.params;
      if (typeof projectId !== 'string' || typeof componentId !== 'string')
        throw new InputError('Invalid catalog scope.');
      res.json(await store.catalogComponents.get((await store.project(projectId)).id, componentId));
    }),
  );
  router.get(base + '/:componentId/:direction', async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, componentId, direction } = req.params;
      if (typeof projectId !== 'string' || typeof componentId !== 'string')
        throw new InputError('Invalid catalog scope or direction.');
      const project = await store.project(projectId),
        actor = currentOperator(res);
      if (direction === 'sdk-summary') {
        const component = await store.catalogComponents.get(project.id, componentId);
        res.json(projectCatalogOwnership(component));
        return;
      }
      if (direction === 'repository-evidence') {
        res.json({
          evidence: await store.catalogComponents.repositoryEvidence(project.id, componentId),
        });
        return;
      }
      if (direction === 'ownership') {
        const component = await store.catalogComponents.get(project.id, componentId);
        const event = {
          actor: actor.id,
          method: 'GET',
          action: 'catalog.component.ownership',
          project: project.id,
          tenant: null,
          environment: null,
          requestId: randomUUID(),
        };
        await store.appendConsoleAudit({ ...event, status: null });
        try {
          if (res.locals.nativeDirectory?.enabled) {
            const owner = await res.locals.nativeDirectory.owner(project.id);
            await store.appendConsoleAudit({ ...event, status: owner ? 200 : 404 });
            res.json(
              owner
                ? {
                    state: 'verified',
                    source: 'organization-project',
                    team: owner.team,
                    organizationId: owner.organizationId,
                    ownershipRevision: owner.revision,
                    members: [],
                  }
                : { state: 'unavailable', source: 'organization-project', team: null, members: [] },
            );
            return;
          }
          const detail = await store.developerTeams.detail(project.id, component.owner, actor);
          await store.appendConsoleAudit({ ...event, status: 200 });
          res.json({
            state: 'verified',
            team: detail.team,
            members: detail.members.map((m) => ({ principal: m.principal, roleId: m.roleId })),
          });
        } catch (error) {
          if (!(error instanceof InputError) || ![403, 404].includes(error.status)) throw error;
          await store.appendConsoleAudit({ ...event, status: error.status });
          res.json({ state: 'unavailable', team: null, members: [] });
        }
        return;
      }
      if (direction !== 'incoming' && direction !== 'outgoing')
        throw new InputError('Invalid dependency direction.');
      res.json(
        await store.catalogComponents.dependencies(
          project.id,
          componentId,
          direction,
          req.query.after,
        ),
      );
    }),
  );
  router.post(base + '/:componentId/:action', async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, componentId, action } = req.params;
      if (typeof projectId !== 'string' || typeof componentId !== 'string')
        throw new InputError('Invalid catalog scope.');
      const project = await store.project(projectId);
      const role = currentOperator(res).role;
      if (action === 'dependencies') {
        if (!['admin', 'editor'].includes(role))
          throw new InputError('Catalog editor required.', 403);
        res.json(await store.catalogComponents.setDependencies(project.id, componentId, req.body));
      } else if (action === 'repository-refresh') {
        if (!['admin', 'editor'].includes(role))
          throw new InputError('Catalog editor required.', 403);
        res.json(
          await store.catalogComponents.refreshRepositoryEvidence(
            project.id,
            componentId,
            currentOperator(res).id,
            req.body,
          ),
        );
      } else if (action === 'archive') {
        if (!['admin', 'operator'].includes(role))
          throw new InputError('Catalog operator required.', 403);
        res.json(await store.catalogComponents.archive(project.id, componentId, req.body));
      } else {
        throw new InputError('Unknown catalog operation.', 404);
      }
    }),
  );
  return router;
}
