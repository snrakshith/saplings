import type { ActorContext, JsonRecord, Store } from '@saplings/sdk';
import { sendInAppNotification } from '@saplings/sdk/notifications';
import { publicTenantId, starterScope } from './runtime.js';
import type { Scope } from '@saplings/remote-config';

export function configPublicationHandler(store: Store, scope: Scope = starterScope) {
  return async (ctx: ActorContext, payload: JsonRecord) => {
    const target = payload.scope as Record<string, unknown> | undefined;
    const publicEvent = target?.tenantId === publicTenantId && payload.key === 'welcome';
    if (!target || target.projectId !== scope.projectId || target.environment !== scope.environment ||
        target.tenantId !== ctx.tenantId || target.tenantId !== (publicEvent ? publicTenantId : scope.tenantId) ||
        !['welcome', 'workspace', 'feature-rollout'].includes(String(payload.key)) ||
        (payload.key === 'welcome' && !publicEvent) || payload.type !== 'config.published' ||
        typeof payload.revision !== 'number' || !Number.isSafeInteger(payload.revision) || payload.revision < 1 ||
        typeof payload.digest !== 'string' || !/^[a-f0-9]{64}$/.test(payload.digest) ||
        typeof payload.recipientId !== 'string' || !payload.recipientId || payload.recipientId.length > 200)
      throw new Error('Invalid config publication event.');
    const key = JSON.stringify([target.projectId, target.environment, payload.key]);
    const expectedId = JSON.stringify([key, payload.revision]);
    if (payload.id !== expectedId) throw new Error('Publication identity mismatch.');
    // Public config is stored in its project namespace, but recipients belong to the actual tenant.
    return sendInAppNotification(store, { ...ctx, tenantId: scope.tenantId }, {
      to: payload.recipientId,
      body: 'Configuration ' + payload.key + ' revision ' + payload.revision + ' was published.',
      eventKey: JSON.stringify([target.tenantId, expectedId]),
    });
  };
}
