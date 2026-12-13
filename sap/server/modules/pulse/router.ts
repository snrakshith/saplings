import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { eventInput, eventScope } from '../../../shared/validation.ts';
import { asyncRoute, HttpError } from '../../app/errors.ts';
import type { EventRepository } from '../../db/contracts.ts';

import { principal, requirePermission } from '../../identity/router.ts';

export function pulseRouter(repo: EventRepository): Router {
  const router = Router();
  router.get('/events', asyncRoute(async (req, res) => {
    const scope = eventScope(req.query);
    if (!scope) throw new HttpError(400, 'invalid_scope');
    res.json({ items: await repo.list(principal(res).tenantId, scope) });
  }));
  router.post('/events', requirePermission('write'), asyncRoute(async (req, res) => {
    const input = eventInput(req.body);
    if (!input) throw new HttpError(400, 'invalid_event');
    const result = await repo.record(principal(res).tenantId, { ...input, eventId: input.eventId ?? randomUUID(),
      properties: input.properties ?? {}, receivedAt: new Date().toISOString() });
    res.status(result.accepted ? 202 : 200).json(result);
  }));
  return router;
}
