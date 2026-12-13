import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { DrizzleStore } from '@saplings/adapters/database/drizzle';
import {
  createSapling,
  defineSaplingConfig,
  StoreRateState,
  compactTransactionalHttpResponses,
} from '@saplings/sdk';
import { createProjectAuthorizer } from './authorization.mjs';
import { createProjectApi, projectRoute } from './project-api.mjs';
import { createHttpInstrumentation, createObservability } from '@saplings/observability';
import { cleanupBrowserState } from './retention.mjs';
import { createBrowserSession } from './browser-session.mjs';
import { createProjectBilling } from './billing-runtime.mjs';
import { projectDeliveryHandler } from './notification-delivery.mjs';
import { createProjectInbox } from './inbox.mjs';

// Host-owned integration factory, not a deploy command. Apply adapter migrations separately
// as a migration owner; the runtime accepts only a non-owner, non-BYPASSRLS connection.
export async function openDurableProjectRuntime({
  databaseUrl,
  authorization,
  planForTenant,
  inboxForActor,
  notifications,
  browser,
  externalDelivery,
  recurringBilling,
  responseRetentionDays,
  telemetry = createObservability({ serviceName: 'project-api' }),
}) {
  if (
    typeof databaseUrl !== 'string' ||
    !databaseUrl ||
    typeof planForTenant !== 'function' ||
    (responseRetentionDays !== undefined &&
      (!Number.isInteger(responseRetentionDays) ||
        responseRetentionDays < 1 ||
        responseRetentionDays > 3650)) ||
    (externalDelivery !== undefined && (typeof externalDelivery !== 'function' || notifications)) ||
    ((notifications !== undefined || inboxForActor !== undefined) &&
      (typeof inboxForActor !== 'function' || typeof notifications?.send !== 'function'))
  )
    throw new Error('Database, plan resolver and paired optional notification callbacks required');
  const authenticate = createProjectAuthorizer(authorization);
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 3000,
    max: 10,
  });
  pool.on('error', () => console.error('Project database connection dropped.'));
  const store = new DrizzleStore(drizzle(pool));
  let sdk;
  try {
    await store.health();
    const inbox = notifications
      ? { notifications, inboxForActor }
      : createProjectInbox(store, { externalDelivery: Boolean(externalDelivery) });
    const billing = recurringBilling
      ? createProjectBilling(store, authorization.tenantId, recurringBilling)
      : undefined;
    sdk = createSapling(
      defineSaplingConfig({
        app: { id: '__SAPLINGS_APP_NAME__', environment: 'production' },
        providers: {
          store,
          authentication: {
            async verifyAccessToken(token) {
              const actor = await authenticate(token);
              if (!actor) return;
              return {
                tenantId: actor.tenantId,
                userId: actor.actorId,
                roles: [],
                permissions: [...actor.permissions],
              };
            },
          },
          notifications: inbox.notifications,
          telemetry: { log: (event) => telemetry.log({ level: event.level, event: event.event }) },
        },
        services: {
          ...(externalDelivery
            ? {
                worker: {
                  eventHandlers: {
                    'project.notification': projectDeliveryHandler(externalDelivery),
                  },
                },
              }
            : {}),
          ...(billing ? { recurring: { gateway: billing.gateway } } : {}),
        },
        storage: { enabled: false },
        payments: { enabled: false },
      }),
    );
    const rateState = new StoreRateState(store);
    const server = createProjectApi({
      sdk,
      authenticate,
      planForTenant,
      inboxForActor: inbox.inboxForActor,
      rateState,
      requireIdempotencyKey: true,
      billing,
      browserSession: browser
        ? createBrowserSession({ ...browser, store, authorization, authenticate })
        : undefined,
      instrument: createHttpInstrumentation({
        telemetry,
        route: projectRoute,
        metricPrefix: 'project.http',
        excludeRoutes: ['/health', '/ready'],
      }),
    });
    let closing;
    return {
      server,
      sdk,
      async cleanupBrowserState(cursors = {}) {
        const browser = await cleanupBrowserState(store, authorization.tenantId, cursors.browser);
        const rate = await rateState.pruneExpired(cursors.rate);
        const responses =
          responseRetentionDays === undefined
            ? undefined
            : await compactTransactionalHttpResponses(
                store,
                authorization.tenantId,
                'projects:create',
                responseRetentionDays,
                cursors.responses,
              );
        return { browser, rate, responses };
      },
      async billingTick(cursors = {}, signal) {
        if (!billing) throw new Error('Recurring billing is disabled');
        return sdk.recurring.sweep(
          { tenantId: authorization.tenantId, actorId: 'project-billing-worker', permissions: [] },
          cursors,
          signal,
        );
      },
      async deliveryTick() {
        if (!externalDelivery) throw new Error('External delivery is disabled');
        return sdk.worker.tick([
          { tenantId: authorization.tenantId, actorId: 'project-delivery-worker', permissions: [] },
        ]);
      },
      close() {
        return (closing ??= (async () => {
          try {
            if (server.listening) await new Promise((resolve) => server.close(resolve));
            await sdk.lifecycle.close();
          } finally {
            await pool.end();
          }
        })());
      },
    };
  } catch (error) {
    try {
      await sdk?.lifecycle.close();
    } finally {
      await pool.end();
    }
    throw error;
  }
}
