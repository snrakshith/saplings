/** Minimal interface implemented by @sentry/node and @sentry/react. */
export interface SentryClient {
  captureException(error: unknown): unknown;
}
export interface SentryReporterOptions {
  enabled?: boolean;
  /** Application-owned filter; return false to suppress an event. */
  shouldCapture?: (error: unknown) => boolean;
}
/** Create an opt-in reporter using the application's initialized Sentry client. */
export function createSentryReporter(client: SentryClient, options: SentryReporterOptions = {}) {
  if (typeof client?.captureException !== 'function')
    throw new Error('A Sentry captureException client is required');
  return {
    captureException(error: unknown): void {
      if (options.enabled === false || options.shouldCapture?.(error) === false) return;
      client.captureException(error);
    },
  };
}
