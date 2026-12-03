# @saplings/quality-node-diagnostics

Collect process and event-loop metrics in a Node.js service. The implementation is shared with [@saplings/observability](https://www.npmjs.com/package/@saplings/observability), which also provides correlated JSON logs and OpenTelemetry helpers.

## Install

```bash
npm install @saplings/quality-node-diagnostics
```

## Quick start

```ts
import { createNodeDiagnostics } from '@saplings/quality-node-diagnostics';

const diagnostics = createNodeDiagnostics();
try {
  console.log(diagnostics.snapshot());
} finally {
  diagnostics.close();
}
```

## API and integration

- `createNodeDiagnostics()` starts a performance histogram. `snapshot()` reports memory, CPU, uptime, and event-loop latency in documented units.
- Create a collector at service startup and close it at shutdown. CPU usage reflects the interval since the last snapshot.
- Restrict access if you expose snapshots through an HTTP endpoint.

Read the [integration guide](https://github.com/snrakshith/saplings/blob/main/docs/BACKEND_QUALITY.md) for configuration and operational details.

## Use process snapshots during incidents

1. Create one collector per Node process and sample at a controlled interval. Compare CPU usage over equivalent intervals and correlate event-loop latency with traffic and resource pressure.
2. Expose diagnostics only to authorized operators or a private monitoring network. Do not infer application health solely from a single process snapshot.
3. Close the histogram on shutdown and test repeated sampling and cleanup. Use observability for correlated application logs, metrics and traces.
