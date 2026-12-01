import { Router } from 'express';
import { object, record } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import type { ConsoleStore } from '../store.js';

export function projectRoutes(store: ConsoleStore, discoverSample?: () => Promise<void>) {
  const router = Router();
  router.get('/projects', async (_req, res) => {
    try {
      await discoverSample?.();
    } catch {
      console.warn('Starter discovery failed; returning cached projects.');
    }
    const operator = currentOperator(res);
    res.json(
      store
        .projects()
        .filter((project) => operator.role === 'admin' || operator.projects.includes(project.id)),
    );
  });
  router.post('/projects', (req, res) => {
    res.status(201).json(store.addProject(record(object(req.body))));
  });
  return router;
}
