import { createLocalTelemetry } from '@saplings/observability/native';

export const telemetry = createLocalTelemetry([
  'workspace_opened',
  'screen_view',
  'save_succeeded',
  'save_failed',
] as const);
