import { createHash } from 'node:crypto';
import { Router } from 'express';
import { createConsoleToolRunner, createSourceArchive } from '@saplings/mcp';
import { InputError, object } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import type { ConsoleStore } from '../store.js';
import { validReleaseVersion } from '../software-releases.js';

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
    res.json(store.softwareReleases.list(project.id, after, currentOperator(res)));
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
      store.softwareReleases.create(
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
  });
  router.get(base + '/:releaseId/source', (req, res) => {
    const { projectId, releaseId } = req.params;
    if (typeof projectId !== 'string' || typeof releaseId !== 'string' || !uuid.test(releaseId))
      throw new InputError('Invalid release scope.');
    const { release, archive, sha256, manifest, artifactId } = store.softwareReleases.source(projectId, releaseId, currentOperator(res));
    res.json({
      filename: release.name + '-' + release.version + '.tar',
      sha256,
      artifactId,
      manifest,
      base64: archive.toString('base64'),
    });
  });
  router.get(base + '/:releaseId/history', (req, res) => {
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
    res.json(store.softwareReleases.history(projectId, releaseId, Number(after), currentOperator(res)));
  });
  router.get(base + '/:releaseId/preflight', (req,res)=>{
    const {projectId,releaseId}=req.params;
    if(typeof projectId!=='string'||typeof releaseId!=='string'||!uuid.test(releaseId))throw new InputError('Invalid release scope.');
    res.json(store.softwareReleases.preflight(projectId,releaseId,currentOperator(res)));
  });
  router.post(base + '/:releaseId', async (req,res)=>{
    const {projectId,releaseId}=req.params;
    if(typeof projectId!=='string'||typeof releaseId!=='string'||!uuid.test(releaseId))throw new InputError('Invalid release scope.');
    const project=store.project(projectId),actor=currentOperator(res),input=object(req.body);
    const {action,revision}=input;
    if(typeof revision!=='number'||!Number.isSafeInteger(revision)||revision<1)throw new InputError('Invalid release revision.');
    const fields=(...allowed:string[])=>{
      if(Object.keys(input).some(k=>!['action','revision',...allowed].includes(k)))throw new InputError('Invalid release action input.');
    };
    if(action==='repository-propose'){
      fields('commit');res.json(await store.softwareReleases.proposeRepository(project.id,releaseId,actor,revision,input.commit));return;
    }
    switch(action){
      case 'repository-approve':case 'reopen':case 'archive':fields();break;
      case 'sign':fields('keyId','signature');break;
      case 'reject':fields('reason');break;
      case 'publish':fields('supersedes');break;
      case 'deprecate':fields('replacement');break;
      default:throw new InputError('Invalid release action.');
    }
    res.json(store.softwareReleases.operate(project.id,releaseId,actor,revision,action,input));
  });
  return router;
}
