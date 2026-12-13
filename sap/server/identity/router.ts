import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import type { RequestHandler, Response } from 'express';
import { roles, permits, validEmail, validPassword } from '../../shared/identity.ts';
import type { Principal, Permission } from '../../shared/identity.ts';
import { validName } from '../../shared/validation.ts';
import { asyncRoute, HttpError } from '../app/errors.ts';
import type { IdentityRepository } from './repository.ts';

export function principal(res: Response): Principal {
  const actor = res.locals.principal as Principal | undefined;
  if (!actor) throw new HttpError(401, 'unauthorized');
  return actor;
}
export function requirePermission(permission: Permission): RequestHandler {
  return (_req, res, next) => {
    try { if (!permits(principal(res).role, permission)) throw new HttpError(403, 'forbidden'); next(); }
    catch (error) { next(error); }
  };
}
export function sessionAuth(repo: IdentityRepository): RequestHandler {
  return (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.get('authorization') ?? '');
    if (!match) return next(new HttpError(401, 'unauthorized'));
    void repo.resolve(match[1]).then((actor) => {
      if (!actor) return next(new HttpError(401, 'unauthorized'));
      res.locals.principal = actor;
      next();
    }).catch(next);
  };
}
export function identityRouter(repo: IdentityRepository): Router {
  const router = Router();
  router.post('/login', rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false }), asyncRoute(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const { tenantId, email, password } = req.body ?? {};
    if (!validName(tenantId) || !validEmail(email) || !validPassword(password)) throw new HttpError(401, 'invalid_credentials');
    const result = await repo.login(tenantId, email, password);
    if (!result) throw new HttpError(401, 'invalid_credentials');
    res.json(result);
  }));
  router.use(sessionAuth(repo));
  router.get('/me', (_req, res) => res.json(principal(res)));
  router.post('/logout', asyncRoute(async (_req, res) => { await repo.revoke(principal(res)); res.status(204).end(); }));
  router.get('/sessions', asyncRoute(async (_req, res) => res.json({ items: await repo.listSessions(principal(res)) })));
  router.post('/sessions/:id/revoke', asyncRoute(async (req, res) => {
    if (!validName(req.params.id)) throw new HttpError(400, 'invalid_session');
    await repo.revokeSession(principal(res), req.params.id);
    res.status(204).end();
  }));
  router.post('/password', rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false }), asyncRoute(async (req, res) => {
    const { current, replacement } = req.body ?? {};
    if (!validPassword(current) || !validPassword(replacement) || current === replacement) throw new HttpError(400, 'invalid_password');
    await repo.changePassword(principal(res), current, replacement);
    res.json({ changed: true });
  }));
  router.get('/members', requirePermission('members'), asyncRoute(async (_req, res) => res.json({ items: await repo.members(principal(res).tenantId) })));
  router.post('/members', requirePermission('members'), asyncRoute(async (req, res) => {
    const { email, password, role } = req.body ?? {};
    if (!validEmail(email) || !validPassword(password) || !roles.some((r) => r !== 'owner' && r === role)) throw new HttpError(400, 'invalid_member');
    await repo.addMember(principal(res), email, password, role);
    res.status(201).json({ created: true });
  }));
  router.post('/members/:id/change', requirePermission('members'), asyncRoute(async (req, res) => {
    const { role, active } = req.body ?? {};
    if (!validName(req.params.id) || typeof active !== 'boolean' || !roles.some((r) => r !== 'owner' && r === role)) throw new HttpError(400, 'invalid_member');
    await repo.changeMember(principal(res), req.params.id, role, active);
    res.json({ changed: true });
  }));
  router.get('/audit', requirePermission('audit'), asyncRoute(async (_req, res) => res.json({ items: await repo.audit(principal(res).tenantId) })));
  return router;
}
