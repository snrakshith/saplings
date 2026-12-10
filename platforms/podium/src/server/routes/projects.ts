import { trackRequest } from '../hosting-security.js';
import { Router } from 'express';
import { InputError, object, record } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import type { DraftRepository } from '../draft-repository.js';

export function projectRoutes(store: DraftRepository, discoverSample?: () => Promise<void>) {
  const router = Router();
  router.get('/projects', async (_req, res) =>
    trackRequest(_req, async () => {
      try {
        await discoverSample?.();
      } catch {
        console.warn('Starter discovery failed; returning cached projects.');
      }
      const operator = currentOperator(res);
      res.json(
        (await store.projects()).filter(
          (project) => operator.role === 'admin' || operator.projects.includes(project.id),
        ),
      );
    }),
  );
  router.post('/projects', async (req, res) =>
    trackRequest(req, async () => {
      res.status(201).json(await store.addProject(record(object(req.body))));
    }),
  );
  router.put('/projects/:projectId/name', async (req, res) =>
    trackRequest(req, async () => {
      if (currentOperator(res).role !== 'admin')
        throw new InputError('Console admin required.', 403);
      const input = object(req.body);
      if (
        Object.keys(input).length !== 2 ||
        typeof input.expectedName !== 'string' ||
        !input.expectedName.trim() ||
        input.expectedName.length > 100
      )
        throw new InputError('Provide the current project name.');
      const project = record({ id: req.params.projectId, name: input.name });
      res.json(await store.renameProject(project.id, input.expectedName, project.name));
    }),
  );
  return router;
}
