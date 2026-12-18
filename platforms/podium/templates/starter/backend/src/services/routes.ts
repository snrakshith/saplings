import { randomBytes } from 'node:crypto';
import { ConfigError, type ReviewPolicy, type Scope } from '@saplings/uikit/remote-config';
import { MinerError } from '@saplings/sdk/miner';
import { GrowthError } from '@saplings/sdk/growth';
import { IdentityError } from '@saplings/sdk/kingsman';
import { SaplingError, StoreRateState, tenantIsActive, type Store } from '@saplings/sdk';
import type { RateState } from '@saplings/security';
import { Router, type ErrorRequestHandler } from 'express';

import { HttpError } from '@saplings/middleware';
import {
  body,
  createLocalLogin,
  createServiceAuth,
  RequestError,
  type ServiceLogin,
} from './auth.js';
import { configRoutes } from './config-routes.js';
import { minerRoutes } from './miner-routes.js';
import {
  createServices,
  publicTenantId,
  starterScope,
  releaseAuthorizationFor,
  starterFlagReferences,
  advanceConfigReleases,
} from './runtime.js';

const localHost = /^(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/;
const loopback = new Set(['::1', '127.0.0.1', '::ffff:127.0.0.1']);
type ServiceStore = Parameters<typeof createServices>[0];

const servicePaths = [
  '/api/config',
  '/api/public/config',
  '/api/services',
  '/api/miner',
  '/api/starter/session',
  '/api/starter/operator-token',
  '/api/starter/jobs',
  '/api/starter/providers',
  '/api/starter/profile',
  '/api/starter/activity',
  '/api/starter/category',
  '/api/starter/sandbox',
  '/api/starter/machine',
];

export function serviceRoutes(options: {
  store: ServiceStore;
  login: ServiceLogin;
  secret: string;
  scope: Scope;
  origin?: URL;
  reviewPolicy?: ReviewPolicy;
  rateState: RateState;
}): {
  router: Router;
  auth: ReturnType<typeof createServiceAuth>;
  advanceReleases: () => Promise<void>;
} {
  const { store, login, secret, scope, origin, reviewPolicy, rateState } = options;
  const router = Router();
  const auth = createServiceAuth(
    login,
    secret,
    Boolean(origin),
    async (tenantId) => tenantId === scope.tenantId && (await tenantIsActive(store, tenantId)),
  );
  const services = createServices(store, {
    reviewPolicy,
    releaseAuthorization: releaseAuthorizationFor(store, login, scope),
    flagReferences: starterFlagReferences(),
    canonicalOutbox: true,
  });
  router.use(servicePaths, (req, res, next) => {
    const host = req.get('host') ?? '';
    if (
      origin
        ? host !== origin.host
        : !loopback.has(req.socket.remoteAddress ?? '') || !localHost.test(host)
    ) {
      res.sendStatus(404);
      return;
    }
    const project = req.get('x-saplings-project');
    const tenant = req.get('x-saplings-tenant');
    const environment = req.get('x-saplings-environment');
    if (environment && environment !== scope.environment)
      throw new RequestError('Target environment does not match the application.', 403);
    if ((project && project !== scope.projectId) || (tenant && tenant !== scope.tenantId)) {
      throw new RequestError('Target scope does not match the application.', 403);
    }
    if (origin && req.get('authorization') && !req.originalUrl.startsWith('/api/services/'))
      throw new RequestError('Operator tokens are only accepted by the Console service API.', 401);
    if (origin && req.method === 'POST') {
      const consoleCall =
        req.originalUrl.startsWith('/api/services/') &&
        req.get('authorization') &&
        !req.get('origin');
      if (!consoleCall && req.get('origin') !== origin.origin)
        throw new RequestError('Cross-origin write denied.', 403);
    }
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.post('/api/starter/session', async (req, res) => {
    const input = body(req);
    if (input.logout === true) await auth.signOut(req, res);
    else await auth.signIn(req, res, input);
    res.json({ signedIn: input.logout !== true });
  });
  router.get('/api/starter/session', async (req, res) => {
    const who = await auth.identity(req, false);
    res.json({
      profile: origin ? 'durable' : 'local',
      signedIn: Boolean(who),
      canReadActivity: Boolean(who?.permissions.includes('audit:read')),
      canOperate: Boolean(origin && who?.permissions.includes('config:read')),
      consent: Boolean(auth.visitor(req)),
    });
  });
  if (origin)
    router.post('/api/starter/operator-token', async (req, res) => {
      body(req);
      res.json(await auth.operatorToken(req));
    });
  router.use(configRoutes(services, auth, scope, publicTenantId, undefined, rateState));
  router.use(minerRoutes(services, auth, scope, rateState));
  return {
    router,
    auth,
    advanceReleases: () =>
      advanceConfigReleases(services, scope, () =>
        console.error('Starter config release tick failed.'),
      ),
  };
}

export const serviceErrors: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (
    error instanceof RequestError ||
    error instanceof MinerError ||
    error instanceof GrowthError ||
    error instanceof ConfigError ||
    error instanceof IdentityError
  ) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof HttpError) {
    res.status(error.statusCode).json({
      error:
        error.code === 'VALIDATION_ERROR'
          ? 'Check the profile fields and try again.'
          : error.message,
    });
    return;
  }
  if (error instanceof SaplingError && error.statusCode < 500) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  if (error instanceof SyntaxError && 'status' in error && error.status === 400) {
    res.status(400).json({ error: 'Invalid JSON request.' });
    return;
  }
  if (error instanceof Error && 'status' in error && error.status === 413) {
    res.status(413).json({ error: 'Request is too large.' });
    return;
  }
  console.error('Starter service request failed');
  res.status(500).json({ error: 'Could not complete the service request.' });
};

export function localServices(store: ServiceStore & Store): {
  router: Router;
  auth: ReturnType<typeof createServiceAuth>;
  credentials: ReturnType<typeof createLocalLogin>['credentials'];
  advanceReleases: () => Promise<void>;
} {
  const { login, credentials } = createLocalLogin(starterScope.tenantId);
  const policy = process.env.SAPLINGS_CONFIG_REVIEW;
  if (policy && policy !== 'operator' && policy !== 'distinct-reviewer')
    throw new Error('Invalid SAPLINGS_CONFIG_REVIEW');
  const routes = serviceRoutes({
    store,
    login,
    secret: randomBytes(32).toString('hex'),
    scope: starterScope,
    reviewPolicy: policy as ReviewPolicy | undefined,
    rateState: new StoreRateState(store),
  });
  return { ...routes, credentials };
}
