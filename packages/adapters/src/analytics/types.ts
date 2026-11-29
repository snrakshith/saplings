export type AnalyticsProperties = Readonly<Record<string, string | number | boolean | null>>;
export interface AnalyticsAdapter {
  setConsent(consent: boolean): void;
  track(event: string, properties?: AnalyticsProperties): void;
  identify(subject: string): void;
  reset(): void;
}
export function required(value: string, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 200)
    throw new Error(`Invalid ${label}`);
  return value;
}
