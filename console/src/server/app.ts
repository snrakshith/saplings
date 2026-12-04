import { resolve } from 'node:path';
import express from 'express';
import { MemoryRateLimitStore } from '@saplings/harbor';

import type { githubEvidence } from './github-evidence.js';
import { InputError } from './input.js';
import { starterDiscovery } from './discovery/starter.js';
import { authorizeConsole, currentOperator, localRequestsOnly } from './middleware/access.js';
import type { enterpriseAuthenticator } from './middleware/enterprise-auth.js';
import { auditRequests } from './middleware/audit.js';
import { apiNotFound, handleError } from './middleware/errors.js';
import { projectRoutes } from './routes/projects.js';
import { serviceRoutes, type ServiceTarget } from './routes/services.js';
import { setupRoutes } from './routes/setup.js';
import { tenantRoutes } from './routes/tenants.js';
import { customerRoutes, type CustomerAuthenticator } from './routes/customer.js';
import type { ConsoleStore } from './store.js';

export function createConsoleApp({
  store,
  token,
  webRoot,
  starterPort,
  serviceTargets,
  operators,
  enterprise,
  evidence,
  authenticateCustomer,
}: {
  store: ConsoleStore;
  token: string;
  webRoot?: string;
  starterPort?: number;
  serviceTargets?: ServiceTarget[];
  operators?: unknown;
  enterprise?: ReturnType<typeof enterpriseAuthenticator>;
  evidence?: ReturnType<typeof githubEvidence>;
  authenticateCustomer?: CustomerAuthenticator;
}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', false);
  app.use(localRequestsOnly);
  // The console is loopback-only and single-process; protect expensive authentication and discovery.
  const rateLimit = new MemoryRateLimitStore();
  app.use(async (req, res, next) => {
    const result = await rateLimit.check(req.socket.remoteAddress ?? 'unknown', 600, 60_000);
    if (!result.allowed) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000))));
      res.status(429).json({ error: 'Too many console requests.' });
      return;
    }
    next();
  });

  app.use('/customer-api', customerRoutes(authenticateCustomer, store.customer));

  const api = express.Router();
  api.use(authorizeConsole(token, operators, enterprise));
  api.use(auditRequests(store));
  api.get('/session', (_req, res) => {
    const { id, role, environments } = currentOperator(res);
    res.json({ id, role, ...(environments && { environments }) });
  });
  api.get('/ci-evidence', async (req, res) => {
    if (currentOperator(res).role !== 'admin') throw new InputError('Console admin required.', 403);
    if (!evidence) throw new InputError('GitHub evidence is not configured.', 503);
    res.json(await evidence(req.query.run, req.query.commit));
  });
  api.get('/console-audit', (_req, res) => {
    res.json(store.consoleAudit());
  });
  api.use(express.json({ limit: '8mb', inflate: false }));
  const discover = starterPort === undefined ? undefined : starterDiscovery(store, starterPort);
  api.use(
    projectRoutes(store, discover),
    tenantRoutes(store),
    setupRoutes(store),
    serviceRoutes(serviceTargets),
  );
  api.use(apiNotFound);
  app.use('/api', api);

  if (webRoot) {
    app.use(express.static(resolve(webRoot), { dotfiles: 'deny' }));
  }
  app.use(handleError);
  return app;
}
