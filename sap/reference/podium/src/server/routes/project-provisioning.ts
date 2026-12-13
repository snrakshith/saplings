import type { BackgroundAuthorization } from '../projects/provisioning/worker-authorization.js';
import type { LiveOperation } from '../../project-provisioning.js';
import { traceScmProvider } from '../telemetry.js';
import type { ScmProvider } from '../projects/provisioning/github.js';
import type { Qualification } from '../projects/provisioning/live.js';
import { trackRequest } from '../hosting-security.js';
import { Router } from 'express';
import { InputError, object } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import type { ProjectProvisioningStore } from '../projects/provisioning/store.js';

function param(value: unknown): string {
  if (typeof value !== 'string' || !value) throw new InputError('Invalid route parameter.');
  return value;
}

export function projectProvisioningRoutes(
  store: ProjectProvisioningStore,
  owners: string[],
  mockEnabled: boolean,
  provider?: ScmProvider,
  qualified: Qualification = {},
  background?: BackgroundAuthorization,
) {
  const router = Router();
  if (provider) provider = traceScmProvider(provider, 'live');
  const mockProvider = traceScmProvider(store.mockScm, 'mock');
  const base = '/project-provisioning';
  async function runMockStages(actor: string, initial: LiveOperation) {
    let op = initial;
    for (let n = 0; n < 5 && op.state === 'queued'; n++) {
      try {
        op = await store.mockPipeline.advance(actor, op.id, mockProvider, owners, {});
      } catch (error) {
        const current = store.mockPipeline.status(actor, op.id);
        // A scheduler may have claimed or completed the same stage. Return the durable state instead of reporting a false failure.
        if (
          error instanceof InputError &&
          error.status === 409 &&
          (current.state !== op.state || current.stage !== op.stage)
        )
          return current;
        throw error;
      }
    }
    return op;
  }
  router.use(base, (_req, res, next) => {
    const actor = currentOperator(res);
    if (actor.role !== 'admin' || actor.id.startsWith('emergency:'))
      throw new InputError('Console admin required.', 403);
    next();
  });
  router.get('/projects/:projectId/provisioning', (req, res) => {
    const actor = currentOperator(res),
      project = param(req.params.projectId);
    if (
      actor.id.startsWith('emergency:') ||
      (actor.role !== 'admin' &&
        (!actor.projects.includes(project) ||
          (actor.environments && !actor.environments.includes('shared'))))
    )
      throw new InputError('Project scope required.', 403);
    res.json(store.live.projectSummary(project));
  });
  router.get(base + '/options', (_req, res) =>
    res.json({
      ...store.options(owners, mockEnabled, Boolean(provider), qualified, provider),
      backgroundLiveEnabled: Boolean(
        provider && background && currentOperator(res).id === 'local-admin',
      ),
    }),
  );
  router.post(base + '/preview', (req, res) =>
    res.status(201).json(store.preview(currentOperator(res).id, req.body, owners, provider)),
  );
  router.post(base + '/preview/:id/archive', (req, res) => {
    const data = object(req.body);
    if (Object.keys(data).length !== 1) throw new InputError('Expected reviewed digest.');
    res.json(store.archive(currentOperator(res).id, param(req.params.id), data.digest));
  });
  router.post(base + '/preview/:id/destination', async (req, res) =>
    trackRequest(req, async () => {
      if (!provider) throw new InputError('Live provider disabled.', 503);
      const data = object(req.body);
      if (Object.keys(data).length !== 1) throw new InputError('Expected reviewed digest.');
      res.json(
        await store.checkDestination(
          currentOperator(res).id,
          param(req.params.id),
          data.digest,
          owners,
          provider,
        ),
      );
    }),
  );
  router.get(base + '/mock-operations', (_req, res) =>
    res.json(store.list(currentOperator(res).id)),
  );
  router.post(base + '/mock-operations', (req, res) => {
    if (!mockEnabled) throw new InputError('Project provisioning simulation is disabled.', 503);
    const input = object(req.body);
    if (
      Object.keys(input).length !== 3 ||
      Object.keys(input).some((key) => !['previewId', 'digest', 'idempotencyKey'].includes(key))
    )
      throw new InputError('Invalid simulation request.');
    res.json(
      store.simulate(
        currentOperator(res).id,
        input.previewId,
        input.digest,
        input.idempotencyKey,
        owners,
      ),
    );
  });
  router.get(base + '/mock-pipeline', (_req, res) =>
    res.json(store.mockPipeline.list(currentOperator(res).id)),
  );
  router.get(base + '/mock-pipeline/:id', (req, res) =>
    res.json(store.mockPipeline.status(currentOperator(res).id, param(req.params.id))),
  );
  router.post(base + '/mock-pipeline', async (req, res) =>
    trackRequest(req, async () => {
      if (!mockEnabled) throw new InputError('Mock pipeline is disabled.', 503);
      const input = object(req.body);
      if (
        Object.keys(input).length !== 3 ||
        Object.keys(input).some((k) => !['previewId', 'digest', 'idempotencyKey'].includes(k))
      )
        throw new InputError('Invalid simulation request.');
      const actor = currentOperator(res).id;
      const op = store.submitLive(
        actor,
        input.previewId,
        input.digest,
        input.idempotencyKey,
        owners,
        {},
        'mock',
      );
      res.json(await runMockStages(actor, op));
    }),
  );
  router.post(base + '/mock-pipeline/:id/recover', async (req, res) =>
    trackRequest(req, async () => {
      if (!mockEnabled) throw new InputError('Mock pipeline is disabled.', 503);
      if (Object.keys(object(req.body)).length) throw new InputError('Expected empty request.');
      const actor = currentOperator(res).id;
      const op = store.mockPipeline.recoverMock(actor, param(req.params.id));
      res.json(await runMockStages(actor, op));
    }),
  );
  router.get(base + '/provider-readiness/:owner', async (req, res) =>
    trackRequest(req, async () => {
      const owner = param(req.params.owner);
      if (!owners.includes(owner)) throw new InputError('Owner not permitted.', 403);
      if (!provider?.readiness) throw new InputError('Live provider readiness unavailable.', 503);
      res.json(await provider.readiness(owner));
    }),
  );
  router.get(base + '/operations', (_req, res) =>
    res.json(store.live.list(currentOperator(res).id)),
  );
  router.get(base + '/diagnostics', (_req, res) =>
    res.json({
      liveEnabled: Boolean(provider),
      mockEnabled,
      ...store.live.diagnostics(currentOperator(res).id),
      mock: store.mockPipeline.diagnostics(currentOperator(res).id),
    }),
  );
  router.get(base + '/operations/:id/ci-evidence', (req, res) => {
    const op = store.live.status(currentOperator(res).id, param(req.params.id));
    res.json(op.ci ?? null);
  });
  router.post(base + '/operations/:id/ci-evidence', async (req, res) =>
    trackRequest(req, async () => {
      if (Object.keys(object(req.body)).length) throw new InputError('Expected empty request.');
      const op = store.live.status(currentOperator(res).id, param(req.params.id));
      if (!owners.includes(op.input.owner)) throw new InputError('Owner not permitted.', 403);
      if (!op.repository || !op.commit || !provider?.ciEvidence)
        throw new InputError('Commit-bound CI evidence is unavailable.', 503);
      const evidence = await provider.ciEvidence(op.input, op.repository, op.commit);
      // Persist only after completion; avoid changing an in-flight stage claim from a read request.
      res.json(
        op.state === 'succeeded'
          ? store.live.recordCi(currentOperator(res).id, op.id, evidence)
          : evidence,
      );
    }),
  );
  router.get(base + '/operations/:id/events', (req, res) =>
    res.json(store.live.events(currentOperator(res).id, param(req.params.id))),
  );
  router.get(base + '/operations/:id', (req, res) =>
    res.json(store.live.status(currentOperator(res).id, param(req.params.id))),
  );
  router.post(base + '/operations', (req, res) => {
    if (!provider) throw new InputError('Live project provisioning is disabled.', 503);
    const input = object(req.body);
    if (
      Object.keys(input).length !== 3 ||
      Object.keys(input).some((key) => !['previewId', 'digest', 'idempotencyKey'].includes(key))
    )
      throw new InputError('Invalid provisioning request.');
    const actor = currentOperator(res).id;
    const op = store.submitLive(
      actor,
      input.previewId,
      input.digest,
      input.idempotencyKey,
      owners,
      qualified,
      'live',
      provider,
    );
    if (background && actor === 'local-admin' && op.state === 'queued') background.grant(actor, op);
    res.status(202).json(op);
  });
  router.post(base + '/operations/:id/background', (req, res) => {
    if (!provider || !background)
      throw new InputError('Background live execution is disabled.', 503);
    if (Object.keys(object(req.body)).length) throw new InputError('Expected empty request.');
    const actor = currentOperator(res).id,
      op = store.live.status(actor, param(req.params.id));
    background.grant(actor, op);
    res.status(202).json(op);
  });
  router.post(base + '/operations/:id/background-revoke', (req, res) => {
    if (!background) throw new InputError('Background live execution is disabled.', 503);
    if (Object.keys(object(req.body)).length) throw new InputError('Expected empty request.');
    const actor = currentOperator(res).id;
    const op = store.live.status(actor, param(req.params.id));
    background.revoke(actor, op);
    res.json(op);
  });
  router.post(base + '/operations/:id/advance', async (req, res) =>
    trackRequest(req, async () => {
      if (!provider) throw new InputError('Live project provisioning is disabled.', 503);
      if (Object.keys(object(req.body)).length) throw new InputError('Expected empty request.');
      res.json(
        await store.live.advance(
          currentOperator(res).id,
          param(req.params.id),
          provider,
          owners,
          qualified,
        ),
      );
    }),
  );
  router.post(base + '/operations/:id/reconcile', async (req, res) =>
    trackRequest(req, async () => {
      if (!provider) throw new InputError('Live project provisioning is disabled.', 503);
      if (Object.keys(object(req.body)).length) throw new InputError('Expected empty request.');
      res.json(
        await store.live.reconcile(
          currentOperator(res).id,
          param(req.params.id),
          provider,
          owners,
          qualified,
        ),
      );
    }),
  );
  router.post(base + '/operations/:id/retry', (req, res) => {
    if (!provider) throw new InputError('Live project provisioning is disabled.', 503);
    if (Object.keys(object(req.body)).length) throw new InputError('Expected empty request.');
    res.json(
      store.live.retryReadOnly(currentOperator(res).id, param(req.params.id), owners, qualified),
    );
  });
  router.post(base + '/operations/:id/cancel', (req, res) => {
    if (Object.keys(object(req.body)).length) throw new InputError('Expected empty request.');
    res.json(store.live.cancel(currentOperator(res).id, param(req.params.id)));
  });
  return router;
}
