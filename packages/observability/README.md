# @saplings/observability

Reusable backend observability for Node.js services. Write structured JSON logs, correlate them with OpenTelemetry spans, record metrics with an OpenTelemetry meter, and measure the health of a Node.js process.

## Install

Use Node.js 22 or later. This package ships ESM and TypeScript declarations.

```bash
npm install @saplings/observability
```

## Instrument application work

```ts
import { createObservability } from '@saplings/observability';

const telemetry = createObservability({ serviceName: 'orders' });
const processed = telemetry.meter.createCounter('orders.processed');

await telemetry.withSpan('orders.process', async (span) => {
  span.setAttribute('orders.source', 'batch');
  processed.add(1, { source: 'batch' });
  await telemetry.log({
    level: 'info',
    event: 'orders.processed',
    fields: { source: 'batch' },
  });
});
```

Logs go to stdout by default and include `trace_id` and `span_id` when a valid span is active. The default level is `info`. Pass `write` to use another sink or `redactKeys` to add service-specific sensitive keys. The logger redacts common credential fields recursively, including headers such as `Authorization` and `Cookie`. Pass only approved structured fields and keep sensitive values out of event names and trace attributes.

## Export traces and metrics

Initialize an OpenTelemetry provider in the host service before loading the application. Use Node.js 22.15 or later for this OpenTelemetry SDK setup. Install the Node SDK and HTTP instrumentation.

```bash
npm install @opentelemetry/api@^1.10.0 @opentelemetry/sdk-node@0.301.2 @opentelemetry/instrumentation-http@0.301.2
```

Save this as `instrumentation.mjs`.

```js
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { NodeSDK } from '@opentelemetry/sdk-node';

export const sdk = new NodeSDK({ instrumentations: [new HttpInstrumentation()] });
sdk.start();
```

Point the service at an OpenTelemetry Collector and preload the instrumentation.

```bash
OTEL_SERVICE_NAME=orders \
OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318 \
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf \
OTEL_TRACES_EXPORTER=otlp \
OTEL_METRICS_EXPORTER=otlp \
OTEL_LOGS_EXPORTER=none \
OTEL_SEMCONV_STABILITY_OPT_IN=http \
node --import ./instrumentation.mjs server.mjs
```

Configure the collector to receive OTLP over HTTP. The HTTP instrumentation creates request spans and propagates trace context. Use stable operation names and bounded metric attributes such as a route template or operation type. Flush pending exports with `await sdk.shutdown()` during the application's shutdown sequence. Collect JSON stdout through your platform's log pipeline. Until a provider is registered, OpenTelemetry spans and metrics use its no-op defaults.

## API

| Entry point | Use |
| --- | --- |
| `createLogger(options)` | Returns an async `log(event)` function when you need structured logs alone. |
| `createObservability(options)` | Returns `log`, `tracer`, `meter`, and `withSpan`. |
| `withSpan(name, work, options?)` | Runs an async or synchronous operation in an active span, closes it on completion, and propagates the original error. |
| `createNodeDiagnostics()` | Starts collection of memory, CPU usage, uptime, and event-loop delay. Call `snapshot()` to sample and `close()` to stop. |
| `new RequestMetrics()` | Keeps local request totals, 5xx totals, mean duration in milliseconds, and availability. Use `observe(status, durationMs)` and `snapshot()`. |

For Saplings SDK logging, pass the telemetry object as `providers.telemetry` when you call `createSapling`. Use `createNodeDiagnostics` and `RequestMetrics` for health snapshots or tests. Aggregating metrics across processes requires the configured OpenTelemetry provider and collector.

## Read a process snapshot

```ts
import { createNodeDiagnostics, RequestMetrics } from '@saplings/observability';

const diagnostics = createNodeDiagnostics();
const requests = new RequestMetrics();

try {
  requests.observe(200, 15);
  requests.observe(503, 25);
  console.log({ process: diagnostics.snapshot(), requests: requests.snapshot() });
} finally {
  diagnostics.close();
}
```

## Instrument HTTP requests

The Node HTTP integration works with Express and compatible middleware frameworks without requiring Express as a package dependency. Mount it before application routes and provide a bounded route **template**, never a raw URL, user ID or tenant ID.

```ts
import express from 'express';
import { createHttpInstrumentation, createObservability } from '@saplings/observability';

const app = express();
const telemetry = createObservability({ serviceName: 'orders' });
const instrument = createHttpInstrumentation<express.Request>({
  telemetry,
  route: (request) => typeof request.route?.path === 'string' ? request.route.path : undefined,
  excludeRoutes: ['/health', '/ready'],
});
app.use((request, response, next) => instrument(request, response, next));
```

The integration records a request counter and duration histogram, emits a completion log and closes the server span when the response closes. Unmatched routes use a fixed `unmatched` label. Untrusted HTTP methods are grouped as `_OTHER`. Set `metricPrefix` and `logEvent` to match an existing metric contract. Incoming trace headers are ignored by default; `trustIncomingTrace` should only be enabled when a trusted ingress sanitizes them. Do not enable this middleware together with automatic HTTP instrumentation for the same requests unless duplicate spans are intentional. Configure an OpenTelemetry provider and exporter as shown above.

For a local collector and dashboards, see the repository's `examples/observability` directory. Production authentication, retention, alerting and SLOs must be configured for the deployment.

## Request context

Use `createRequestContext` to keep application-owned correlation metadata across asynchronous work. It creates an isolated `AsyncLocalStorage` container; it is not an authentication or authorization source. The Starter associates its generated request ID with request-scoped logs.

```ts
import { createRequestContext } from '@saplings/observability';
const context = createRequestContext<{ requestId: string }>();
await context.run({ requestId: 'request-123' }, async () => {
  await processOrder();
  console.log(context.get()?.requestId);
});
```

## Instrument an API and its worker

1. Create one telemetry instance per service and give API and worker distinct service names. Wrap meaningful work in spans and record bounded-cardinality attributes, counters and structured events.
2. Propagate trusted trace context between producers and workers; keep tenant identifiers and user input out of metric labels where possible. Redaction is a safeguard, not permission to log credentials.
3. Send OTLP to a private collector and close telemetry resources on graceful shutdown. Restrict metrics and diagnostics endpoints.
4. Use the [Starter observability overlay](https://github.com/snrakshith/saplings/blob/main/starter/README.md#try-local-providers-and-observability) to correlate a queued job with API logs, worker spans and metrics; verify that secret fields are absent.

## Native local telemetry

Import createLocalTelemetry from @saplings/observability/native to avoid Node-only imports. Supply a bounded event catalog; record only approved event names. Counters are in memory and disabled by default. Revoking consent clears them. No identifiers, payloads or network export are accepted by this primitive.
