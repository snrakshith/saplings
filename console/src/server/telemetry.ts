import { createHttpInstrumentation, createObservability } from '@saplings/observability';
import type { Request, RequestHandler } from 'express';
import type { TenantRuntimeProvider } from './runtime-tenant.js';

const telemetry = createObservability({
  serviceName: 'saplings-console',
  write: (line) => {
    process.stdout.write(line);
  },
});
const routes = new Set([
  '/session',
  '/auth/login',
  '/auth/callback',
  '/auth/logout',
  '/auth/status',
  '/console-audit',
  '/projects',
  '/health/live',
  '/health/ready',
  '/projects/:projectId/tenants/:tenantId/environments/:environment/runtime-tenant',
]);
export const consoleTracing: RequestHandler = createHttpInstrumentation<Request>({
  telemetry,
  metricPrefix: 'console.http',
  logEvent: 'console.http.completed',
  route: (req) =>
    typeof req.route?.path === 'string' && routes.has(req.route.path) ? req.route.path : undefined,
  trustIncomingTrace: false,
});

export function traceTenantProvider(provider: TenantRuntimeProvider): TenantRuntimeProvider {
  const run = <T>(
    operation: 'status' | 'provision' | 'transition' | 'history',
    work: () => Promise<T>,
  ) =>
    telemetry.withSpan('console.tenant-provider.' + operation, async (span) => {
      span.setAttribute('provider.mode', provider.mode === 'live' ? 'live' : 'mock');
      return work();
    });
  return {
    mode: provider.mode,
    regions: provider.regions,
    ...(provider.configured && { configured: provider.configured.bind(provider) }),
    ...(provider.offboarding && { offboarding: provider.offboarding.bind(provider) }),
    status: (...args) => run('status', () => provider.status(...args)),
    provision: (...args) => run('provision', () => provider.provision(...args)),
    transition: (...args) => run('transition', () => provider.transition(...args)),
    ...(provider.history && {
      history: (...args: Parameters<NonNullable<TenantRuntimeProvider['history']>>) =>
        run('history', () => provider.history!(...args)),
    }),
  };
}

/** Fixed provider name, never a URL, credential, scope identifier or request payload. */
export function traceServiceRequest(work: () => Promise<Response>) {
  return telemetry.withSpan('console.application-service.request', async (span) => {
    const response = await work();
    span.setAttribute('http.response.status_code', response.status);
    return response;
  });
}
