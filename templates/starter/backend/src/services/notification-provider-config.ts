import type { Store, NotificationRetryDriver } from '@saplings/sdk';

/** Deployment-only binding map: reference -> environment variable name, never browser data. */
export function configuredWebhookRegistry() {
  const endpoints = (process.env.SAPLINGS_WEBHOOK_ENDPOINTS ?? '').split(',').map(v=>v.trim()).filter(Boolean);
  const events = (process.env.SAPLINGS_WEBHOOK_EVENTS ?? '').split(',').map(v=>v.trim()).filter(Boolean);
  const raw: unknown = JSON.parse(process.env.SAPLINGS_WEBHOOK_SECRET_BINDINGS ?? '{}');
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid webhook secret bindings');
  const secrets: Record<string,string> = Object.create(null);
  for (const [ref, env] of Object.entries(raw)) {
    if (!/^host:[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(ref) || ref.includes('..') ||
        typeof env !== 'string' || !/^SAPLINGS_WEBHOOK_SECRET_[A-Z0-9_]+$/.test(env))
      throw Error('Invalid webhook secret binding');
    const secret = process.env[env];
    if (!secret || secret.length < 16) throw Error('Webhook secret binding unavailable');
    secrets[ref] = secret;
  }
  return {endpoints,events,secrets};
}

/** Development-only adapter: atomically records one synthetic effect per provider key. */
export function localNotificationRetry(store: Store): NotificationRetryDriver {
  return async (input,signal) => {
    if (signal.aborted) throw Error('Retry aborted');
    if (!store.transaction) throw Error('Transaction required');
    return store.transaction(input.tenantId, async tx=>{
      const id = input.idempotencyKey;
      const existing = await tx.get<{id:string;status:'sent'}>(input.tenantId,'notification-local-retry-effects',id);
      if (existing) return existing;
      const result = {id,status:'sent' as const};
      await tx.put(input.tenantId,'notification-local-retry-effects',result);
      return result;
    });
  };
}
