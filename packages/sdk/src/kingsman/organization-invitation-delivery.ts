import { createCipheriv, createDecipheriv, randomBytes, randomUUID, createHash } from 'node:crypto';
import type { IdentityStore } from './types.js';

/** Host adapter must durably deduplicate idempotencyKey, including ambiguous responses.
 * Use the platform realm, never an application-tenant credential or notification store.
 */
export type InvitationProviderReceipt = { id: string; status: 'queued' | 'sent' };
export interface OrganizationInvitationDelivery {
  key: Uint8Array;
  send(
    input: {
      realm: string;
      organizationId: string;
      email: string;
      token: string;
      expiresAt: number;
      idempotencyKey: string;
    },
    signal: AbortSignal,
  ): Promise<void | InvitationProviderReceipt>;
}
export type InvitationDeliveryState = {
  status: 'queued' | 'sending' | 'sent' | 'failed';
  attempts: number;
  dueAt: number;
  queuedAt: number;
  sealed?: string;
  lease?: string;
  receipt?: InvitationProviderReceipt;
};
type Invitation = {
  id: string;
  publicId?: string;
  orgId: string;
  email: string;
  expiresAt: number;
  delivery?: InvitationDeliveryState;
};
const collection = 'org-invitations';
const aad = (realm: string, id: string) => Buffer.from(JSON.stringify([realm, id]));
function key(port: OrganizationInvitationDelivery) {
  if (!(port.key instanceof Uint8Array) || port.key.length !== 32)
    throw Error('Invitation delivery encryption requires a 256-bit key');
  return port.key;
}

