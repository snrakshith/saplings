# @saplings/quality

One package for typed quality contracts, suite orchestration, backend and frontend verification, browser instrumentation, and Node process diagnostics. All 32 registered quality suite IDs remain available.

## Install

```bash
pnpm add @saplings/quality
```

Use a development dependency for tools-only projects. Applications using runtime instrumentation should declare the package as a runtime dependency.

## Module entry points

| Import | Runtime | Responsibility |
| --- | --- | --- |
| `@saplings/quality` | Browser and Node | Typed configuration, evidence, suite IDs and report contracts |
| `@saplings/quality/core` | Node | Configuration validation, target safeguards, orchestration and reporting |
| `@saplings/quality/backend` | Node | Backend registration, HTTP and infrastructure suites, legacy suite runner |
| `@saplings/quality/frontend` | Node | Frontend registration, Playwright, accessibility, visual and bundle checks |
| `@saplings/quality/browser` | Browser | Web Vitals, error capture, consent-aware delivery |
| `@saplings/quality/react` | Browser | React Profiler instrumentation (React peer) |
| `@saplings/quality/node-diagnostics` | Node | Process diagnostics using the shared observability implementation |

The root has no Node engine dependencies at import time. Node-only entry points have an explicit Node export condition; browser builds must use the root, browser or React entry points. There are no legacy workspace aliases.

## Run quality suites

```ts
import { defineQualityConfig } from '@saplings/quality';
import { QualityOrchestrator } from '@saplings/quality/core';
import { registerBackend } from '@saplings/quality/backend';
import { registerFrontend } from '@saplings/quality/frontend';

const config = defineQualityConfig({
  name: 'demo',
  environment: 'local',
  frontend: { baseUrl: 'http://127.0.0.1:5173', routes: ['/'] },
});
const runner = new QualityOrchestrator();
registerBackend(runner);
registerFrontend(runner);
const report = await runner.run(config, { dryRun: true });
console.log(report.summary);
```

Install the relevant browser binaries and external engine tools when executing the corresponding suites. Do not treat a dry run or skipped suite as live evidence. Use approved targets and explicit profiles; keep destructive tests out of production.

## Collect runtime evidence

```ts
import { startFrontendObservability } from '@saplings/quality/browser';

const stop = startFrontendObservability({
  sampleRate: 0.1,
  shouldCollect: () => hasAnalyticsConsent(),
});
// Call stop() at application disposal.
```

Use `SaplingProfiler` from `@saplings/quality/react` with React. Node services can import `createNodeDiagnostics` from `@saplings/quality/node-diagnostics`, sample with `snapshot()` and close with `close()`. Redact telemetry and restrict diagnostics endpoints to authorized operators.

## Module documentation

- [Contracts](./docs/contracts/README.md)
- [Orchestration](./docs/core/README.md)
- [Backend verification](./docs/backend/README.md)
- [Frontend verification](./docs/frontend/README.md)
- [Browser instrumentation](./docs/browser/README.md)
- [Node diagnostics](./docs/node-diagnostics/README.md)

The package includes original backend engine assets, examples, Docker and Helm resources, and each former module's changelog. Use the CLI's `sapling quality` commands for scripted execution.
