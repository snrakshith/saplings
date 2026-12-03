# @saplings/frontend-quality

Register browser and bundle suites for React web projects using Playwright, axe, and quality profiles.

## Install

```bash
npm install --save-dev @saplings/frontend-quality @saplings/quality-core
```

## Quick start

```ts
import { registerFrontend } from '@saplings/frontend-quality/register';
import { QualityOrchestrator } from '@saplings/quality-core';

const runner = new QualityOrchestrator();
registerFrontend(runner);
console.log(runner.list());
```

## API and integration

- Provide `frontend.baseUrl` and `frontend.routes` in your quality config. Start the web app before running browser suites.
- Install Chromium with `npm exec playwright@1.56.1 -- install chromium`. Install Firefox or WebKit when your profile selects them.
- `/browser` and `/react` provide instrumentation entry points. Keep runner code in Node. Review baseline changes before committing them.

Read the [integration guide](https://github.com/snrakshith/saplings/blob/main/docs/quality/frontend/GETTING_STARTED.md) for configuration and operational details.

## Add browser checks to CI

1. Select routes and browsers from your actual application; start the app before running the suite. Install the Playwright browser matching the runner dependency rather than assuming a globally installed binary works.
2. Start with rendering and accessibility, then establish performance or bundle baselines under comparable conditions. Review screenshot and baseline updates instead of automatically accepting them.
3. Separate browser instrumentation from the Node runner and use synthetic authenticated fixtures. Do not capture real customer sessions in CI.
4. Verify keyboard access, failed navigation, authentication redirects, mobile viewport behavior and explicit failure/skipped reports.
