import { createHash } from 'node:crypto';
import type { Store, NotificationRetryDriver } from '@saplings/sdk';

/** Deployment-only binding map: reference -> environment variable name, never browser data. */
export function configuredWebhookRegistry() {
  const endpoints = (process.env.SAPLINGS_WEBHOOK_ENDPOINTS ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  const events = (process.env.SAPLINGS_WEBHOOK_EVENTS ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  const raw: unknown = JSON.parse(process.env.SAPLINGS_WEBHOOK_SECRET_BINDINGS ?? '{}');
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw Error('Invalid webhook secret bindings');
  const secrets: Record<string, string> = Object.create(null);
  for (const [ref, env] of Object.entries(raw)) {
    if (
      !/^host:[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(ref) ||
      ref.includes('..') ||
      typeof env !== 'string' ||
      !/^SAPLINGS_WEBHOOK_SECRET_[A-Z0-9_]+$/.test(env)
    )
      throw Error('Invalid webhook secret binding');
    const secret = process.env[env];
    if (!secret || secret.length < 16) throw Error('Webhook secret binding unavailable');
    secrets[ref] = secret;
  }
  return { endpoints, events, secrets };
}

/** Development-only adapter: atomically records one synthetic effect per provider key. */
export function localNotificationRetry(store: Store): NotificationRetryDriver {
  return async (input, signal) => {
    if (signal.aborted) throw Error('Retry aborted');
    if (!store.transaction) throw Error('Transaction required');
    return store.transaction(input.tenantId, async (tx) => {
      const id = input.idempotencyKey;
      const existing = await tx.get<{ id: string; status: 'sent' }>(
        input.tenantId,
        'notification-local-retry-effects',
        id,
      );
      if (existing) return existing;
      const result = { id, status: 'sent' as const };
      await tx.put(input.tenantId, 'notification-local-retry-effects', result);
      return result;
    });
  };
}

/** Production transport for a host-owned provider retry service that explicitly
 * guarantees durable idempotency. Never substitute ordinary SES/SMTP send.
 * Pending requests remain bound to the original provider service across restart. */
export function configuredNotificationRetry(
  store: Store,
  tenantId: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
  send = fetch,
): NotificationRetryDriver | undefined {
  const endpoint = env.SAPLINGS_NOTIFICATION_RETRY_ENDPOINT,
    token = env.SAPLINGS_NOTIFICATION_RETRY_TOKEN;
  if (!endpoint && !token) return undefined;
  if (!endpoint || !token || !/^\S{32,4096}$/.test(token))
    throw Error('Configure notification retry endpoint and token together');
  if (!store.transaction) throw Error('Durable notification retry requires transactional storage');
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw Error('Notification retry requires trusted HTTPS');
  const binding = createHash('sha256').update(url.href).digest('hex');
  type Receipt = { id: string; status: 'queued' | 'sent' };
  type Ledger = { id: string; fingerprint: string; receipt?: Receipt };
  const collection = 'notification-provider-retry-ledger';
  return async (input, signal) => {
    signal.throwIfAborted();
    if (
      input.tenantId !== tenantId ||
      !['email', 'sms', 'push', 'inapp'].includes(input.channel) ||
      !/^[a-f0-9]{64}$/.test(input.idempotencyKey) ||
      typeof input.originalProviderId !== 'string' ||
      !input.originalProviderId ||
      input.originalProviderId.length > 200 ||
      /[\x00-\x1f\x7f]/.test(input.originalProviderId)
    )
      throw Error('Invalid notification retry scope');
    const id = input.idempotencyKey,
      fingerprint = createHash('sha256')
        .update(JSON.stringify([binding, tenantId, input.channel, input.originalProviderId, id]))
        .digest('hex');
    const existing = await store.transaction!(tenantId, async (tx) => {
      const row = await tx.get<Ledger>(tenantId, collection, id);
      if (row) {
        if (row.fingerprint !== fingerprint) throw Error('Retry binding conflict');
        return row.receipt;
      }
      await tx.put(tenantId, collection, { id, fingerprint });
      return undefined;
    });
    if (existing) return existing;
    signal.throwIfAborted();
    // The endpoint MUST implement the exact same durable key across concurrent requests
    // and unknown outcomes; this is not a claim of idempotency for arbitrary providers.
    const response = await send(url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
      headers: {
        authorization: 'Bearer ' + token,
        'content-type': 'application/json',
        'idempotency-key': id,
      },
      body: JSON.stringify(input),
    });
    if (
      !response.ok ||
      !response.body ||
      !response.headers.get('content-type')?.startsWith('application/json')
    ) {
      await response.body?.cancel();
      throw Error('Notification retry outcome unconfirmed');
    }
    const reader = response.body.getReader();
    const parts: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.length;
        if (size > 8192) {
          await reader.cancel();
          throw Error('Retry receipt too large');
        }
        parts.push(chunk.value);
      }
    } finally {
      reader.releaseLock();
    }
    const data = JSON.parse(Buffer.concat(parts).toString('utf8'));
    if (
      !data ||
      data.idempotencyKey !== id ||
      data.tenantId !== tenantId ||
      typeof data.id !== 'string' ||
      !data.id ||
      data.id.length > 200 ||
      /[\x00-\x1f\x7f]/.test(data.id) ||
      !['queued', 'sent'].includes(data.status)
    )
      throw Error('Invalid retry receipt');
    const receipt: Receipt = { id: data.id, status: data.status };
    return store.transaction!(tenantId, async (tx) => {
      const row = await tx.get<Ledger>(tenantId, collection, id);
      if (!row || row.fingerprint !== fingerprint) throw Error('Retry reservation changed');
      if (row.receipt) {
        if (row.receipt.id !== receipt.id) throw Error('Conflicting provider receipt');
        return row.receipt;
      }
      await tx.put(tenantId, collection, { ...row, receipt });
      return receipt;
    });
  };
}
