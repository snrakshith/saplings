import { required, type AnalyticsAdapter, type AnalyticsProperties } from './types.js';
/** Browser PostHog SDK instance, initialized by the host after consent. */
export interface PostHogClient {
  capture(name: string, properties?: AnalyticsProperties): unknown;
  identify(subject: string): unknown;
  reset(): unknown;
  opt_in_capturing(): unknown;
  opt_out_capturing(): unknown;
}
export function createPostHogAdapter(client: PostHogClient): AnalyticsAdapter {
  let consent = false;
  return {
    setConsent(value) {
      if (!value) {
        consent = false;
        client.opt_out_capturing();
        client.reset();
      } else {
        client.opt_in_capturing();
        consent = true;
      }
    },
    track(event, properties) {
      if (consent) client.capture(required(event, 'event'), properties);
    },
    identify(subject) {
      if (consent) client.identify(required(subject, 'subject'));
    },
    reset() {
      client.reset();
    },
  };
}
