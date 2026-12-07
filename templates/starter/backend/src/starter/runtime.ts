import { createSapling, type SaplingConfig, type Store } from '@saplings/sdk';

import { project, starterConfig, setup, tenant } from '../config/sapling.js';
import {
  configuredWebhookRegistry,
  localNotificationRetry,
} from '../services/notification-provider-config.js';
import { configPublicationHandler } from '../services/config-release-events.js';
import { registerStarterReports } from '../deployment/reports.js';
import { localNotifications, localOperation, localPayments } from './local-adapters.js';

export function starterRuntimeConfig(port: number, store?: Store) {
  const config = starterConfig(port);
  const services: NonNullable<SaplingConfig['services']> = config.services;
  return {
    ...config,
    providers: { store, notifications: localNotifications, payments: localPayments },
    services: {
      ...config.services,
      worker: {
        ...services.worker,
        webhookRegistry: configuredWebhookRegistry(),
        ...(store && {
          notificationRetry: localNotificationRetry(store),
          eventHandlers: {
            ...services.worker?.eventHandlers,
            'config.published': configPublicationHandler(store),
          },
        }),
      },
      providerOperations: { [setup.operations.operation]: localOperation },
    },
  };
}

export async function startStarterSdk(
  port: number,
  store: Store & Parameters<typeof registerStarterReports>[1],
) {
  const config = starterRuntimeConfig(port, store);
  const sdk = createSapling(config);
  registerStarterReports(sdk, store, 'development');
  const context = {
    tenantId: tenant.id,
    actorId: 'starter-app',
    permissions: ['flags:write'],
  };
  const { flag, enabled, rollout } = setup.flags;
  await sdk.flags.set(context, { key: flag, enabled, rollout });
  await sdk.analytics.track(context, {
    name: setup.analytics.event,
    subjectId: setup.analytics.subject,
  });
  return {
    sdk,
    apiPort: port,
    context,
    manifest: {
      kind: 'saplings.starter',
      version: 1,
      project,
      tenant,
      config: {
        kingsman: config.platforms.kingsman.config,
        harbor: config.platforms.harbor.config,
      },
      // The console discovery contract contains only editable draft fields.
      // Keep application-owned entitlement metadata in the runtime configuration.
      setup: {
        ...setup,
        billing: {
          plan: setup.billing.plan,
          currency: setup.billing.currency,
          price: setup.billing.price,
          feature: setup.billing.feature,
          metric: setup.billing.metric,
          quota: setup.billing.quota,
        },
      },
    },
  };
}

export type StarterRuntime = Awaited<ReturnType<typeof startStarterSdk>>;
