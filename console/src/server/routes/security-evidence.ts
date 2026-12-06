import { Router } from 'express';
import { InputError, object } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import { trackRequest } from '../hosting-security.js';
import type { ConsoleStore } from '../store.js';
import type { githubEvidence } from '../github-evidence.js';
export function securityEvidenceRoutes(
  store: ConsoleStore,
  evidence?: ReturnType<typeof githubEvidence>,
) {
  const router = Router(),
    base = '/projects/:projectId/security-evidence/:environment/:action';
  router.get(base, (req, res) => {
    const { projectId, environment, action } = req.params;
    if (typeof projectId !== 'string' || typeof environment !== 'string')
      throw new InputError('Invalid security scope.');
    const project = store.project(projectId).id,
      actor = currentOperator(res),
      service = store.securityEvidence;
    if (action === 'findings') res.json(service.list(actor, project, environment, req.query.after));
    else if (action === 'scans') res.json(service.scans(actor, project, environment));
    else if (action === 'releases') res.json(service.releases(actor, project, environment));
    else throw new InputError('Unknown security action.', 404);
  });
  router.post(base, async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, environment, action } = req.params;
      if (
        typeof projectId !== 'string' ||
        typeof environment !== 'string' ||
        typeof action !== 'string'
      )
        throw new InputError('Invalid security scope.');
      const project = store.project(projectId).id,
        actor = currentOperator(res),
        service = store.securityEvidence;
      if (action === 'ingest') {
        res.status(201).json(service.ingest(actor, project, environment, req.body));
        return;
      }
      if (action === 'associate-release') {
        if (actor.role !== 'admin') throw new InputError('Console admin required.', 403);
        if (!evidence) throw new InputError('GitHub evidence is not configured.', 503);
        const body = object(req.body);
        const result = await evidence(body.run, body.commit, body.attempt);
        const artifact = result.artifacts.find(
          (row) => row.id === body.artifactId && row.id !== null && row.digest && !row.expired,
        );
        if (!artifact || typeof artifact.id !== 'number' || !artifact.digest)
          throw new InputError('Current artifact digest unavailable.', 409);
        res
          .status(201)
          .json(
            service.releaseAssociation(actor, project, environment, {
              releaseId: body.releaseId,
              repository: result.repository,
              run: result.run,
              commit: result.commit,
              artifactId: artifact.id,
              artifactDigest: artifact.digest.slice(7),
              attestation: body.attestation,
            }),
          );
        return;
      }
      res.json(service.change(actor, project, environment, action, req.body));
    }),
  );
  return router;
}
