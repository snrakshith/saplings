import type { TelemetryAdapter } from '@saplings/sdk';
import { createHttp, credential, type HttpOptions } from '../internal/http.js';

const sites = {
  us1: 'datadoghq.com',
  us3: 'us3.datadoghq.com',
  us5: 'us5.datadoghq.com',
  eu1: 'datadoghq.eu',
  ap1: 'ap1.datadoghq.com',
  ap2: 'ap2.datadoghq.com',
} as const;
/** Opt-in bounded log sink; use the existing OpenTelemetry stack for traces and metrics. */
export function createDatadogLogAdapter(
  options: HttpOptions & {
    site: keyof typeof sites;
    service: string;
    apiKey: () => string | Promise<string>;
    /** Explicit allowlist of non-sensitive event names. Fields are never forwarded. */
    events: readonly string[];
  },
): TelemetryAdapter {
  if (
    !Object.hasOwn(sites, options.site) ||
    !/^[A-Za-z0-9_.-]{1,100}$/.test(options.service) ||
    !options.events.length ||
    options.events.some((event) => !/^[A-Za-z0-9_.-]{1,128}$/.test(event))
  )
    throw new Error('Invalid Datadog configuration');
  const endpoint = 'https://http-intake.logs.' + sites[options.site] + '/api/v2/logs';
  const events = new Set(options.events);
  const service = options.service;
  const request = createHttp(options);
  return {
    async log(event) {
      if (!events.has(event.event)) return;
      const response = await request(endpoint, {
        method: 'POST',
        headers: {
          'DD-API-KEY': credential(await options.apiKey()),
          'content-type': 'application/json',
        },
        body: JSON.stringify([
          { service, message: event.event, status: event.level, timestamp: Date.parse(event.at) },
        ]),
      });
      await response.body?.cancel().catch(() => undefined);
    },
  };
}
