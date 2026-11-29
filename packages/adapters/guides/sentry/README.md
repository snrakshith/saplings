# Sentry adapter

Forward selected errors through an application-initialized Sentry client. This bridge does not initialize the SDK or send data until called.

```bash
npm install @saplings/adapters @sentry/node
# Browser applications may instead use @sentry/react.
```

```ts
import * as Sentry from '@sentry/node';
import { createSentryReporter } from '@saplings/adapters/observability/sentry';
Sentry.init({ dsn: process.env.SENTRY_DSN, tracesSampleRate: 0.05 });
const reporter = createSentryReporter(Sentry, { enabled: Boolean(process.env.SENTRY_DSN) });
try { await runTask(); } catch (error) { reporter.captureException(error); }
```

The host owns consent, data scrubbing, sampling and shutdown. Use `enabled: false` or `shouldCapture` to prevent unwanted reports; do not put secrets or sensitive user data in errors.
