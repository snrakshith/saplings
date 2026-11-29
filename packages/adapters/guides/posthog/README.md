# PostHog adapter

The PostHog browser adapter starts disabled and forwards explicit events only after consent. Your application owns initialization, consent storage and provider settings.

```bash
npm install @saplings/adapters posthog-js
```

```ts
import posthog from 'posthog-js';
import { createPostHogAdapter } from '@saplings/adapters/analytics/posthog';
// Run only after consent and replace the host with your PostHog project's host.
posthog.init('project-key', { api_host: 'https://us.i.posthog.com', autocapture: false, capture_pageview: false, disable_session_recording: true });
const analytics = createPostHogAdapter(posthog);
analytics.setConsent(true);
analytics.track('project_created', { source: 'dashboard' });
analytics.setConsent(false);
```

The adapter exposes `identify`, `track`, `reset`, and `setConsent`. It does not forward Miner events or supply feature-flag, replay, or guaranteed-delivery integrations. Review and limit all event properties.
