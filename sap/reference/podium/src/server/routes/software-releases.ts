import { trackRequest } from '../hosting-security.js';
import { createHash } from 'node:crypto';
import { Router } from 'express';
import { createConsoleToolRunner, createSourceArchive } from '@saplings/mcp';
import { InputError, object } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import type { ConsoleStore } from '../store.js';
import type { ReleaseRepository } from '../release-repository.js';
import { validReleaseVersion } from '../software-releases.js';
import { resourceAccountability } from '../governance/resource-accountability.js';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function softwareReleaseRoutes(
  store: Pick<ConsoleStore, 'project' | 'softwareReleases'>,
  releases: ReleaseRepository = store.softwareReleases,
) {
  const router = Router();
  const base = '/projects/:projectId/software-releases';
  let generate: ReturnType<typeof createConsoleToolRunner> | undefined;
  router.get(base, async (req, res) =>
    trackRequest(req, async () => {
      const project = store.project(req.params.projectId);
      const after = req.query.after;
      if (after !== undefined && (typeof after !== 'string' || !uuid.test(after)))
        throw new InputError('Invalid release cursor.');
      const page = await releases.list(project.id, after);
      const accountability = await resourceAccountability(res.locals.nativeDirectory, project.id);
      res.json({ ...page, ...(accountability && { accountability }) });
    }),
  );
  router.post(base, async (req, res) =>
    trackRequest(req, async () => {
      const project = store.project(req.params.projectId);
      const actor = currentOperator(res);
      if (!['admin', 'editor'].includes(actor.role))
        throw new InputError('Release editor required.', 403);
      const input = object(req.body);
      const { name, owner, version, profile, expectedDigest } = input;
      if (
        Object.keys(input).length !== 5 ||
        typeof name !== 'string' ||
        name.length > 64 ||
        !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name) ||
        typeof owner !== 'string' ||
        !/^[a-z0-9][a-z0-9-]{0,63}$/.test(owner) ||
        !validReleaseVersion(version) ||
        typeof profile !== 'string' ||
        !/^(?:category\/)?[a-z0-9][a-z0-9-]{0,63}$/.test(profile) ||
        typeof expectedDigest !== 'string' ||
        !/^[a-f0-9]{64}$/.test(expectedDigest)
      )
        throw new InputError('Invalid software release metadata.');
      let plan: unknown;
      try {
        generate ??= createConsoleToolRunner();
        const category = profile.startsWith('category/');
        plan = await generate(
          category ? 'create_category_application' : 'create_application',
          category ? { name, category: profile.slice(9) } : { name, profile },
        );
      } catch {
        throw new InputError('Canonical generation failed.');
      }
      const digest = createHash('sha256').update(JSON.stringify(plan)).digest('hex');
      if (digest !== expectedDigest)
        throw new InputError('Generated plan changed; review it again.', 409);
      let manifest;
      try {
        manifest = createSourceArchive(plan).manifest;
      } catch {
        throw new InputError('Generated files cannot be safely archived.');
      }
      res.status(201).json(
        await releases.create(
          project.id,
          actor.id,
          {
            name,
            version,
            owner,
            profile,
            digest,
            fileCount: manifest.files.length,
          },
          plan,
        ),
      );
    }),
  );
  router.get(base + '/:releaseId/source', async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, releaseId } = req.params;
      if (typeof projectId !== 'string' || typeof releaseId !== 'string' || !uuid.test(releaseId))
        throw new InputError('Invalid release scope.');
      const { release, plan } = await releases.source(projectId, releaseId);
      const { archive, sha256, manifest } = createSourceArchive(plan);
      res.json({
        filename: release.name + '-' + release.version + '.tar',
        sha256,
        manifest,
        base64: archive.toString('base64'),
      });
    }),
  );
  router.get(base + '/:releaseId/history', async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, releaseId } = req.params;
      const after = req.query.after ?? '0';
      if (
        typeof projectId !== 'string' ||
        typeof releaseId !== 'string' ||
        !uuid.test(releaseId) ||
        typeof after !== 'string' ||
        !/^(?:0|[1-9]\d{0,14})$/.test(after)
      )
        throw new InputError('Invalid release history scope or cursor.');
      res.json(await releases.history(projectId, releaseId, Number(after)));
    }),
  );
  router.get(base + '/:releaseId/archive-preflight', async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, releaseId } = req.params;
      if (typeof projectId !== 'string' || typeof releaseId !== 'string' || !uuid.test(releaseId))
        throw new InputError('Invalid release scope.');
      if (!['admin', 'operator'].includes(currentOperator(res).role))
        throw new InputError('Release operator required.', 403);
      res.json(await releases.archivePreflight(store.project(projectId).id, releaseId));
    }),
  );
  router.post(base + '/:releaseId', async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, releaseId } = req.params;
      if (typeof projectId !== 'string' || typeof releaseId !== 'string' || !uuid.test(releaseId))
        throw new InputError('Invalid release scope.');
      const project = store.project(projectId);
      const actor = currentOperator(res);
      if (!['admin', 'operator'].includes(actor.role))
        throw new InputError('Release publisher required.', 403);
      const { action, revision } = object(req.body);
      if (
        Object.keys(req.body).length !== 2 ||
        (action !== 'publish' && action !== 'archive') ||
        typeof revision !== 'number' ||
        !Number.isSafeInteger(revision) ||
        revision < 1
      )
        throw new InputError('Invalid release transition.');
      res.json(await releases.transition(project.id, releaseId, actor.id, revision, action));
    }),
  );
  return router;
}
