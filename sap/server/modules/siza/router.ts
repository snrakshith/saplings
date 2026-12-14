import { environments } from '../../../shared/contracts.ts';
import type { Environment } from '../../../shared/contracts.ts';
import { Router } from 'express';
import { configInput, validName } from '../../../shared/validation.ts';
import { asyncRoute, HttpError } from '../../app/errors.ts';
import type { ConfigRepository } from '../../db/contracts.ts';

import { principal, requirePermission } from '../../identity/router.ts';

import type { IdentityRepository } from '../../identity/repository.ts';

import type { Transaction } from '../../db/transaction.ts';

function scope(value: unknown): Environment {
  const env = value ?? 'development';
  if (!environments.some(x => x === env)) throw new HttpError(400, 'invalid_environment');
  return env as Environment;
}

function project(value:unknown):string{if(value===undefined)return 'default';if(!validName(value))throw new HttpError(400,'invalid_config_project');return value;}
export function sizaRouter(repo: ConfigRepository, identity: IdentityRepository, transaction: Transaction): Router {
  const router = Router();
  router.get('/config', asyncRoute(async (req, res) => {
    const configs = await repo.list(principal(res).tenantId, scope(req.query.environment),project(req.query.projectId));
    res.json({ count: configs.length, configs });
  }));
  router.get('/config/:name/history', asyncRoute(async (req, res) => {
    if (!validName(req.params.name)) throw new HttpError(400, 'invalid_name');
    res.json({ items: await repo.history(principal(res).tenantId, req.params.name, scope(req.query.environment),project(req.query.projectId)) });
  }));
  router.get('/config/:name/latest', asyncRoute(async (req, res) => {
    if (!validName(req.params.name)) throw new HttpError(400, 'invalid_name');
    const item = await repo.latest(principal(res).tenantId, req.params.name, scope(req.query.environment),project(req.query.projectId));
    if (!item) throw new HttpError(404, 'not_found');
    res.json(item);
  }));
  router.post('/config/:name/restore', requirePermission('write'), asyncRoute(async (req, res) => {
    const name = req.params.name;
    const environment = scope(req.query.environment),projectId=project(req.query.projectId);
    const { revision, expectedRevision } = req.body ?? {};
    if (!validName(name) || !Number.isSafeInteger(revision) || revision < 1 ||
        !Number.isSafeInteger(expectedRevision) || expectedRevision < 1 || revision >= expectedRevision)
      throw new HttpError(400, 'invalid_restore_revision');
    const actor = principal(res);
    const item = await transaction(async () => {
      const previous = (await repo.history(actor.tenantId, name, environment,projectId)).find(row => row.revision === revision);
      if (!previous) throw new HttpError(404, 'revision_not_found');
      const restored = await repo.create(actor.tenantId, { name, environment,projectId, data: previous.data, bumpType: 'patch' }, expectedRevision);
      await identity.record(actor, 'siza.config.restore', projectId+':'+environment + ':' + name + ':' + revision + ':' + restored.revision);
      return restored;
    });
    res.status(201).json(item);
  }));
  router.post('/config', requirePermission('write'), asyncRoute(async (req, res) => {
    const input = configInput(req.body);
    if (!input) throw new HttpError(400, 'invalid_config');
    const expectedRevision = req.body?.expectedRevision;
    if (expectedRevision !== undefined && (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0)) throw new HttpError(400, 'invalid_revision');
    const actor = principal(res);
    const result = await transaction(async () => {
      const item = await repo.create(actor.tenantId, input, expectedRevision);
      await identity.record(actor, 'siza.config.create', (item.projectId??'default')+':'+(item.environment ?? 'development') + ':' + item.name + ':' + item.revision);
      return item;
    });
    res.status(201).json(result);
  }));
  return router;
}
