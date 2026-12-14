import { tenantIsActive } from '@saplings/sdk';
import { storageRecovery } from './deployment/providers/storage-recovery.js';
import { openDurableRuntime } from './deployment/runtime.js';
import { durableSettings, starterProfile } from './deployment/settings.js';
import { startTelemetry } from './deployment/telemetry.js';
import {
  createServices,
  starterScope,
  publicTenantId,
  releaseAuthorizationFor,
  starterFlagReferences,
  advanceConfigReleases,
} from './services/runtime.js';

const controller = new AbortController();
process.once('SIGINT', () => controller.abort());
process.once('SIGTERM', () => controller.abort());

let telemetry: ReturnType<typeof startTelemetry> | undefined;
try {
  if (starterProfile() !== 'durable') throw new Error('The worker requires the durable profile.');
  const settings = durableSettings();
  telemetry = startTelemetry('worker');
  const runtime = await openDurableRuntime(settings, telemetry);
  try {
    if ((await runtime.sdk.readiness()).status !== 'ready')
      throw new Error('Worker database is unavailable.');
    const scope = { ...starterScope, environment: settings.environment };
    const services = createServices(runtime.store, {
      reviewPolicy: 'distinct-reviewer',
      releaseAuthorization: releaseAuthorizationFor(runtime.store, runtime.login, scope),
      flagReferences: starterFlagReferences(),
      canonicalOutbox: true,
    });
    const { miner } = services;
    let purgeAfter = 0;
    let minerAfter = 0;
    let storageRecoveryAfter = 0;
    const recoverStorage =
      runtime.governedStorage &&
      storageRecovery(runtime.store, runtime.governedStorage.service, scope.tenantId);
    await telemetry.log({ level: 'info', event: 'starter.worker.ready' });
    await runtime.sdk.worker.run(async () => {
      let failed = false;
      await advanceConfigReleases(services, scope, () => {
        failed = true;
      });
      if (failed)
        await telemetry!.log({ level: 'warn', event: 'starter.config.release.tick-failed' });
      if (recoverStorage && Date.now() >= storageRecoveryAfter && !controller.signal.aborted) {
        storageRecoveryAfter = Date.now() + 60000;
        try {
          const result = await recoverStorage(controller.signal);
          if (result.failed)
            await telemetry!.log({
              level: 'warn',
              event: 'starter.storage.recovery.pending-errors',
            });
        } catch {
          await telemetry!.log({ level: 'warn', event: 'starter.storage.recovery.tick-failed' });
        }
      }
      if (Date.now() >= minerAfter && !controller.signal.aborted) {
        minerAfter = Date.now() + 60_000;
        try {
          await miner.workspace.tick(
            scope,
            async (owner) => {
              if (!(await tenantIsActive(runtime.store, scope.tenantId))) return undefined;
              const principal = await runtime.login.currentPrincipal?.(owner.slice(2));
              if (
                !principal ||
                principal.tenantId !== scope.tenantId ||
                !principal.permissions.includes('miner:read') ||
                !principal.permissions.includes('miner:admin')
              )
                return undefined;
              return {
                ...scope,
                subject: owner,
                consent: false,
                permissions: principal.permissions,
              };
            },
            controller.signal,
            async (tx, scope, notice) => {
              await tx.put(scope.tenantId, 'outbox', {
                id: 'miner:' + notice.id,
                type: 'miner.analytics.notice',
                payload: { ...notice, projectId: scope.projectId, environment: scope.environment },
                status: 'pending',
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              });
            },
          );
        } catch {
          await telemetry!.log({ level: 'warn', event: 'starter.miner.schedule.tick-failed' });
        }
      }
      if (Date.now() >= purgeAfter) {
        await miner.purge({
          ...scope,
          subject: 'u:starter-worker',
          consent: false,
          permissions: ['miner:privacy'],
        });
        purgeAfter = Date.now() + 86400000;
      }
      return [runtime.workerActor, { ...runtime.workerActor, tenantId: publicTenantId }];
    }, controller.signal);
  } finally {
    await runtime.close();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not run the Starter worker.');
  process.exitCode = 1;
} finally {
  await telemetry?.close();
}
