# @saplings/backend-quality

Register backend quality suites for HTTP contracts, performance, observability, and infrastructure with the quality runner.

## Install

```bash
npm install --save-dev @saplings/backend-quality @saplings/quality-core
```

## Quick start

```ts
import { registerBackend } from '@saplings/backend-quality';
import { QualityOrchestrator } from '@saplings/quality-core';

const runner = new QualityOrchestrator();
registerBackend(runner);
console.log(runner.list());
```

## API and integration

- `registerBackend(orchestrator)` attaches backend suite adapters. Run suites against the test application you configure with `QualityConfig.backend`.
- Install `@saplings/cli` for `sapling quality run`. Legacy backend configuration can use `sapling quality legacy run`.
- `@saplings/backend-quality/diagnostics` exposes `createNodeDiagnostics` for a controlled metrics endpoint. The npm package includes example runner assets. Install any native engines required by the suites you select.

Read the [integration guide](https://github.com/snrakshith/saplings/blob/main/docs/BACKEND_QUALITY.md) for configuration and operational details.

## Add backend checks to CI

1. Install the quality packages as development dependencies and register the backend suites in a Node runner or use the CLI. Configure explicit authorized HTTP targets and select a profile.
2. Start the API with deterministic test data. Set timeouts and thresholds appropriate to the environment; keep destructive or load-heavy checks out of shared production targets.
3. Publish results and examine skipped suites. Native or external engines require separate installation and configuration.
4. Verify failure reporting using a deliberately failing local contract, then run against staging with controlled load and redacted diagnostics.
