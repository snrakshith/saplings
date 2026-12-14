import { tenantIsActive, type ActorContext, type Store, type createSapling } from '@saplings/sdk';
import { sendInAppNotification } from '@saplings/sdk/notifications';
import type { ServiceLogin } from './auth.js';

type Scope = { tenantId: string; projectId: string; environment: string };
/** Host-owned recipient bindings; no user-supplied address or endpoint and no metric payload. */
function destinations(owner: string) {
  const input: unknown = JSON.parse(process.env.SAPLINGS_MINER_NOTICE_BINDINGS ?? '{}');
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw Error('Invalid Miner notice bindings');
  const value = Object.hasOwn(input, owner) ? (input as Record<string, unknown>)[owner] : undefined;
  if (value === undefined) return {};
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Invalid Miner notice destination');
  const { email, webhook } = value as Record<string, unknown>;
  if (
    email !== undefined &&
    (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  )
    throw Error('Invalid Miner email binding');
  if (
    webhook !== undefined &&
    (typeof webhook !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(webhook))
  )
    throw Error('Invalid Miner webhook binding');
  return { email: email as string | undefined, webhook: webhook as string | undefined };
}
export async function minerNoticeHandler(
  store: Store,
  sdk: ReturnType<typeof createSapling>,
  login: ServiceLogin,
  scope: Scope,
  ctx: ActorContext,
  input: Record<string, unknown>,
  signal: AbortSignal,
) {
  if (
    ctx.tenantId !== scope.tenantId ||
    input.projectId !== scope.projectId ||
    input.environment !== scope.environment ||
    typeof input.owner !== 'string' ||
    !input.owner.startsWith('u:') ||
    typeof input.id !== 'string' ||
    !/^[a-f0-9]{64}$/.test(input.id) ||
    !['ready', 'triggered'].includes(String(input.status))
  )
    throw Error('Invalid Miner notice scope');
  if (!(await tenantIsActive(store, scope.tenantId))) return { skipped: true };
  const owner = input.owner.slice(2);
  const principal = await login.currentPrincipal?.(owner);
  if (
    !principal ||
    principal.tenantId !== scope.tenantId ||
    !principal.permissions.includes('miner:read') ||
    !principal.permissions.includes('miner:admin')
  )
    return { skipped: true };
  signal.throwIfAborted();
  const body =
    'A scheduled analytics check has completed. Sign in to Miner to view the authorized result.';
  const key = 'miner:' + input.id;
  await sendInAppNotification(store, ctx, { to: owner, body, eventKey: key });
  const target = destinations(owner);
  if (target.email)
    await sdk.automation.enqueue(ctx, {
      type: 'notifications.bulk',
      idempotencyKey: key + ':email',
      payload: {
        channel: 'email',
        recipients: [target.email],
        subject: 'Miner analytics update',
        body,
      },
    });
  if (target.webhook)
    await sdk.automation.enqueue(ctx, {
      type: 'webhook.deliver',
      idempotencyKey: key + ':webhook',
      payload: {
        destination: target.webhook,
        event: 'miner.analytics.notice',
        payload: { id: input.id, message: body },
      },
    });
  return { queued: true };
}