export function enqueueInvitationDelivery(
  port: OrganizationInvitationDelivery,
  realm: string,
  id: string,
  code: string,
  now: number,
): InvitationDeliveryState {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(port), iv);
  cipher.setAAD(aad(realm, id));
  const body = Buffer.concat([cipher.update(code, 'utf8'), cipher.final()]);
  const sealed = Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
  return { status: 'queued', attempts: 0, dueAt: now, queuedAt: now, sealed };
}
function open(port: OrganizationInvitationDelivery, realm: string, id: string, sealed: string) {
  const data = Buffer.from(sealed, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', key(port), data.subarray(0, 12));
  decipher.setAAD(aad(realm, id));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
}

/** Invitation and delivery share one durable row: reissue, revoke and acceptance remove
 * both atomically. In-flight sends cannot be recalled, but the old token is invalid.
 * Claims are fenced; ambiguous send outcomes retry with the same idempotency key.
 */
export async function flushInvitationDeliveries(
  store: IdentityStore,
  realm: string,
  port: OrganizationInvitationDelivery,
  now = Date.now,
) {
  key(port);
  let sent = 0;
  for (let i = 0; i < 20; i++) {
    const claimed = await store.transaction(realm, async (tx) => {
      const at = now();
      const invitations = await tx.list<Invitation>(realm, collection);
      // Expired invitation tokens are already unusable. Remove their encrypted payloads
      // even when the organization never issues another invitation.
      const expired = invitations
        .filter((invite) => invite.expiresAt <= at)
        .sort((a, b) => a.expiresAt - b.expiresAt || a.id.localeCompare(b.id))
        .slice(0, 20);
      for (const invite of expired) await tx.delete(realm, collection, invite.id);
      const row = invitations
        .filter(
          (r) =>
            r.publicId &&
            r.expiresAt > at &&
            r.delivery?.sealed &&
            ['queued', 'sending'].includes(r.delivery.status) &&
            r.delivery.dueAt <= at,
        )
        .sort((a, b) => a.delivery!.dueAt - b.delivery!.dueAt || a.id.localeCompare(b.id))[0];
      if (!row?.delivery || !row.publicId) return undefined;
      const delivery = row.delivery;
      if (delivery.attempts >= 8 || at - delivery.queuedAt >= 12 * 3600_000) {
        await tx.put(realm, collection, {
          ...row,
          delivery: {
            status: 'failed',
            attempts: delivery.attempts,
            dueAt: at,
            queuedAt: delivery.queuedAt,
          },
        });
        return { exhausted: true } as const;
      }
      const next: Invitation = {
        ...row,
        delivery: {
          ...delivery,
          status: 'sending',
          attempts: delivery.attempts + 1,
          dueAt: at + 60_000,
          lease: randomUUID(),
        },
      };
      await tx.put(realm, collection, next);
      return { row: next } as const;
    });
    if (!claimed) break;
    if (!('row' in claimed) || !claimed.row) continue;
    const row = claimed.row;
    const delivery = row.delivery!;
    let success = false;
    let receipt: InvitationProviderReceipt | undefined;
    try {
      // Recheck just before dispatch; do not send if the invitation has been removed.
      const current = await store.get<Invitation>(realm, collection, row.id);
      if (!current || current.delivery?.lease !== delivery.lease || current.expiresAt <= now())
        continue;
      const token = open(port, realm, row.publicId!, delivery.sealed!);
      const acknowledgement = await port.send(
        {
          realm,
          organizationId: row.orgId,
          email: row.email,
          token,
          expiresAt: row.expiresAt,
          idempotencyKey: createHash('sha256')
            .update(JSON.stringify([realm, row.publicId]))
            .digest('hex'),
        },
        AbortSignal.timeout(10_000),
      );
      if (acknowledgement !== undefined) {
        if (
          !acknowledgement ||
          typeof acknowledgement.id !== 'string' ||
          !/^[A-Za-z0-9_.:-]{1,200}$/.test(acknowledgement.id) ||
          !['queued', 'sent'].includes(acknowledgement.status)
        )
          throw Error('Invalid invitation provider acknowledgement');
        receipt = { id: acknowledgement.id, status: acknowledgement.status };
      }
      success = true;
    } catch {
      // Provider errors may include sensitive values. Never persist or log them.
    }
    await store.transaction(realm, async (tx) => {
      const current = await tx.get<Invitation>(realm, collection, row.id);
      if (!current || current.delivery?.lease !== delivery.lease) return;
      const at = now();
      const next: InvitationDeliveryState = success
        ? {
            status: 'sent',
            attempts: delivery.attempts,
            dueAt: at,
            queuedAt: delivery.queuedAt,
            ...(receipt && { receipt }),
          }
        : delivery.attempts >= 8 || current.expiresAt <= at
          ? {
              status: 'failed',
              attempts: delivery.attempts,
              dueAt: at,
              queuedAt: delivery.queuedAt,
            }
          : {
              status: 'queued',
              attempts: delivery.attempts,
              queuedAt: delivery.queuedAt,
              dueAt: at + Math.min(3600_000, 30_000 * 2 ** (delivery.attempts - 1)),
              sealed: delivery.sealed,
            };
      await tx.put(realm, collection, { ...current, delivery: next });
    });
    if (success) sent++;
  }
  return sent;
}

/**
 * Explicit host lifecycle for one platform realm. Start only after durable storage
 * and the provider are ready. Polls sequentially and stop drains the in-flight
 * flush before the host closes its store. The callback receives no provider error
 * or invitation content; hosts may increment a generic failure metric.
 * Distributed exclusion remains the responsibility of the transactional claim.
 */
export function startOrganizationInvitationWorker(
  flush: () => Promise<number>,
  options: { intervalMs?: number; onFailure?: () => void } = {},
) {
  const interval = options.intervalMs ?? 30_000;
  if (!Number.isSafeInteger(interval) || interval < 1_000 || interval > 300_000)
    throw Error('Invalid invitation worker interval');
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active: Promise<void> | undefined;
  const schedule = () => {
    if (!stopped) {
      timer = setTimeout(run, interval);
      timer.unref();
    }
  };
  function run() {
    if (stopped) return;
    active = Promise.resolve()
      .then(flush)
      .then(
        () => undefined,
        () => {
          try {
            options.onFailure?.();
          } catch {
            // A failing metrics callback must not terminate the worker.
          }
        },
      )
      .finally(schedule);
  }
  run();
  return {
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await active;
    },
  };
}
