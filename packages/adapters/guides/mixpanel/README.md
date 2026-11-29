# Mixpanel adapter

The Mixpanel browser adapter forwards explicitly selected events after user consent. It does not initialize the SDK, store consent or forward Miner events automatically.

```bash
npm install @saplings/adapters mixpanel-browser
```

```ts
import mixpanel from 'mixpanel-browser';
import { createMixpanelAdapter } from '@saplings/adapters/analytics/mixpanel';
// Run only after consent; review provider defaults when upgrading.
mixpanel.init('project-token', { autocapture: false, track_pageview: false, record_sessions_percent: 0 });
const analytics = createMixpanelAdapter(mixpanel);
analytics.setConsent(true);
analytics.track('project_created', { source: 'dashboard' });
analytics.setConsent(false); // Opt out and reset on withdrawal.
```

Use `identify(subject)` and `reset()` deliberately. Never send sensitive personal data, payment information, credentials or unreviewed payloads. Configure provider retention and privacy settings in your deployment.
