import { NodeSDK } from '@opentelemetry/sdk-node';
import { context } from '@opentelemetry/api';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-proto';
import { BatchLogRecordProcessor, LoggerProvider } from '@opentelemetry/sdk-logs';
import { createObservability } from '@saplings/observability';

export function startProjectTelemetry(component, env = process.env) {
  if (!['api', 'worker'].includes(component)) throw new Error('Unknown telemetry component');
  const endpoint = new URL(env.OTEL_EXPORTER_OTLP_ENDPOINT ?? '');
  if (
    !['http:', 'https:'].includes(endpoint.protocol) ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash
  )
    throw new Error('Trusted OTLP collector endpoint required');
  const serviceName = 'project-' + component;
  process.env.OTEL_EXPORTER_OTLP_PROTOCOL ??= 'http/protobuf';
  const resource = resourceFromAttributes({
    'service.name': serviceName,
    'deployment.environment.name': 'production',
  });
  const sdk = new NodeSDK({ resource, logRecordProcessors: [] });
  sdk.start();
  const logs = new LoggerProvider({
    resource,
    processors: [new BatchLogRecordProcessor({ exporter: new OTLPLogExporter() })],
  });
  const logger = logs.getLogger('saplings.project');
  const telemetry = createObservability({
    serviceName,
    write(line) {
      process.stdout.write(line);
      const event = JSON.parse(line);
      logger.emit({
        body: line.trim(),
        severityNumber: { debug: 5, info: 9, warn: 13, error: 17 }[event.level],
        severityText: event.level.toUpperCase(),
        attributes: { 'event.name': event.event },
        context: context.active(),
      });
    },
  });
  return {
    telemetry,
    async close() {
      await Promise.allSettled([sdk.shutdown(), logs.shutdown()]);
    },
  };
}
