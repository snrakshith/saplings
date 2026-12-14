import { Router } from 'express';
import { isEnvironment } from '../../environments.js';
import { currentOperator } from '../middleware/access.js';
import { environmentAllowed } from '../middleware/operator-policy.js';
import { InputError, object } from '../input.js';
import { trackRequest } from '../hosting-security.js';
import type { ConsoleStore } from '../store.js';
import type { IdentityProvisioning } from '../identity-provisioning.js';

export function identityProvisioningRoutes(store: ConsoleStore, service?: IdentityProvisioning) {
  const router = Router(),
    path = '/projects/:projectId/tenants/:tenantId/environments/:environment/identity-provisioning';
  router.all(path, async (req, res, next) => {
    if (!['GET', 'POST'].includes(req.method)) {
      next();
      return;
    }
    const { projectId, tenantId, environment } = req.params,
      grant = currentOperator(res);
    if (
      typeof projectId !== 'string' ||
      typeof tenantId !== 'string' ||
      typeof environment !== 'string' ||
      !isEnvironment(environment)
    )
      throw new InputError('Invalid provisioning target.');
    if (
      grant.id.startsWith('emergency:') ||
      !['admin', 'operator'].includes(grant.role) ||
      !environmentAllowed(grant, environment) ||
      (grant.role !== 'admin' && !grant.projects.includes(projectId))
    )
      throw new InputError('Provisioning operator required.', 403);
    const tenant = store.tenant(projectId, tenantId),
      target = { projectId, tenantId, environment };
    res.set('Cache-Control', 'no-store');
    if (!service?.configured(target)) {
      if (req.method === 'GET') {
        res.json({ configured: false, record: null });
        return;
      }
      throw new InputError('Identity provisioning not configured.', 503);
    }
    await trackRequest(req, async () => {
      try {
        if (req.method === 'GET') {
          if (Object.keys(req.query).length) throw new InputError('Invalid provisioning query.');
          res.json({ configured: true, record: await service.status(target, grant.id) });
          return;
        }
        const body = object(req.body),
          exact = (keys: string[]) =>
            Object.keys(body).length === keys.length && keys.every((k) => Object.hasOwn(body, k));
        if (
          body.action === 'start' &&
          exact(['action', 'digest']) &&
          typeof body.digest === 'string'
        ) {
          const state = store.platformReview(projectId, tenantId, environment);
          if (!state.draft || state.review?.status !== 'approved' || state.digest !== body.digest)
            throw new InputError('Current independently approved platform revision required.', 409);
          if (
            typeof state.review.requestedBy !== 'string' ||
            typeof state.review.decidedBy !== 'string' ||
            state.review.requestedBy === state.review.decidedBy ||
            state.review.revision !== state.draft.revision
          )
            throw new InputError('Approved artifact review is incomplete.', 409);
          res.json(
            await service.start(target, grant.id, {
              name: tenant.name,
              digest: body.digest,
              revision: state.draft.revision,
              artifact: {
                draft: state.draft,
                requestedBy: state.review.requestedBy,
                approvedBy: state.review.decidedBy,
              },
            }),
          );
          return;
        }
        if (body.action === 'advance' && exact(['action'])) {
          const current = await service.status(target, grant.id);
          const approved = store.platformReview(projectId, tenantId, environment);
          if (
            !current ||
            approved.review?.status !== 'approved' ||
            approved.digest !== current.digest
          )
            throw new InputError(
              'Approved configuration changed; reconcile the existing case before continuing.',
              409,
            );
          res.json(await service.advance(target, grant.id));
          return;
        }
        if (body.action === 'reconcile' && exact(['action'])) {
          res.json(await service.reconcile(target, grant.id));
          return;
        }
        if (
          body.action === 'request-compensation' &&
          exact(['action', 'reason']) &&
          typeof body.reason === 'string'
        ) {
          res.json(await service.requestCompensation(target, grant.id, body.reason));
          return;
        }
        if (
          body.action === 'approve-compensation' &&
          exact(['action', 'id']) &&
          typeof body.id === 'string'
        ) {
          res.json(await service.approveCompensation(target, grant.id, body.id));
          return;
        }
        if (
          body.action === 'compensate' &&
          exact(['action', 'confirm']) &&
          body.confirm === tenantId
        ) {
          res.json(await service.compensate(target, grant.id));
          return;
        }
        throw new InputError('Invalid provisioning request.');
      } catch (error) {
        if (error instanceof InputError) throw error;
        const status =
          (error as { statusCode?: number; status?: number })?.statusCode ??
          (error as { status?: number })?.status;
        throw new InputError(
          'Provisioning operation unavailable; inspect current state before retry.',
          [400, 403, 404, 409, 503].includes(status ?? 0) ? status! : 502,
        );
      }
    });
  });
  return router;
}
