import { resolve } from 'node:path';
import express from 'express';
import type { DeploymentProvider } from '@saplings/infra';

import type { githubEvidence } from './github-evidence.js';
import { InputError } from './input.js';
import { starterDiscovery } from './discovery/starter.js';
import { authorizeConsole, currentOperator, localRequestsOnly } from './middleware/access.js';
import type { enterpriseAuthenticator } from './middleware/enterprise-auth.js';
import { auditRequests } from './middleware/audit.js';
import { consoleRateLimit } from './middleware/rate-limit.js';
import { apiNotFound, handleError } from './middleware/errors.js';
import { projectRoutes } from './routes/projects.js';
import { infrastructureRoutes, type InfrastructureWriter } from './routes/infrastructure.js';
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
  infrastructureProvider,
  writer,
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
  infrastructureProvider?: DeploymentProvider;
  writer?: InfrastructureWriter;
}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', false);
  app.use(localRequestsOnly);
  app.use(consoleRateLimit());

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
    infrastructureRoutes(store, infrastructureProvider, writer),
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
