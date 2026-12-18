import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import type { RequestHandler, Response } from 'express';
import { roles, permits, validEmail, validPassword } from '../../shared/identity.ts';
import type { Principal, Permission } from '../../shared/identity.ts';
import { businessGrantKeys } from '../../shared/business.ts';
import { jsonObject, validName } from '../../shared/validation.ts';
import { asyncRoute, HttpError } from '../app/errors.ts';
import type { IdentityRepository } from './repository.ts';
import { authenticate, requireVerifiedPermissions } from '../app/generated/middleware/dist/index.js';

export function principal(res: Response): Principal {
  const actor = res.locals.principal as Principal | undefined;
  if (!actor) throw new HttpError(401, 'unauthorized');
  return actor;
}
export function requirePermission(permission: Permission): RequestHandler {
  const gate = requireVerifiedPermissions(permission);
  return (req, res, next) => gate(req, res, error => {
    if (error) return next(error);
    try { if (!permits(principal(res).role, permission)) throw new HttpError(403, 'forbidden'); }
    catch (failure) { return next(failure); }
    next();
  });
}
export function sessionAuth(repo: IdentityRepository): RequestHandler {
  const resolved = new WeakMap<object, Principal>();
  const permissions: Permission[] = ['read', 'write', 'members', 'audit'];
  const verify = authenticate({
    maxCredentialBytes: 43,
    bearer: async (token, req, signal) => {
      if (!/^Bearer [A-Za-z0-9_-]{43}$/.test(req.headers.authorization ?? '')) return;
      const actor = await repo.resolve(token);
      if (!actor || signal.aborted) return;
      resolved.set(req, actor);
      return { tenantId: actor.tenantId, userId: actor.userId, roles: [actor.role],
        permissions: permissions.filter(permission => permits(actor.role, permission)) };
    },
  });
  return (req, res, next) => {
    delete res.locals.principal;
    resolved.delete(req);
    return verify(req, res, error => {
      const actor = resolved.get(req);
      resolved.delete(req);
      if (error) return next(error);
      if (!actor) return next(new HttpError(401, 'unauthorized'));
      res.locals.principal = actor;
      next();
    });
  };
}
import type { Transaction } from '../db/transaction.ts';

import type { OidcService } from './oidc.ts';

