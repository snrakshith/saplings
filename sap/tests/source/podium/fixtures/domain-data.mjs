import { createRemoteConfig } from '../../../../packages/uikit/dist/remote-config/index.js';
import { fixtureTenant } from './faults.mjs';

/** Stable event sequence; real SDK ingestion is exercised, not a fabricated dashboard. */
export async function seedAnalytics(sdk, ctx) {
  fixtureTenant(ctx.tenantId);
  for (const [subjectId, name] of [
    ['fixture-user-1', 'signup'],
    ['fixture-user-1', 'activated'],
    ['fixture-user-2', 'signup'],
    ['fixture-user-3', 'signup'],
    ['fixture-user-3', 'activated'],
  ]) {
    await sdk.analytics.track(ctx, { subjectId, name, properties: { source: 'fixture' } });
  }
}
export function createConfigFixture(store) {
  return createRemoteConfig({
    store,
    publicTenantId: 'fixture-alpha',
    reviewPolicy: 'distinct-reviewer',
    definitions: {
      launch: {
        audience: 'signed-in',
        validate: (value) => typeof value.enabled === 'boolean' && Object.keys(value).length === 1,
      },
    },
  });
}
