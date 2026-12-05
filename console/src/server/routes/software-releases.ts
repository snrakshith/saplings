import { createHash } from 'node:crypto';
import { Router } from 'express';
import { createConsoleToolRunner } from '@saplings/mcp';
import { InputError, object } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import type { ConsoleStore } from '../store.js';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function softwareReleaseRoutes(store: ConsoleStore) {
  const router = Router();
  const base = '/projects/:projectId/software-releases';
  let generate: ReturnType<typeof createConsoleToolRunner> | undefined;
  router.get(base, (req, res) => {
    const project = store.project(req.params.projectId);
    const after = req.query.after;
    if (after !== undefined && (typeof after !== 'string' || !uuid.test(after)))
      throw new InputError('Invalid release cursor.');
    res.json(store.softwareReleases.list(project.id, after));
  });
  router.post(base, async (req, res) => {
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
      typeof version !== 'string' ||
      version.length > 64 ||
      !/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(version) ||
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
    const content = object(plan);
    if (!Array.isArray(content.files)) throw new InputError('Invalid generation plan.');
    res.status(201).json(
      store.softwareReleases.create(project.id, actor.id, {
        name,
        version,
        owner,
        profile,
        digest,
        fileCount: content.files.length,
      }),
    );
  });
  router.post(base + '/:releaseId', (req, res) => {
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
    res.json(store.softwareReleases.transition(project.id, releaseId, actor.id, revision, action));
  });
  return router;
}
