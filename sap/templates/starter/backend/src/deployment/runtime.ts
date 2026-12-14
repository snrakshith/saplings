import { storageCursorKey } from './providers/storage-policy.js';
import { disabledDirectStorage } from './providers/storage-cutover.js';
import { openGovernedStorage } from './providers/governed-storage.js';
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { DrizzleStore } from '@saplings/adapters/database/drizzle';
import { minerNoticeHandler } from '../services/miner-notice-handler.js';
import { createSapling, defineSaplingConfig, EnvelopeCrypto } from '@saplings/sdk';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import { project, setup, tenant } from '../config/sapling.js';
import { durableRealm } from '../config/kingsman.js';
import { durableLogin } from './login.js';
import {
  configuredWebhookRegistry,
  configuredNotificationRetry,
} from '../services/notification-provider-config.js';
import { configPublicationHandler } from '../services/config-release-events.js';
import { starterScope } from '../services/runtime.js';
import { consoleDomainPolicies } from '../services/console-domain-policies.js';
import { configuredPluginCatalog } from '../services/plugin-catalog.js';
import { registerStarterReports } from './reports.js';
import { passwordHasher } from './passwords.js';
import { objectAllowed, openStarterProviders } from './providers/runtime.js';
import type { StarterTelemetry } from './telemetry.js';
import type { DurableSettings } from './settings.js';

export async function openDurableRuntime(settings: DurableSettings, telemetry?: StarterTelemetry) {
  const realm = await durableRealm(settings.origin);
  const privateKey = createPrivateKey(settings.signingKey);
  const signingKey = { privateKey, publicKey: createPublicKey(privateKey) };
  const pool = new Pool({ connectionString: settings.databaseUrl, connectionTimeoutMillis: 2500 });
  pool.on('error', () => console.error('Starter PostgreSQL connection dropped.'));
  const store = new DrizzleStore(drizzle(pool));
  let providers: Awaited<ReturnType<typeof openStarterProviders>> | undefined;
  try {
    await store.health();
    const external = await openStarterProviders(settings, store);
    providers = external;
    const governedStorage = await openGovernedStorage(store, {
      ...starterScope,
      environment: settings.environment,
    });
    if (governedStorage) {
      external.readiness['governed-storage'] = governedStorage.readiness;
      external.diagnostics['governed-storage'] = governedStorage.readiness;
    }
    const totpCrypto =
      external.encryptionKey && new EnvelopeCrypto(external.encryptionKey, 'starter-totp-v1');
    const totpCipher = totpCrypto && {
      async encrypt(userId: string, secret: string) {
        return JSON.stringify(
          totpCrypto.encrypt(
            { tenantId: realm.config.metadata.name + ':' + userId, actorId: userId },
            secret,
          ),
        );
      },
      async decrypt(userId: string, sealed: string) {
        return totpCrypto.decrypt(
          { tenantId: realm.config.metadata.name + ':' + userId, actorId: userId },
          JSON.parse(sealed),
        );
      },
    };
    const workerActor = { tenantId: tenant.id, actorId: 'starter-worker' };
    let login: ReturnType<typeof durableLogin>;
    const sdk: ReturnType<typeof createSapling> = createSapling(
      defineSaplingConfig({
        app: { ...project, environment: 'production' },
        tenancy: { enabled: true, enforceContext: true },
        providers: {
          store,
          authentication: { verifyAccessToken: (token) => login.bearer(token) },
          storage: external.storage ?? disabledDirectStorage,
          notifications: external.notifications,
          payments: external.cashfree,
          capabilities: external.presign ? { 'SAAS-085': external.presign } : undefined,
          telemetry: telemetry && {
            log: (event) => telemetry.log({ level: event.level, event: event.event }),
          },
        },
        storage: {
          enabled: Boolean(external.storage),
          provider: 'custom',
          maxUploadBytes: 32768,
          cursorKey: external.storage
            ? storageCursorKey(process.env.SAPLINGS_STORAGE_CURSOR_KEY)
            : undefined,
          authorizeObject: (ctx, _action, key) => objectAllowed(ctx.actorId, key),
        },
        payments: { enabled: Boolean(external.cashfree), provider: 'cashfree' },
        notifications: { enabled: Boolean(external.notifications), provider: 'custom' },
        security: { defender: { policy: { rateState: external.rateState, failureMode: 'block' } } },
        workflows: { enabled: true },
        audit: { enabled: true },
        services: {
          // Starter uses SDK-owned plans and order payments, not external subscription/price objects.
          planReferences: { mode: 'local' },
          supportSla: { targetMs: 24 * 60 * 60 * 1000 },
          worker: {
            maxPerTenant: 10,
            notificationRetry: configuredNotificationRetry(store, tenant.id),
            webhookRegistry: configuredWebhookRegistry(),
            eventHandlers: {
              'miner.analytics.notice': (ctx, payload, signal) =>
                minerNoticeHandler(
                  store,
                  sdk,
                  login,
                  { ...starterScope, environment: settings.environment },
                  ctx,
                  payload,
                  signal,
                ),
              'config.published': configPublicationHandler(store, {
                ...starterScope,
                environment: settings.environment,
              }),
            },
          },
          domainPolicies: consoleDomainPolicies,
          retentionPolicies: { [setup.governance.collection]: { days: setup.governance.days } },
          operations: { readiness: external.readiness, pluginCatalog: configuredPluginCatalog() },
          encryptionKey: external.encryptionKey,
        },
        platforms: {
          kingsman: {
            config: realm.config,
            dependencies: { passwordHasher, signingKey, totpCipher },
          },
        },
      }),
    );
    const identity = sdk.kingsman!;
    login = durableLogin(identity, realm.clientId, realm.redirectUri);
    registerStarterReports(sdk, store, settings.environment, telemetry);
    return {
      sdk,
      store,
      identity,
      login,
      workerActor,
      providers: external,
      governedStorage,
      async close() {
        await sdk.lifecycle.close();
        await Promise.allSettled([external.close(), pool.end()]);
      },
    };
  } catch (error) {
    await Promise.allSettled([providers?.close(), pool.end()]);
    throw error;
  }
}

export type DurableRuntime = Awaited<ReturnType<typeof openDurableRuntime>>;
