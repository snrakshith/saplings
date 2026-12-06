import { Router } from 'express';
import { validateRedirectUris } from '@saplings/kingsman';
import { isEnvironment } from '../../environments.js';
import { currentOperator } from '../middleware/access.js';
import { environmentAllowed } from '../middleware/operator-policy.js';
import { InputError, object, record } from '../input.js';
import { validatePair } from '../tenants/platform-config.js';
import type { ConsoleStore } from '../store.js';
import { createTenantDraft, updateTenantDraft } from '../tenants/drafts.js';

export function tenantRoutes(store: ConsoleStore) {
  const router = Router();
  router.post('/projects/:projectId/tenants', (req, res) => {
    res.status(201).json(createTenantDraft(store, req.params.projectId, req.body));
  });
  router.get('/projects/:projectId/tenants/:tenantId', (req, res) => {
    res.json(store.tenant(req.params.projectId, req.params.tenantId));
  });
  router.put('/projects/:projectId/tenants/:tenantId', (req, res) => {
    const { projectId, tenantId } = req.params;
    res.json(updateTenantDraft(store, projectId, tenantId, req.body));
  });
  router.put('/projects/:projectId/tenants/:tenantId/name', (req, res) => {
    const { projectId, tenantId } = req.params;
    const input = object(req.body);
    if (
      Object.keys(input).length !== 2 ||
      typeof input.revision !== 'number' ||
      !Number.isSafeInteger(input.revision) ||
      input.revision < 1
    )
      throw new InputError('Provide the current tenant revision.');
    const tenant = record({ id: tenantId, name: input.name });
    res.json(store.renameTenant(projectId, tenantId, input.revision, tenant.name));
  });
  const platform = '/projects/:projectId/tenants/:tenantId/environments/:environment/platform';
  router.post('/projects/:projectId/tenants/:tenantId/environments/:environment/kingsman-redirect-validation', (req,res) => {
    const {projectId,tenantId,environment}=req.params;
    if(!isEnvironment(environment))throw new InputError('Unknown environment.',404);
    store.tenant(projectId,tenantId);
    if(!environmentAllowed(currentOperator(res),environment))throw new InputError('Forbidden.',403);
    const input=object(req.body);
    if(Object.keys(input).length!==1||!Object.hasOwn(input,'redirectUris'))throw new InputError('Provide redirect URIs only.');
    try {res.json({valid:true,redirectUris:validateRedirectUris(input.redirectUris),applied:false});}
    catch {throw new InputError('Unsafe, duplicate or malformed redirect URI. Use exact HTTPS or loopback HTTP URLs.');}
  });
  router.get(platform, (req, res) => {
    const { projectId, tenantId, environment } = req.params;
    if (!isEnvironment(environment)) throw new InputError('Unknown environment.', 404);
    const draft = store.environmentPlatform(projectId, tenantId, environment);
    const promotion = store.platformPromotion(projectId, tenantId, environment);
    res.json({ draft, ...(promotion && { promotion }) });
  });
  router.put(platform, (req, res) => {
    const { projectId, tenantId, environment } = req.params;
    if (!isEnvironment(environment)) throw new InputError('Unknown environment.', 404);
    const { revision, config } = object(req.body);
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0)
      throw new InputError('Provide the current platform draft revision.');
    const pair = validatePair(config);
    if (
      pair.kingsman.metadata.environment !== environment ||
      pair.harbor.metadata.environment !== environment
    )
      throw new InputError('Both native documents must match the selected environment.');
    res.json(store.saveEnvironmentPlatform(projectId, tenantId, environment, revision, pair));
  });
  router.post(`${platform}/promote`, (req, res) => {
    const { projectId, tenantId, environment } = req.params;
    if (!isEnvironment(environment)) throw new InputError('Unknown environment.', 404);
    const operator = currentOperator(res);
    const input = object(req.body);
    const { source, sourceDigest, targetRevision, config } = input;
    if (
      Object.keys(input).length !== 4 ||
      typeof source !== 'string' ||
      !isEnvironment(source) ||
      source === environment ||
      typeof sourceDigest !== 'string' ||
      !/^[a-f0-9]{64}$/.test(sourceDigest) ||
      typeof targetRevision !== 'number' ||
      !Number.isSafeInteger(targetRevision) ||
      targetRevision < 0
    )
      throw new InputError('Invalid promotion request.');
    if (
      !['admin', 'editor'].includes(operator.role) ||
      !environmentAllowed(operator, source) ||
      !environmentAllowed(operator, environment)
    )
      throw new InputError('Both environment grants are required.', 403);
    const pair = validatePair(config);
    if (
      pair.kingsman.metadata.environment !== environment ||
      pair.harbor.metadata.environment !== environment
    )
      throw new InputError('Both native documents must match the target environment.');
    res.json(
      store.promotePlatform(
        projectId,
        tenantId,
        environment,
        source,
        sourceDigest,
        targetRevision,
        pair,
        operator.id,
      ),
    );
  });
  router.get(`${platform}/review`, (req, res) => {
    const { projectId, tenantId, environment } = req.params;
    if (!isEnvironment(environment)) throw new InputError('Unknown environment.', 404);
    const { draft, digest, review } = store.platformReview(projectId, tenantId, environment);
    const operator = currentOperator(res);
    res.json({
      revision: draft?.revision ?? null,
      digest,
      review,
      canRequest: Boolean(draft) && !review && ['admin', 'editor'].includes(operator.role),
      canDecide:
        review?.status === 'pending' &&
        review.requestedBy !== operator.id &&
        ['admin', 'operator'].includes(operator.role),
    });
  });
  router.post(`${platform}/review`, (req, res) => {
    const { projectId, tenantId, environment } = req.params;
    if (!isEnvironment(environment)) throw new InputError('Unknown environment.', 404);
    const operator = currentOperator(res);
    const input = object(req.body);
    const { digest, action } = input;
    if (
      Object.keys(input).length !== 2 ||
      typeof digest !== 'string' ||
      !/^[a-f0-9]{64}$/.test(digest) ||
      (action !== 'request' && action !== 'approve' && action !== 'reject')
    )
      throw new InputError('Invalid platform review request.');
    if (
      !(action === 'request' ? ['admin', 'editor'] : ['admin', 'operator']).includes(operator.role)
    )
      throw new InputError('Platform review permission required.', 403);
    const result = store.reviewPlatform(
      projectId,
      tenantId,
      environment,
      operator.id,
      digest,
      action,
    );
    res.json({ digest: result.digest, review: result.review });
  });
  router.get(`${platform}/approved-export`, (req, res) => {
    const { projectId, tenantId, environment } = req.params;
    if (!isEnvironment(environment)) throw new InputError('Unknown environment.', 404);
    const state = store.platformReview(projectId, tenantId, environment);
    if (!state.draft || state.review?.status !== 'approved')
      throw new InputError('The current platform revision has not been approved.', 409);
    res.json({ projectId, tenantId, environment, ...state, applied: false });
  });
  return router;
}
