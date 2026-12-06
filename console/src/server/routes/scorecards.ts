import { Router } from 'express';
import { trackRequest } from '../hosting-security.js';
import { configuredReleaseHeadHost, type ReleaseHeadHost } from '../release-quality.js';
import { InputError } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import type { ConsoleStore } from '../store.js';

export function scorecardRoutes(
  store: ConsoleStore,
  releaseHost: ReleaseHeadHost | undefined = configuredReleaseHeadHost(),
) {
  const router = Router();
  const base = '/projects/:projectId/scorecards/:environment';
  router.get(base + '/release/:releaseId', async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, environment, releaseId } = req.params;
      if (
        typeof projectId !== 'string' ||
        typeof environment !== 'string' ||
        typeof releaseId !== 'string' ||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(releaseId)
      )
        throw new InputError('Invalid release scorecard scope.');
      const project = store.project(projectId).id,
        actor = currentOperator(res);
      store.scorecards.policyStatus(actor, project, environment);
      const release = store.softwareReleases.getForQuality(project, releaseId);
      if (!releaseHost)
        throw new InputError('No authoritative release head provider configured.', 503);
      const head = await releaseHost(project, release);
      const latest = store.softwareReleases.getForQuality(project, releaseId);
      if (
        latest.revision !== release.revision ||
        latest.digest !== release.digest ||
        latest.status !== release.status
      )
        throw new InputError('Release changed during verification.', 409);
      const report = store.scorecards.report(
        actor,
        project,
        environment,
        head.commit,
        { from: req.query.from, to: req.query.to },
        head,
      );
      res.json({
        head,
        release: {
          id: release.id,
          name: release.name,
          version: release.version,
          revision: release.revision,
        },
        report,
        checklist: store.scorecards.checklist(actor, project, environment, head.commit, head),
      });
    }),
  );
  router.get(base + '/:action', (req, res) => {
    const { projectId, environment, action } = req.params;
    if (typeof projectId !== 'string' || typeof environment !== 'string')
      throw new InputError('Invalid scorecard scope.');
    const project = store.project(projectId).id;
    const actor = currentOperator(res);
    const service = store.scorecards;
    switch (action) {
      case 'policy':
        res.json(service.policyStatus(actor, project, environment));
        return;
      case 'report':
        res.json(
          service.report(actor, project, environment, req.query.commit, {
            from: req.query.from,
            to: req.query.to,
          }),
        );
        return;
      case 'checklist':
        res.json(service.checklist(actor, project, environment, req.query.commit));
        return;
      case 'export':
        res.json(service.export(actor, project, environment, req.query.commit));
        return;
      case 'trend':
        res.json(service.trend(actor, project, environment, req.query));
        return;
      case 'compare':
        res.json(service.compare(actor, project, environment, req.query));
        return;
      default:
        throw new InputError('Unknown scorecard action.', 404);
    }
  });
  router.post(base + '/:action', (req, res) => {
    const { projectId, environment, action } = req.params;
    if (typeof projectId !== 'string' || typeof environment !== 'string')
      throw new InputError('Invalid scorecard scope.');
    const project = store.project(projectId).id;
    const actor = currentOperator(res);
    const service = store.scorecards;
    switch (action) {
      case 'draft':
        res.status(201).json(service.draft(actor, project, environment, req.body));
        return;
      case 'approve':
        res.json(service.approve(actor, project, environment, req.body));
        return;
      case 'ingest':
        res.json(service.ingest(actor, project, environment, req.body));
        return;
      default:
        throw new InputError('Unknown scorecard action.', 404);
    }
  });
  return router;
}
