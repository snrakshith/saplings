import { createHttpInstrumentation, createObservability } from '@saplings/observability';
import type { Request, RequestHandler } from 'express';
import type { LiveProvisioning } from './projects/provisioning/live.js';
import type { ScmProvider } from './projects/provisioning/github.js';
import type { TenantRuntimeProvider } from './runtime-tenant.js';

const newTelemetry = () =>
  createObservability({
    serviceName: 'saplings-console',
    write: (line) => {
      process.stdout.write(line);
    },
  });
const telemetry = newTelemetry();
const routes = new Set([
  '/session',
  '/auth/login',
  '/auth/callback',
  '/auth/logout',
  '/auth/status',
  '/console-audit',
  '/projects',
  '/project-provisioning/options',
  '/project-provisioning/preview',
  '/project-provisioning/mock-pipeline',
  '/project-provisioning/operations',
  '/project-provisioning/operations/:id/advance',
  '/project-provisioning/operations/:id/ci-evidence',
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

/** Register observable gauges against the existing OpenTelemetry meter.
 * Values reflect persisted bounded operation history, not process-local increments.
 * Callback removal precedes DB close and avoids retaining the store after shutdown.
 */
type ProvisioningMetricSource = Pick<LiveProvisioning, 'metricSnapshot'>;
type AlertKind =
  'queue_stale' | 'reconciliation_required' | 'governance_uncertain' | 'storage_unavailable';
function alertStates(sample: ReturnType<LiveProvisioning['metricSnapshot']>) {
  return {
    queue_stale: sample.oldestQueuedAgeMs > 300000,
    reconciliation_required: sample.counts.reconciliation_required > 0,
    governance_uncertain: sample.activeGovernanceFailures > 0,
    storage_unavailable: false,
  };
}
/** Deliver only transitions through the existing structured logger; exporter alerts use gauges.
 * Never include identifiers or provider errors. A failed read is a separate alert, not a clear.
 */
export function provisioningAlertMonitor(
  live: ProvisioningMetricSource,
  mock: ProvisioningMetricSource,
  log = telemetry.log,
) {
  const previous = new Map<string, boolean>();
  let active: Promise<void> | undefined;
  async function poll() {
    for (const [mode, engine] of [
      ['live', live],
      ['mock', mock],
    ] as const) {
      let states: Partial<Record<AlertKind, boolean>>;
      try {
        states = alertStates(engine.metricSnapshot());
      } catch {
        states = { storage_unavailable: true };
      }
      for (const [kind, firing] of Object.entries(states)) {
        const key = mode + ':' + kind,
          prior = previous.get(key) ?? false;
        if (prior === firing) continue;
        previous.set(key, firing);
        await log({
          level: firing ? 'warn' : 'info',
          event: 'console.provisioning.alert',
          fields: { mode, kind, status: firing ? 'firing' : 'resolved' },
        });
      }
    }
  }
  return {
    check() {
      if (!active)
        active = poll().finally(() => {
          active = undefined;
        });
      return active;
    },
    async drain() {
      await active;
    },
  };
}
export function registerProvisioningMetrics(
  live: ProvisioningMetricSource,
  mock: ProvisioningMetricSource,
) {
  // Acquire instruments after the native SDK starts (also supports isolated test exporters).
  const telemetry = newTelemetry();
  const gauge = telemetry.meter.createObservableGauge('console.provisioning.operations', {
    description: 'Persisted operations by state',
  });
  const age = telemetry.meter.createObservableGauge('console.provisioning.queue.oldest_age', {
    unit: 'ms',
  });
  const attempts = telemetry.meter.createObservableGauge('console.provisioning.retained_attempts', {
    description: 'Retry and uncertain attempt counts in retained history',
  });
  const alerts = telemetry.meter.createObservableGauge('console.provisioning.alert.active', {
    description: 'Active provisioning alerts (0 or 1)',
  });
  const collect = (
    observe: (instrument: typeof gauge, value: number, labels: Record<string, string>) => void,
  ) => {
    for (const [mode, engine] of [
      ['live', live],
      ['mock', mock],
    ] as const) {
      let sample: ReturnType<LiveProvisioning['metricSnapshot']>;
      try {
        sample = engine.metricSnapshot();
      } catch {
        observe(alerts, 1, { mode, kind: 'storage_unavailable' });
        continue;
      }
      for (const [kind, firing] of Object.entries(alertStates(sample)))
        observe(alerts, firing ? 1 : 0, { mode, kind });
      for (const [state, count] of Object.entries(sample.counts))
        observe(gauge, count, { mode, state });
      observe(age, sample.oldestQueuedAgeMs, { mode });
      for (const [kind, value] of [
        ['retry', sample.retries],
        ['uncertain', sample.uncertainAttempts],
        ['governance_uncertain', sample.policyFailures],
      ] as const)
        observe(attempts, value, { mode, kind });
    }
  };
  const callback: Parameters<typeof telemetry.meter.addBatchObservableCallback>[0] = (result) => {
    // An unavailable DB is not a zero-count success signal.
    try {
      collect((instrument, value, labels) => result.observe(instrument, value, labels));
    } catch {
      void telemetry.log({ level: 'warn', event: 'console.provisioning.metrics.unavailable' });
    }
  };
  telemetry.meter.addBatchObservableCallback(callback, [gauge, age, attempts, alerts]);
  return () =>
    telemetry.meter.removeBatchObservableCallback(callback, [gauge, age, attempts, alerts]);
}

/** Fixed operation and mode labels; no payloads, repository names or credentials in spans. */
export function traceScmProvider(
  provider: ScmProvider,
  mode: 'live' | 'mock',
  log = telemetry.log,
): ScmProvider {
  const telemetry = newTelemetry();
  const provisioningCalls = telemetry.meter.createCounter('console.provisioning.provider.calls');
  const provisioningLatency = telemetry.meter.createHistogram(
    'console.provisioning.provider.duration',
    { unit: 'ms' },
  );
  const run = <T>(name: string, work: () => Promise<T>) =>
    telemetry.withSpan('console.project-provisioning.' + name, async (span) => {
      span.setAttribute('provider.mode', mode);
      const start = Date.now();
      let outcome = 'succeeded';
      try {
        return await work();
      } catch (error) {
        outcome = 'failed';
        await log({
          level: 'warn',
          event: 'console.provisioning.provider.failed',
          fields: { mode, operation: name },
        });
        throw error;
      } finally {
        const attributes = { mode, operation: name, outcome };
        provisioningCalls.add(1, attributes);
        provisioningLatency.record(Date.now() - start, attributes);
      }
    });
  return {
    ...(provider.qualificationBlockers && {
      qualificationBlockers: provider.qualificationBlockers.bind(provider),
    }),
    ...(provider.sourceBlockers && { sourceBlockers: provider.sourceBlockers.bind(provider) }),
    ...(provider.repositoryEvidence && {
      repositoryEvidence: (...args: Parameters<NonNullable<ScmProvider['repositoryEvidence']>>) =>
        run('repository-evidence', () => provider.repositoryEvidence!(...args)),
    }),
    create: (...args) => run('create', () => provider.create(...args)),
    publish: (...args) => run('publish', () => provider.publish(...args)),
    verify: (...args) => run('verify', () => provider.verify(...args)),
    govern: (...args) => run('govern', () => provider.govern(...args)),
    verifyPolicy: (...args) => run('verify-policy', () => provider.verifyPolicy(...args)),
    ...(provider.readiness && {
      readiness: (...args: Parameters<NonNullable<ScmProvider['readiness']>>) =>
        run('readiness', () => provider.readiness!(...args)),
    }),
    ...(provider.availability && {
      availability: (...args: Parameters<NonNullable<ScmProvider['availability']>>) =>
        run('availability', () => provider.availability!(...args)),
    }),
    ...(provider.inspect && {
      inspect: (...args: Parameters<NonNullable<ScmProvider['inspect']>>) =>
        run('inspect', () => provider.inspect!(...args)),
    }),
    ...(provider.ciEvidence && {
      ciEvidence: (...args: Parameters<NonNullable<ScmProvider['ciEvidence']>>) =>
        run('ci-evidence', () => provider.ciEvidence!(...args)),
    }),
  };
}
