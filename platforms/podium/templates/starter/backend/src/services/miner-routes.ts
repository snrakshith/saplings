import { randomUUID } from 'node:crypto';
import type {
  Actor,
  Cohort,
  EventInput,
  Experiment,
  Flag,
  SavedReport,
  Scope,
  Window,
} from '@saplings/sdk/miner';
import { Router, type Request } from 'express';

import { body, type createServiceAuth, RequestError } from './auth.js';
import type { Services } from './runtime.js';
import type { RateState } from '@saplings/security';

function document<T>(input: unknown, name: string): T {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new RequestError('Expected a ' + name + ' object.');
  return input as T;
}

export function minerRoutes(
  services: Services,
  auth: ReturnType<typeof createServiceAuth>,
  scope: Scope,
  rateState: RateState,
): Router {
  const router = Router();
  async function actor(req: Request, admin = false): Promise<Actor> {
    const principal = await auth.identity(req, admin);
    if (principal && principal.tenantId !== scope.tenantId)
      throw new RequestError('Tenant access denied.', 403);
    const visitor = auth.visitor(req);
    return {
      ...scope,
      subject: principal ? 'u:' + principal.userId : (visitor ?? 'a:unconsented'),
      consent: Boolean(visitor),
      permissions: principal?.permissions,
    };
  }
  async function limit(req: Request, operation: string, maximum: number, subject?: string) {
    const address = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    const key = JSON.stringify(['miner', scope.tenantId, operation, subject ?? address]);
    const { count } = await rateState.increment(key, 60_000);
    if (count > maximum) throw new RequestError('Too many requests. Try again shortly.', 429);
  }
  router.post('/api/miner/consent', async (req, res) => {
    await limit(req, 'consent-ip', 10);
    await actor(req);
    const { enabled } = body(req);
    if (typeof enabled !== 'boolean') throw new RequestError('Consent must be a boolean.');
    auth.consent(req, res, enabled);
    res.json({ enabled });
  });
  router.post('/api/miner/events', async (req, res) => {
    await limit(req, 'events-ip', 300);
    const visitor = auth.visitor(req);
    if (visitor) await limit(req, 'events-visitor', 120, visitor);
    const { count } = await rateState.increment(
      JSON.stringify(['miner', scope.tenantId, 'events-daily']),
      86_400_000,
    );
    if (count > 100_000) throw new RequestError('Daily analytics event limit reached.', 429);
    res.json(await services.miner.track(await actor(req), body(req) as EventInput));
  });
  router.post('/api/miner/server-event', async (req, res) => {
    body(req);
    res.json(
      await services.miner.track(await actor(req, true), {
        id: randomUUID(),
        name: 'starter.backend',
      }),
    );
  });
  router.post('/api/miner/identify', async (req, res) => {
    body(req);
    const principal = await actor(req, true);
    const visitor = auth.visitor(req);
    if (!visitor) throw new RequestError('Analytics consent is required.', 403);
    await services.miner.identify(principal, visitor);
    res.json({ linked: true });
  });
  router.post('/api/miner/flags/:id', async (req, res) => {
    body(req);
    res.json(await services.miner.evaluateFlag(await actor(req), req.params.id));
  });
  router.post('/api/miner/experiments/:id/assignment', async (req, res) => {
    body(req);
    res.json(await services.miner.assign(await actor(req), req.params.id));
  });
  router.post('/api/miner/experiments/:id/exposure', async (req, res) => {
    const { variant } = body(req);
    if (variant !== 'control' && variant !== 'treatment')
      throw new RequestError('Unknown experiment variant.');
    res.json(await services.miner.expose(await actor(req), req.params.id, variant));
  });
  router.get('/api/services/miner', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    res.json(await services.miner.inventory(await actor(req, true)));
  });
  router.post('/api/services/miner', async (req, res) => {
    const principal = await actor(req, true);
    const input = body(req);
    const range = { from: input.from, to: input.to, cohort: input.cohort } as Window;
    const product = services.miner.product;
    if (typeof input.action === 'string' && input.action.startsWith('product-') && !product)
      throw new RequestError('Product analytics is not enabled.', 503);
    res.set('Cache-Control', 'private, no-store');
    const cancellation = new AbortController();
    const cancel = () => {
      if (!res.writableEnded) cancellation.abort();
    };
    res.once('close', cancel);
    try {
      switch (input.action) {
        case 'workspace-inspect-subject':
          await limit(req, 'subject-inspection', 10, principal.subject);
          res.json(
            await services.miner.inspectSubject(
              principal,
              range,
              input.subject,
              input.reason,
              input.offset,
              cancellation.signal,
            ),
          );
          break;
        case 'workspace-list':
          res.json(await services.miner.workspace.list(principal));
          break;
        case 'workspace-save-board':
          res.json(
            await services.miner.workspace.saveBoard(principal, input.board, input.revision),
          );
          break;
        case 'workspace-delete-board':
          res.json(
            await services.miner.workspace.remove(principal, 'board', input.id, input.revision),
          );
          break;
        case 'workspace-run-board':
          res.json(
            await services.miner.workspace.runBoard(
              principal,
              input.id,
              range,
              cancellation.signal,
            ),
          );
          break;
        case 'workspace-save-rule':
          res.json(await services.miner.workspace.saveRule(principal, input.rule, input.revision));
          break;
        case 'workspace-delete-rule':
          res.json(
            await services.miner.workspace.remove(principal, 'rule', input.id, input.revision),
          );
          break;
        case 'workspace-list-snapshots':
          res.json(await services.miner.workspace.listSnapshots(principal, input.id));
          break;
        case 'workspace-read-subscription':
          res.json(
            await services.miner.workspace.readSubscription(
              principal,
              input.id,
              cancellation.signal,
              input.snapshotId,
            ),
          );
          break;
        case 'workspace-check-rule':
          res.json(
            await services.miner.workspace.checkRule(principal, input.id, cancellation.signal),
          );
          break;
        case 'product-health':
          res.json(await product!.health(principal));
          break;
        case 'product-retention':
          res.json(await product!.retention(principal, range));
          break;
        case 'growth-list':
          res.json(await services.growth.list(principal));
          break;
        case 'growth-create':
          res.status(201).json(await services.growth.create(principal, input.id, input.name));
          break;
        case 'growth-transition':
          res.json(
            await services.growth.transition(principal, input.id, input.revision, input.state),
          );
          break;
        case 'growth-referral-policy':
          res.json(
            await services.growth.setReferralPolicy(
              principal,
              input.id,
              input.revision,
              input.policy,
            ),
          );
          break;
        case 'compare-funnel':
          res.json(
            await services.miner.compareFunnel(
              principal,
              range,
              input.steps as string[],
              input.segments as string[],
              cancellation.signal,
              input.withinMinutes as number | undefined,
            ),
          );
          break;
        case 'product-dashboard-export':
          res.json(
            await product!.exportDashboard(
              principal,
              input.id as string,
              range,
              cancellation.signal,
            ),
          );
          break;
        case 'experiment-export': {
          const id = input.id as string;
          const result = await services.miner.results(principal, id, range, cancellation.signal);
          res.json({
            experiment: id,
            window: { from: range.from, to: range.to, cohort: range.cohort ?? null },
            capturedAt: new Date().toISOString(),
            result,
          });
          break;
        }
        case 'product-metrics':
          res.json(await product!.metrics(principal, range, cancellation.signal));
          break;
        case 'product-campaigns':
          res.json(await product!.campaigns(principal, range, input.attributionDays));
          break;
        case 'product-dashboard-list':
          res.json(await product!.listDashboards(principal, input.after as string | undefined));
          break;
        case 'product-dashboard-get':
          res.json(await product!.getDashboard(principal, input.id as string));
          break;
        case 'product-dashboard-create':
          res.status(201).json(await product!.createDashboard(principal, input.dashboard));
          break;
        case 'product-dashboard-update':
          res.json(await product!.updateDashboard(principal, input.dashboard, input.revision));
          break;
        case 'product-dashboard-delete':
          res.json(await product!.deleteDashboard(principal, input.id as string, input.revision));
          break;
        case 'report':
          res.json(
            await services.miner.report(
              principal,
              range,
              document<SavedReport>(input.report, 'report'),
              cancellation.signal,
            ),
          );
          break;
        case 'save-report':
          res.json(
            await services.miner.saveReport(
              principal,
              document<SavedReport>(input.report, 'report'),
            ),
          );
          break;
        case 'save-cohort':
          res.json(
            await services.miner.saveCohort(principal, document<Cohort>(input.cohort, 'cohort')),
          );
          break;
        case 'save-flag':
          res.json(await services.miner.setFlag(principal, document<Flag>(input.flag, 'flag')));
          break;
        case 'save-experiment':
          res.json(
            await services.miner.saveExperiment(
              principal,
              document<Experiment>(input.experiment, 'experiment'),
            ),
          );
          break;
        case 'launch':
          res.json(await services.miner.launch(principal, input.id as string));
          break;
        case 'stop':
          res.json(await services.miner.stop(principal, input.id as string));
          break;
        case 'results':
          res.json(
            await services.miner.results(principal, input.id as string, range, cancellation.signal),
          );
          break;
        case 'delete-subject':
          await services.miner.deleteSubject(principal, input.subject as string);
          res.json({ deleted: true });
          break;
        case 'purge':
          await services.miner.purge(principal);
          res.json({ purged: true });
          break;
        default:
          throw new RequestError('Unknown Miner action.');
      }
    } finally {
      res.off('close', cancel);
    }
  });
  return router;
}
