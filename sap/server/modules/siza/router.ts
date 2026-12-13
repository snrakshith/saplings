import { Router } from 'express';
import { configInput, validName } from '../../../shared/validation.ts';
import { asyncRoute, HttpError } from '../../app/errors.ts';
import type { ConfigRepository } from '../../db/contracts.ts';

export function sizaRouter(repo: ConfigRepository): Router {
  const router = Router();
  router.get('/config', asyncRoute(async (_req, res) => {
    const configs = await repo.list();
    res.json({ count: configs.length, configs });
  }));
  router.get('/config/:name/latest', asyncRoute(async (req, res) => {
    if (!validName(req.params.name)) throw new HttpError(400, 'invalid_name');
    const item = await repo.latest(req.params.name);
    if (!item) throw new HttpError(404, 'not_found');
    res.json(item);
  }));
  router.post('/config', asyncRoute(async (req, res) => {
    const input = configInput(req.body);
    if (!input) throw new HttpError(400, 'invalid_config');
    res.status(201).json(await repo.create(input));
  }));
  return router;
}
