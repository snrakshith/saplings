export type { AnalyticsProperties, AnalyticsAdapter } from '@saplings/types/adapters';

export function required(value: string, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 200)
    throw new Error(`Invalid ${label}`);
  return value;
}
