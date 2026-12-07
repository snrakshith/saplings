import { trackRequest } from '../hosting-security.js';
import { Router } from 'express';
import { isEnvironment } from '../../environments.js';
import { InputError, object } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import { environmentAllowed } from '../middleware/operator-policy.js';
import type { ConsoleStore } from '../store.js';
import { domainId, type DomainId } from '../../onboarding.js';
import { previewSetupDraft, updateSetupDraft } from '../setup/drafts.js';
import type { DraftRepository } from '../draft-repository.js';
import { onboardingManifest } from '../setup/manifest.js';

const setupPath = '/projects/:projectId/tenants/:tenantId/setup';

export function setupRoutes(store: DraftRepository, reviews: ConsoleStore) {
  const router = Router();
  router.get(setupPath, async (req, res) =>
    trackRequest(req, async () => {
      res.json(await store.setup(req.params.projectId, req.params.tenantId));
    }),
  );
  router.put(`${setupPath}/:domain`, async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, tenantId, domain } = req.params;
      res.json(await updateSetupDraft(store, projectId, tenantId, domain, req.body));
    }),
  );
  router.post(`${setupPath}/:domain/preview`, async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, tenantId, domain } = req.params;
      res.json(await previewSetupDraft(store, projectId, tenantId, domain, req.body));
    }),
  );
  const scopedPath = '/projects/:projectId/tenants/:tenantId/environments/:environment/setup';
  const categories: Record<DomainId, readonly string[]> = {
    workspace: ['database', 'authentication'],
    flags: ['database'],
    analytics: ['database', 'observability'],
    storage: ['storage'],
    payments: ['payments'],
    billing: ['payments', 'database'],
    notifications: ['notifications'],
    workflows: ['streaming'],
    audit: ['database', 'observability'],
    governance: ['database', 'secrets'],
    operations: ['observability', 'streaming', 'secrets'],
  };
  router.get(`${scopedPath}/bindings/:domain`, (req, res) => {
    const { projectId, tenantId, environment, domain } = req.params;
    const actor = currentOperator(res);
    if (
      !isEnvironment(environment) ||
      !domainId(domain) ||
      !environmentAllowed(actor, environment) ||
      actor.id.startsWith('emergency:')
    )
      throw new InputError('Binding scope denied.', 403);
    const binding = reviews.onboardingBinding(projectId, tenantId, environment, domain);
    const scope = { project: projectId, tenant: tenantId, environment };
    const options = reviews.adapters
      .catalog(actor, scope)
      .filter((adapter) => categories[domain].includes(adapter.category))
      .map(({ id, category }) => ({ id, category }));
    const draft = reviews.environmentSetup(projectId, tenantId, environment)[domain];
    const detail = binding ? reviews.adapters.detail(actor, scope, binding.adapter) : undefined;
    const current = Boolean(
      binding &&
      draft?.revision === binding.draftRevision &&
      detail?.active === binding.adapterRevision,
    );
    res.set('Cache-Control', 'private, no-store').json({
      binding: binding ?? null,
      options,
      revision: draft?.revision ?? null,
      current,
      health: current ? detail?.health : 'unknown',
      mode: current ? (detail?.observation?.mode ?? null) : null,
      canBind: Boolean(draft) && ['admin', 'editor'].includes(actor.role),
    });
  });
  router.put(`${scopedPath}/bindings/:domain`, (req, res) => {
    const { projectId, tenantId, environment, domain } = req.params;
    const actor = currentOperator(res);
    const { adapter, draftRevision, adapterRevision } = object(req.body);
    if (
      !isEnvironment(environment) ||
      !domainId(domain) ||
      !environmentAllowed(actor, environment) ||
      actor.id.startsWith('emergency:') ||
      !['admin', 'editor'].includes(actor.role) ||
      typeof adapter !== 'string' ||
      typeof draftRevision !== 'number' ||
      !Number.isSafeInteger(draftRevision) ||
      typeof adapterRevision !== 'number' ||
      !Number.isSafeInteger(adapterRevision) ||
      adapterRevision < 1
    )
      throw new InputError('Binding request denied.', 403);
    const detail = reviews.adapters.detail(
      actor,
      { project: projectId, tenant: tenantId, environment },
      adapter,
    );
    if (
      !categories[domain].includes(detail.definition.category) ||
      detail.active !== adapterRevision
    )
      throw new InputError('Select an active, compatible adapter revision.', 409);
    reviews.bindOnboarding(
      projectId,
      tenantId,
      environment,
      domain,
      draftRevision,
      adapter,
      adapterRevision,
    );
    res.json({ bound: true });
  });
  router.get(`${scopedPath}/review`, (req, res) => {
    const { projectId, tenantId, environment } = req.params;
    const actor = currentOperator(res);
    if (
      !isEnvironment(environment) ||
      !environmentAllowed(actor, environment) ||
      actor.id.startsWith('emergency:')
    )
      throw new InputError('Setup review scope denied.', 403);
    const state = reviews.onboardingReview(projectId, tenantId, environment);
    res
      .set('Cache-Control', 'private, no-store')
      .json({
        ...state,
        canRequest: state.complete && !state.review && ['admin', 'editor'].includes(actor.role),
        canDecide:
          state.review?.status === 'pending' &&
          state.review.requestedBy !== actor.id &&
          ['admin', 'operator'].includes(actor.role),
      });
  });
  router.post(`${scopedPath}/review`, (req, res) => {
    const { projectId, tenantId, environment } = req.params;
    const actor = currentOperator(res);
    const { action, digest } = object(req.body);
    if (
      !isEnvironment(environment) ||
      !environmentAllowed(actor, environment) ||
      actor.id.startsWith('emergency:') ||
      typeof digest !== 'string' ||
      !/^[a-f0-9]{64}$/.test(digest) ||
      (action !== 'request' && action !== 'approve' && action !== 'reject') ||
      !(action === 'request' ? ['admin', 'editor'] : ['admin', 'operator']).includes(actor.role)
    )
      throw new InputError('Setup review denied.', 403);
    res.json(reviews.decideOnboarding(projectId, tenantId, environment, actor.id, digest, action));
  });
  router.get(`${scopedPath}/manifest`, async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, tenantId, environment } = req.params;
      if (!isEnvironment(environment)) throw new InputError('Unknown environment.', 404);
      res.set('Cache-Control', 'private, no-store');
      const before = reviews.onboardingReview(projectId, tenantId, environment);
      if (!before.complete || before.review?.status !== 'approved')
        throw new InputError('Current SDK setup approval required.', 409);
      const manifest = await onboardingManifest(store, projectId, tenantId, environment);
      const after = reviews.onboardingReview(projectId, tenantId, environment);
      if (after.digest !== before.digest || after.review?.status !== 'approved')
        throw new InputError('Setup changed during export.', 409);
      const actor = currentOperator(res);
      if (actor.id.startsWith('emergency:') || !environmentAllowed(actor, environment))
        throw new InputError('Setup export denied.', 403);
      const bindings = reviews.onboardingBindings(projectId, tenantId, environment);
      const drafts = reviews.environmentSetup(projectId, tenantId, environment);
      for (const binding of bindings) {
        const detail = reviews.adapters.detail(
          actor,
          { project: projectId, tenant: tenantId, environment },
          binding.adapter,
        );
        if (
          drafts[binding.domain]?.revision !== binding.draftRevision ||
          detail.active !== binding.adapterRevision
        )
          throw new InputError(
            'Stale adapter binding; update and request a new setup review.',
            409,
          );
      }
      res.json({ ...manifest, setupDigest: before.digest, bindings });
    }),
  );
  router.get(scopedPath, async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, tenantId, environment } = req.params;
      if (!isEnvironment(environment)) throw new InputError('Unknown environment.', 404);
      res.json(await store.environmentSetup(projectId, tenantId, environment));
    }),
  );
  router.put(`${scopedPath}/:domain`, async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, tenantId, environment, domain } = req.params;
      if (!isEnvironment(environment)) throw new InputError('Unknown environment.', 404);
      res.json(await updateSetupDraft(store, projectId, tenantId, domain, req.body, environment));
    }),
  );
  router.post(`${scopedPath}/:domain/preview`, async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, tenantId, environment, domain } = req.params;
      if (!isEnvironment(environment)) throw new InputError('Unknown environment.', 404);
      res.json(await previewSetupDraft(store, projectId, tenantId, domain, req.body));
    }),
  );
  return router;
}
