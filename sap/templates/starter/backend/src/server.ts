import express from 'express';
import type { Request, Response } from 'express';
import { instrumentRequest } from '@saplings/middleware';
import { createIdentityHttpHandler } from '@saplings/sdk/kingsman';
import { InMemoryStore, StoreRateState } from '@saplings/sdk';

import { activityRoutes } from './features/activity.js';
import { categoryRoutes } from './features/category.js';
import { sandboxRoutes } from './features/sandbox-routes.js';
import { sandboxEnabled } from './services/sandbox.js';
import { machineRoutes } from './features/machine-routes.js';
import { machineApiEnabled } from './features/category-definition.js';
import { tenant } from './config/project.js';
import { workspaceProfileRoutes } from './features/workspace-profile.js';
import { requestPolicy } from './http/request-policy.js';
import { openCatalogGateway } from './platform/harbor.js';
import { runtimeInspectionRoutes } from './deployment/runtime-inspection.js';
import { catalogResult } from './starter/catalog-page.js';
import { internalCatalogPath, sdkCatalogPath } from './config/harbor.js';
import { jobRoutes } from './deployment/job-routes.js';
import { cashfreeRoutes, providerRoutes } from './deployment/providers/routes.js';
import { startTelemetry, type StarterTelemetry } from './deployment/telemetry.js';
import { openDurableRuntime } from './deployment/runtime.js';
import { durableSettings, starterProfile } from './deployment/settings.js';
import { localServices, serviceErrors, serviceRoutes } from './services/routes.js';
import { configuredConsoleAI } from './services/console-ai.js';
import { operationRoutes } from './services/operations-routes.js';
import { publicTenantId, starterScope } from './services/runtime.js';
import { qualityRoutes } from './starter/quality-routes.js';
import { starterRoutes } from './starter/routes.js';
import { startStarterSdk } from './starter/runtime.js';

