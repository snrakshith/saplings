import { Router, type Response } from 'express';
import { verifyDomainOwnership } from '../flow/website-domain.js';
import type { WebsiteStore } from '../flow/website-store.js';
import type { WebsiteScope } from '../../shared/website-delivery.js';

import { isEnvironment } from '../../environments.js';
import type { DeliveryPlatform } from '../../shared/delivery-platform.js';
import type { DraftRepository } from '../draft-repository.js';
import { trackRequest } from '../hosting-security.js';
import { InputError, object } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import { environmentAllowed, scopeForProject } from '../middleware/operator-policy.js';

export function deliveryPlatformRoutes(store: DraftRepository, websites?: WebsiteStore) {
  async function authorize(scope: WebsiteScope, res: Response, roles?: string[]) {
    const actor = scopeForProject(currentOperator(res), scope.projectId);
    if (!isEnvironment(scope.environment)) throw new InputError('Unknown environment.',404);
    if (actor.machinePrincipal || actor.id.startsWith('emergency:') ||
        (actor.role !== 'admin' && !actor.projects.includes(scope.projectId)) ||
        !environmentAllowed(actor, scope.environment) || (roles && !roles.includes(actor.role)))
      throw new InputError('Forbidden.',403);
    await store.tenant(scope.projectId,scope.tenantId);
    return actor;
  }
  function repository() {
    if (!websites) throw new InputError('Website store unavailable.',503);
    return websites;
  }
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
          { name: 'Website deployment', status: 'integration-pending' },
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
  router.get('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/websites', (req,res) => trackRequest(req, async () => {
    await authorize(req.params,res);
    res.json(repository().inventory(req.params));
  }));
  router.post('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/websites', (req,res) => trackRequest(req, async () => {
    const actor = await authorize(req.params,res,['admin','editor']);
    const body = object(req.body);
    if (Object.keys(body).length !== 2 || !Object.hasOwn(body,'idempotencyKey') || !Object.hasOwn(body,'plan'))
      throw new InputError('Provide an idempotency key and build plan.');
    res.status(202).json(repository().request(req.params,actor.id,body.idempotencyKey,body.plan));
  }));
  router.post('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/websites/:releaseId/approve', (req,res) => trackRequest(req, async () => {
    const actor = await authorize(req.params,res,['admin','operator']);
    if (Object.keys(object(req.body)).length) throw new InputError('No approval payload expected.');
    res.json(repository().approve(req.params,req.params.releaseId,actor.id));
  }));
  router.post('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/websites/domains', (req,res) => trackRequest(req, async () => {
    await authorize(req.params,res,['admin','editor']);
    const body=object(req.body);
    if(Object.keys(body).length!==1)throw new InputError('Provide a domain only.');
    res.status(201).json(repository().requestDomain(req.params,body.domain));
  }));
  router.post('/projects/:projectId/tenants/:tenantId/environments/:environment/delivery-platform/websites/domains/verify', (req,res) => trackRequest(req, async () => {
    await authorize(req.params,res,['admin','operator']);
    const body=object(req.body);
    if(Object.keys(body).length!==1)throw new InputError('Provide a domain only.');
    res.json(await repository().verifyDomain(req.params,body.domain,verifyDomainOwnership));
  }));
  return router;
}
