import { context, propagation, ROOT_CONTEXT } from '@opentelemetry/api';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-proto';
import { BatchLogRecordProcessor, LoggerProvider } from '@opentelemetry/sdk-logs';
import { resourceFromAttributes } from '@opentelemetry/resources';
import {
  createObservability,
  createNodeDiagnostics,
  createHttpInstrumentation,
  createRequestContext,
  type LogEvent,
} from '@saplings/observability';
import type { RequestHandler } from 'express';

export type StarterTelemetry = {
  log(event: LogEvent): Promise<void>;
  diagnostics: ReturnType<typeof createNodeDiagnostics>;
  http: RequestHandler;
  producerTrace(): string | undefined;
  report<T>(traceparent: string | undefined, work: () => Promise<T>): Promise<T>;
  close(): Promise<void>;
};

export function startTelemetry(component: 'api' | 'worker'): StarterTelemetry {
  const serviceName = 'saplings-starter-' + component;
  const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
  let sdk: NodeSDK | undefined;
  let logger: LoggerProvider | undefined;
  if (endpoint) {
    const url = URL.parse(endpoint);
    if (
      !url ||
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw new Error('OTEL_EXPORTER_OTLP_ENDPOINT must be an HTTP or HTTPS endpoint.');
    const resource = resourceFromAttributes({
      'service.name': serviceName,
      'deployment.environment.name':
        process.env.SAPLINGS_DEPLOYMENT_ENVIRONMENT ?? process.env.NODE_ENV ?? 'development',
    });
    process.env.OTEL_EXPORTER_OTLP_PROTOCOL ??= 'http/protobuf';
    process.env.OTEL_METRIC_EXPORT_INTERVAL ??= '5000';
    sdk = new NodeSDK({ resource, logRecordProcessors: [] });
    sdk.start();
    logger = new LoggerProvider({
      resource,
      processors: [
        new BatchLogRecordProcessor({
          exporter: new OTLPLogExporter(),
          scheduledDelayMillis: 1000,
        }),
      ],
    });
  }

  const otelLogger = logger?.getLogger('saplings.starter');
  const telemetry = createObservability({
    serviceName,
    write(line) {
      process.stdout.write(line);
      if (!otelLogger) return;
      const event = JSON.parse(line) as {
        event: string;
        level: 'info' | 'error' | 'warn' | 'debug';
      };
      otelLogger.emit({
        body: line.trim(),
        severityNumber: { debug: 5, info: 9, warn: 13, error: 17 }[event.level] as 5 | 9 | 13 | 17,
        severityText: event.level.toUpperCase(),
        attributes: { 'event.name': event.event },
        context: context.active(),
      });
    },
  });
  const jobs = telemetry.meter.createCounter('starter.worker.jobs');
  const diagnostics = createNodeDiagnostics();
  const heap = telemetry.meter.createObservableGauge('starter.process.heap', { unit: 'By' });
  heap.addCallback((sample) => sample.observe(diagnostics.snapshot().heapUsedMb * 1048576));

  const requestContext = createRequestContext<{ requestId: string }>();
  const instrument = createHttpInstrumentation<Parameters<RequestHandler>[0]>({
    telemetry,
    metricPrefix: 'starter.http',
    logEvent: 'starter.http.completed',
    excludeRoutes: ['/metrics', '/health', '/ready'],
    route: (req) => (typeof req.route?.path === 'string' ? req.route.path : undefined),
  });
  const http: RequestHandler = (req, res, next) =>
    instrument(req, res, () =>
      requestContext.run({ requestId: String(res.getHeader('X-Request-ID') ?? '') }, next),
    );

  return {
    log(event) {
      const requestId = requestContext.get()?.requestId;
      return telemetry.log({
        ...event,
        fields: { ...event.fields, ...(requestId ? { request_id: requestId } : {}) },
      });
    },
    diagnostics,
    http,
    producerTrace() {
      const carrier: Record<string, string> = {};
      propagation.inject(context.active(), carrier);
      return carrier.traceparent;
    },
    async report<T>(traceparent: string | undefined, work: () => Promise<T>) {
      const parent = traceparent
        ? propagation.extract(ROOT_CONTEXT, { traceparent })
        : ROOT_CONTEXT;
      return context.with(parent, () =>
        telemetry.withSpan('starter.report', async () => {
          try {
            const result = await work();
            jobs.add(1, { outcome: 'completed' });
            await telemetry.log({ level: 'info', event: 'starter.report.completed' });
            return result;
          } catch (error) {
            jobs.add(1, { outcome: 'failed' });
            await telemetry.log({ level: 'error', event: 'starter.report.failed' });
            throw error;
          }
        }),
      );
    },
    async close() {
      diagnostics.close();
      await Promise.allSettled([sdk?.shutdown(), logger?.shutdown()]);
    },
  };
}