async function main(telemetry: StarterTelemetry) {
  const profile = starterProfile();
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid PORT.');
  const settings = profile === 'durable' ? durableSettings() : undefined;
  const sandbox = sandboxEnabled(profile, settings?.environment);
  const runtime = settings && (await openDurableRuntime(settings, telemetry));
  const app = express();
  const { diagnostics } = telemetry;
  let totalRequests = 0;
  let closing = false;
  let localReleaseTimer: ReturnType<typeof setInterval> | undefined;
  let localReleaseTick: Promise<void> | undefined;
  app.disable('x-powered-by');
  const [context, browser] = requestPolicy(settings?.origin);
  app.use(
    context,
    instrumentRequest(async (req, res, next) => {
      await telemetry.http(req as Request, res as Response, next);
    }),
    browser,
  );
  app.use((req, res, next) => {
    totalRequests++;
    res.set('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'");
    if (profile === 'local') {
      if (req.method === 'OPTIONS') return res.sendStatus(204);
    }
    next();
  });

  let starter: ReturnType<typeof startStarterSdk>;
  let catalogGateway: ReturnType<typeof openCatalogGateway> | undefined;
  let credentials:
    { store: InMemoryStore; values: ReturnType<typeof localServices>['credentials'] } | undefined;
  const sdk = async () => runtime?.sdk ?? (await starter).sdk;
  const metrics = () => ({ ...diagnostics.snapshot(), totalRequests });
  if (runtime && settings) {
    const routes = serviceRoutes({
      store: runtime.store,
      login: runtime.login,
      secret: settings.visitorSecret,
      scope: { ...starterScope, environment: settings.environment },
      origin: settings.origin,
      reviewPolicy: 'distinct-reviewer',
      rateState: runtime.providers.rateState,
    });
    const issuerPath = new URL(runtime.identity.issuer).pathname;
    const oidc = createIdentityHttpHandler(runtime.identity, {
      authenticateBrowser: async (req) => routes.auth.browserSession(req),
    });
    app.use((req, res, next) => {
      if (
        (req.path === issuerPath || req.path.startsWith(issuerPath + '/')) &&
        req.get('host') === settings.origin.host
      )
        return oidc(req, res);
      next();
    });
    app.use(cashfreeRoutes(runtime, settings.origin));
    app.use(express.json({ limit: '1mb', inflate: false }));
    app.use(
      runtimeInspectionRoutes(
        { ...starterScope, environment: settings.environment },
        runtime.identity,
        async () => (await catalogGateway)?.traffic(),
        process.env.SAPLINGS_RUNTIME_INSPECTION_TOKEN,
        process.env.SAPLINGS_RUNTIME_ADMIN_TOKEN,
      ),
    );
    app.use(
      routes.router,
      operationRoutes(
        sdk,
        routes.auth,
        { ...starterScope, environment: settings.environment },
        runtime.providers.diagnostics,
        metrics,
        configuredConsoleAI(runtime.store),
        async () => runtime.governedStorage?.service,
        runtime.providers.rateState,
      ),
      jobRoutes(runtime, routes.auth, telemetry),
      providerRoutes(runtime, routes.auth),
      workspaceProfileRoutes(runtime.store, sdk, routes.auth),
      activityRoutes(sdk, routes.auth),
      categoryRoutes(sdk, routes.auth),
      sandboxRoutes(sdk, routes.auth, sandbox),
      machineRoutes(sdk, routes.auth, {
        enabled: machineApiEnabled(),
        tenantId: tenant.id,
        origin: settings.origin,
      }),
    );
    app.get(internalCatalogPath, (req, res) => {
      if (req.socket.remoteAddress !== '127.0.0.1') return res.sendStatus(404);
      res.json(runtime.sdk.featureManifest());
    });
    app.get('/api/starter/catalog-search', async (req, res) => {
      if (typeof req.query.q !== 'string' || req.query.q.length > 200)
        return res.status(400).json({ error: 'Invalid catalog query' });
      const gateway = await catalogGateway;
      if (!gateway) return res.sendStatus(503);
      return res
        .set('Cache-Control', 'no-store')
        .json(catalogResult(await gateway.read(), req.query));
    });
    app.get(sdkCatalogPath, async (_req, res) => {
      const gateway = await catalogGateway;
      if (!gateway) return res.sendStatus(503);
      const catalog = await gateway.read();
      res.set('X-Saplings-Gateway', 'harbor').json(catalog);
    });
  } else {
    const store = new InMemoryStore();
    const services = localServices(store);
    localReleaseTimer = setInterval(() => {
      if (closing || localReleaseTick || !starter) return;
      localReleaseTick = services
        .advanceReleases()
        .then(async () => {
          const local = await starter;
          await local.sdk.worker.tick([
            { tenantId: starterScope.tenantId, actorId: 'starter-worker' },
            { tenantId: publicTenantId, actorId: 'starter-worker' },
          ]);
        })
        .catch(() => {
          console.error('Local config release tick failed.');
        })
        .finally(() => {
          localReleaseTick = undefined;
        });
    }, 1000);
    localReleaseTimer.unref();
    credentials = { store, values: services.credentials };
    app.use(express.json({ limit: '1mb' }));
    app.use(
      services.router,
      operationRoutes(
        sdk,
        services.auth,
        starterScope,
        undefined,
        metrics,
        undefined,
        undefined,
        new StoreRateState(store),
      ),
      workspaceProfileRoutes(store, sdk, services.auth),
      activityRoutes(sdk, services.auth),
      categoryRoutes(sdk, services.auth),
      sandboxRoutes(sdk, services.auth, sandbox),
      machineRoutes(sdk, services.auth, { enabled: machineApiEnabled(), tenantId: tenant.id }),
      starterRoutes(() => starter),
      qualityRoutes(() => starter),
    );
  }
  app.get('/health', (_req, res) => res.json({ status: 'ok', uptime: process.uptime() }));
  app.get('/ready', async (_req, res) => {
    if (closing) return res.status(503).json({ status: 'not-ready' });
    if (runtime && !(await catalogGateway?.catch(() => undefined)))
      return res.status(503).json({ status: 'not-ready' });
    const result = await (await sdk()).readiness();
    res.status(result.status === 'ready' ? 200 : 503).json(result);
  });
  app.get('/ready/dependencies', async (_req, res) => {
    const results = await Promise.all(
      Object.entries(runtime?.providers.diagnostics ?? {}).map(async ([name, check]) => {
        try {
          await check();
          return [name, 'ok'];
        } catch {
          return [name, 'degraded'];
        }
      }),
    );
    res.json(Object.fromEntries(results));
  });
  app.get('/metrics', (_req, res) => {
    const stats = diagnostics.snapshot();
    res
      .type('text/plain; version=0.0.4')
      .send(
        [
          '# HELP sapling_http_requests_total Number of requests served',
          '# TYPE sapling_http_requests_total counter',
          `sapling_http_requests_total ${totalRequests}`,
          '# TYPE sapling_node_heap_used_bytes gauge',
          `sapling_node_heap_used_bytes ${stats.heapUsedMb * 1048576}`,
          '# TYPE sapling_node_event_loop_lag_p95_ms gauge',
          `sapling_node_event_loop_lag_p95_ms ${stats.eventLoopLagP95Ms}`,
        ].join('\n') + '\n',
      );
  });
  app.use((_req, res) => res.status(404).json({ error: 'not found' }));
  app.use(serviceErrors);

  const server = app.listen(port, profile === 'local' ? '127.0.0.1' : '0.0.0.0', () => {
    const address = server.address();
    if (!address || typeof address === 'string')
      throw new Error('Starter API requires a TCP port.');
    const local = credentials;
    if (!local) {
      catalogGateway = openCatalogGateway(address.port, telemetry);
      void catalogGateway.then(
        () => console.log('Starter API ready on port ' + address.port),
        () => {
          console.error('Could not start the Harbor catalog route.');
          void shutdown(1);
        },
      );
      return;
    }
    starter = startStarterSdk(address.port, local.store);
    void starter.then(
      () => {
        console.log('Starter API on http://127.0.0.1:' + address.port);
        for (const credential of local.values)
          console.log('Starter ' + credential.label + ' token ' + credential.token);
      },
      () => {
        console.error('Could not start the local Starter SDK.');
        void shutdown(1);
      },
    );
  });

  async function shutdown(code: number) {
    if (closing) return;
    closing = true;
    if (localReleaseTimer) clearInterval(localReleaseTimer);
    const drainMs = profile === 'local' ? 0 : Number(process.env.SHUTDOWN_DRAIN_MS ?? 10000);
    const safeDrainMs =
      Number.isFinite(drainMs) && drainMs >= 0 && drainMs <= 30000 ? drainMs : 10000;
    const timeout = setTimeout(() => process.exit(1), safeDrainMs + 15000).unref();
    try {
      await new Promise((resolve) => setTimeout(resolve, safeDrainMs));
      const closed = new Promise<void>((resolve) => server.close(() => resolve()));
      server.closeIdleConnections();
      await closed;
      await localReleaseTick;
      if (runtime) {
        const gateway = await catalogGateway?.catch(() => undefined);
        await gateway?.close();
        await runtime.close();
      } else if (code === 0 && starter) await (await starter).sdk.lifecycle.close();
    } catch {
      code = 1;
      console.error('Could not fully close the Starter runtime.');
    } finally {
      await telemetry.close();
      clearTimeout(timeout);
      process.exitCode = code;
    }
  }
  server.once('error', (error) => {
    console.error('Starter server could not listen', 'code' in error ? error.code : '');
    void shutdown(1);
  });
  process.once('SIGINT', () => void shutdown(0));
  process.once('SIGTERM', () => void shutdown(0));
}

let telemetry: StarterTelemetry | undefined;
try {
  telemetry = startTelemetry('api');
  await main(telemetry);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not start the Starter API.');
  process.exitCode = 1;
  await telemetry?.close();
}
