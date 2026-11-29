# @saplings/adapter-sentry

An optional bridge for forwarding application errors to an initialized Sentry SDK. The application owns SDK initialization, consent, sampling, redaction and shutdown. This package does not transmit telemetry until its reporter is called.

## Install

```bash
npm install @saplings/adapter-sentry @sentry/node
# For browser applications, install @sentry/react instead.
```

## Usage

```ts
import * as Sentry from '@sentry/node';
import { createSentryReporter } from '@saplings/adapter-sentry';

Sentry.init({ dsn: process.env.SENTRY_DSN, tracesSampleRate: 0.05 });
const reporter = createSentryReporter(Sentry, { enabled: Boolean(process.env.SENTRY_DSN) });
try {
  await runTask();
} catch (error) {
  reporter.captureException(error);
}
```

Pass the reporter to an application's error boundary or error handler. `enabled: false` disables capture; `shouldCapture(error)` may exclude known errors. Configure `beforeSend` and data-scrubbing on the Sentry SDK, keep credentials out of exceptions, and obtain any required user consent. This adapter does not initialize Sentry or manage its lifecycle.
