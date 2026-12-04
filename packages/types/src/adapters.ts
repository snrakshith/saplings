export type AnalyticsProperties = Readonly<Record<string, string | number | boolean | null>>;
export interface AnalyticsAdapter {
  setConsent(consent: boolean): void;
  track(event: string, properties?: AnalyticsProperties): void;
  identify(subject: string): void;
  reset(): void;
}

export interface QueueMessage {
  id: string;
  type: string;
  payload: unknown;
}
export interface QueuePublisher {
  publish(message: QueueMessage): Promise<void>;
}
