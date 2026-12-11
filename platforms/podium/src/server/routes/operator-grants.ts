import { Router, type Response } from 'express';
import type { ManagedConsoleGrantInput } from '@saplings/types/console';
import { environments } from '../../environments.js';
import { InputError, object } from '../input.js';
import type { ManagedGrantRepository } from '../governance/managed-grant-repository.js';
import { trackRequest } from '../hosting-security.js';
import { currentOperator } from '../middleware/access.js';

function admin(res: Response) {
  if (currentOperator(res).role !== 'admin') throw new InputError('Console admin required.', 403);
}

function grantInput(value: unknown): ManagedConsoleGrantInput {
  const input = object(value);
  const { label, role, projects, environments: scopes, ttlHours } = input;
  const allowedEnvironments = [...environments, 'shared', 'default'];
  if (
    Object.keys(input).length !== 5 ||
    typeof label !== 'string' ||
    !label.trim() ||
    label.length > 100 ||
    (role !== 'viewer' && role !== 'editor' && role !== 'operator') ||
    !Array.isArray(projects) ||
    projects.length < 1 ||
    projects.length > 100 ||
    projects.some((id) => typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(id)) ||
    new Set(projects).size !== projects.length ||
    !Array.isArray(scopes) ||
    scopes.length < 1 ||
    scopes.some((scope) => typeof scope !== 'string' || !allowedEnvironments.includes(scope)) ||
    new Set(scopes).size !== scopes.length ||
    typeof ttlHours !== 'number' ||
    !Number.isSafeInteger(ttlHours) ||
    ttlHours < 1 ||
    ttlHours > 2160
  )
    throw new InputError('Provide a scoped role, project, environment and lifetime.');
  return { label: label.trim(), role, projects, environments: scopes, ttlHours };
}

export function operatorGrantRoutes(grants: ManagedGrantRepository) {
  const router = Router();
  router.get('/operator-grants', async (req, res) =>
    trackRequest(req, async () => {
      admin(res);
      res.json(await grants.list());
    }),
  );
  router.post('/operator-grants', async (req, res) =>
    trackRequest(req, async () => {
      admin(res);
      res.status(201).json(await grants.issue(grantInput(req.body)));
    }),
  );
  router.post('/operator-grants/:id/rotate', async (req, res) =>
    trackRequest(req, async () => {
      admin(res);
      const input = object(req.body);
      if (
        !/^[a-f0-9-]{36}$/.test(req.params.id) ||
        Object.keys(input).length !== 1 ||
        typeof input.revision !== 'number' ||
        !Number.isSafeInteger(input.revision) ||
        input.revision < 1
      )
        throw new InputError('Invalid grant rotation.');
      res.json(await grants.rotate(req.params.id, input.revision));
    }),
  );
  router.post('/operator-grants/:id/revoke', async (req, res) =>
    trackRequest(req, async () => {
      admin(res);
      if (!/^[a-f0-9-]{36}$/.test(req.params.id) || Object.keys(object(req.body)).length)
        throw new InputError('Invalid grant revocation.');
      res.json(await grants.revoke(req.params.id));
    }),
  );
  return router;
}