export function identityRouter(repo: IdentityRepository, transaction: Transaction, oidc?: OidcService): Router {
  const router = Router();
  router.post('/login', rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false }), asyncRoute(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const { tenantId, email, password } = req.body ?? {};
    if (!validName(tenantId) || !validEmail(email) || !validPassword(password)) throw new HttpError(401, 'invalid_credentials');
    const result = await transaction(() => repo.login(tenantId, email, password));
    if (!result) throw new HttpError(401, 'invalid_credentials');
    res.json(result);
  }));
  router.post('/redeem', rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false }), asyncRoute(async (req, res) => {
    const { tenantId, code, password } = req.body ?? {};
    if (!validName(tenantId) || typeof code !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(code) || !validPassword(password)) throw new HttpError(400, 'invalid_challenge');
    await transaction(() => repo.redeem(tenantId, code, password));
    res.json({ redeemed: true });
  }));
  const oidcLimit = rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false });
  router.get('/oidc/status', (_req, res) => res.json({ enabled: Boolean(oidc) }));
  router.post('/oidc/start', oidcLimit, asyncRoute(async (req, res) => {
    const { tenantId, browserProof } = req.body ?? {};
    if (!oidc) throw new HttpError(404, 'oidc_disabled');
    if (!validName(tenantId) || typeof browserProof !== 'string' || !/^[a-f0-9]{64}$/.test(browserProof)) throw new HttpError(400, 'invalid_oidc_request');
    res.set('Cache-Control', 'no-store').json(await oidc.start(tenantId, browserProof));
  }));
  router.post('/oidc/finish', oidcLimit, asyncRoute(async (req, res) => {
    const { code, state, browserProof } = req.body ?? {};
    if (!oidc) throw new HttpError(404, 'oidc_disabled');
    if (typeof code !== 'string' || !code || code.length > 4096 || typeof state !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(state) || typeof browserProof !== 'string' || !/^[a-f0-9]{64}$/.test(browserProof)) throw new HttpError(400, 'invalid_oidc_request');
    res.set('Cache-Control', 'no-store').json(await oidc.finish(code, state, browserProof));
  }));
  router.use(sessionAuth(repo));
  router.post('/members/:id/business-grants', requirePermission('members'), asyncRoute(async (req, res) => {
    const grants = req.body?.grants;
    if (!validName(req.params.id) || !jsonObject(grants) || Object.keys(grants).some(k => !businessGrantKeys.includes(k)) || Object.values(grants).some(v => v !== 'read' && v !== 'write')) throw new HttpError(400, 'invalid_grants');
    await transaction(() => repo.setBusinessGrants(principal(res), req.params.id, grants as Record<string, 'read' | 'write'>));
    res.json({ changed: true });
  }));
  router.post('/members/:id/oidc', requirePermission('members'), asyncRoute(async (req, res) => {
    const subject = req.body?.subject;
    if (!oidc) throw new HttpError(404, 'oidc_disabled');
    if (!validName(req.params.id) || typeof subject !== 'string' || subject.length > 255 || /[\\x00-\\x1f]/.test(subject)) throw new HttpError(400, 'invalid_subject');
    await transaction(() => repo.linkOidc(principal(res), req.params.id, oidc.provider.issuer, subject));
    res.json({ changed: true });
  }));
  router.get('/policy',requirePermission('members'),asyncRoute(async(_req,res)=>res.json(await repo.policy(principal(res).tenantId))));
  router.post('/policy',requirePermission('members'),asyncRoute(async(req,res)=>res.json(await transaction(()=>repo.savePolicy(principal(res),req.body)))));
  router.get('/tenant', asyncRoute(async (_req, res) => res.json(await repo.tenantStatus(principal(res).tenantId))));
  router.post('/tenant/suspend', asyncRoute(async (req, res) => {
    const actor = principal(res);
    if (req.body?.confirmation !== actor.tenantId) throw new HttpError(400, 'confirmation_required');
    await transaction(() => repo.suspend(actor));
    res.status(204).end();
  }));
  router.post('/invite', requirePermission('members'), asyncRoute(async (req, res) => {
    const { email, role } = req.body ?? {};
    if (!validEmail(email) || !roles.some(r => r !== 'owner' && r === role)) throw new HttpError(400, 'invalid_member');
    res.status(201).json(await transaction(() => repo.invite(principal(res), email, role)));
  }));
  router.post('/members/:id/recover', requirePermission('members'), asyncRoute(async (req, res) => {
    if (!validName(req.params.id)) throw new HttpError(400, 'invalid_member');
    res.json(await transaction(() => repo.recover(principal(res), req.params.id)));
  }));
  router.get('/me', (_req, res) => res.json(principal(res)));
  router.post('/logout', asyncRoute(async (_req, res) => { await transaction(() => repo.revoke(principal(res))); res.status(204).end(); }));
  router.get('/sessions', asyncRoute(async (_req, res) => res.json({ items: await repo.listSessions(principal(res)) })));
  router.post('/sessions/:id/revoke', asyncRoute(async (req, res) => {
    if (!validName(req.params.id)) throw new HttpError(400, 'invalid_session');
    await transaction(() => repo.revokeSession(principal(res), req.params.id));
    res.status(204).end();
  }));
  router.post('/password', rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false }), asyncRoute(async (req, res) => {
    const { current, replacement } = req.body ?? {};
    if (!validPassword(current) || !validPassword(replacement) || current === replacement) throw new HttpError(400, 'invalid_password');
    await transaction(() => repo.changePassword(principal(res), current, replacement));
    res.json({ changed: true });
  }));
  router.get('/members', requirePermission('members'), asyncRoute(async (_req, res) => res.json({ items: await repo.members(principal(res).tenantId) })));
  router.post('/members', requirePermission('members'), asyncRoute(async (req, res) => {
    const { email, password, role } = req.body ?? {};
    if (!validEmail(email) || !validPassword(password) || !roles.some((r) => r !== 'owner' && r === role)) throw new HttpError(400, 'invalid_member');
    await transaction(() => repo.addMember(principal(res), email, password, role));
    res.status(201).json({ created: true });
  }));
  router.post('/members/:id/change', requirePermission('members'), asyncRoute(async (req, res) => {
    const { role, active } = req.body ?? {};
    if (!validName(req.params.id) || typeof active !== 'boolean' || !roles.some((r) => r !== 'owner' && r === role)) throw new HttpError(400, 'invalid_member');
    await transaction(() => repo.changeMember(principal(res), req.params.id, role, active));
    res.json({ changed: true });
  }));
  router.get('/audit/outbox', requirePermission('audit'), asyncRoute(async (_req, res) => res.json({ items: await repo.pendingAudit(principal(res).tenantId) })));
  router.post('/audit/outbox/:id/ack', requirePermission('audit'), asyncRoute(async (req, res) => {
    if (!validName(req.params.id)) throw new HttpError(400, 'invalid_id');
    await transaction(() => repo.acknowledgeAudit(principal(res), req.params.id));
    res.status(204).end();
  }));
  router.get('/audit', requirePermission('audit'), asyncRoute(async (_req, res) => res.json({ items: await repo.audit(principal(res).tenantId) })));
  return router;
}
