import { required, type AnalyticsAdapter, type AnalyticsProperties } from './types.js';
/** Browser Mixpanel SDK instance, initialized by the host after consent. */
export interface MixpanelClient {
  track(name: string, properties?: AnalyticsProperties): unknown;
  identify(subject: string): unknown;
  reset(): unknown;
  opt_in_tracking(): unknown;
  opt_out_tracking(): unknown;
}
export function createMixpanelAdapter(client: MixpanelClient): AnalyticsAdapter {
  let consent = false;
  return {
    setConsent(value) {
      if (!value) {
        consent = false;
        client.opt_out_tracking();
        client.reset();
      } else {
        client.opt_in_tracking();
        consent = true;
      }
    },
    track(event, properties) {
      if (consent) client.track(required(event, 'event'), properties);
    },
    identify(subject) {
      if (consent) client.identify(required(subject, 'subject'));
    },
    reset() {
      client.reset();
    },
  };
}
