# @saplings/quality-core

Validate quality configuration, register suite runners, and write execution reports from Node.js or CI.

## Install

```bash
npm install --save-dev @saplings/quality-core
```

## Quick start

```ts
import { QualityOrchestrator, defineQualityConfig, result } from '@saplings/quality-core';

const config = defineQualityConfig({
  name: 'demo',
  environment: 'local',
  frontend: { baseUrl: 'http://127.0.0.1:5173', routes: ['/'] },
});
const orchestrator = new QualityOrchestrator();
orchestrator.register('frontend:rendering', async () =>
  result('frontend:rendering', 'example', Date.now(), 'passed', 'Example result'),
);
const report = await orchestrator.run(config, { suites: ['frontend:rendering'] });
console.log(report.summary, report.artifacts);
```

## API and integration

- `register(id, runner)` associates a `SuiteId` with a function returning a `SuiteResult`. Replace the example runner with a measured check or register a bundled suite.
- `run(config, options?)` applies target rules, executes selected suites, and writes JSON, HTML, and JUnit reports.
- Use `loadQualityConfig(path)` to read JSON, JavaScript, or TypeScript configuration, and `dryRun: true` to preview selection.

Read the [integration guide](https://github.com/snrakshith/saplings/blob/main/docs/quality/architecture/CORE_LLD.md) for configuration and operational details.

## Create a quality execution pipeline

1. Define one config with approved targets and profile selections; register built-in or custom suite runners with stable IDs. Preview with dryRun before executing.
2. Return measured SuiteResult values from each runner, with meaningful failure and skip reasons. Do not mark a placeholder runner as a passed real check.
3. Store reports in CI artifacts and fail a required profile if a required suite was skipped or failed. Compare results only under equivalent target and environment conditions.

## Hands-on tutorials

- [Quality CI tutorial](https://snrakshith.github.io/saplings/guides/quality-ci/)
