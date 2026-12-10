import { createHash, createHmac } from 'node:crypto';
import type { ActorContext, SaplingSDK, Store } from '@saplings/sdk';
import { InputError } from '../input.js';

/** Trusted host adapter. Both methods MUST deduplicate by operationId across retries,
 * including a successful provider call followed by a lost response. Return only
 * after the provider has durably accepted the operation. Never log invite codes. */
export interface MembershipEffectsProvider {
  invitationKey: Uint8Array;
  deliver(input: {
    operationId: string;
    tenantId: string;
    email: string;
    code: string;
    expiresAt: number;
  }): Promise<void>;
  revoke(input: {
    operationId: string;
    tenantId: string;
    userId: string;
    membershipId: string;
    tenantAccessRevoked: boolean;
  }): Promise<void>;
}
export const effectsCollection = 'customer-membership-effects';
export const revocationCollection = 'tenant-membership-revocations';
export type MembershipEffect = {
  id: string;
  actorId: string;
  kind: 'invite' | 'revoke';
  status: 'pending' | 'completed' | 'expired';
  createdAt: number;
  invitationId?: string;
  email?: string;
  expiresAt?: number;
  userId?: string;
  membershipId?: string;
  tenantAccessRevoked?: boolean;
};
export function invitationCode(provider: MembershipEffectsProvider, tenantId: string, id: string) {
  if (!(provider.invitationKey instanceof Uint8Array) || provider.invitationKey.byteLength !== 32)
    throw new InputError('Membership delivery key is not configured.', 503);
  return createHmac('sha256', provider.invitationKey)
    .update(JSON.stringify(['customer-invitation-v1', tenantId, id]))
    .digest('base64url');
}
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const project = (row: MembershipEffect) => ({ id: row.id, kind: row.kind, status: row.status });

/** Only the initiating authorized administrator can retry a recorded effect.
 * No provider calls occur inside a database transaction. The provider owns
 * idempotence; the durable pending receipt survives an ambiguous response. */
export async function dispatchMembershipEffect(
  sdk: SaplingSDK,
  ctx: ActorContext,
  provider: MembershipEffectsProvider,
  id: string,
  authorize: (tx?: Store) => Promise<void>,
) {
  if (!/^[a-f0-9]{64}$/.test(id)) throw new InputError('Invalid membership operation.');
  if (!sdk.store.transaction) throw new InputError('Transactional runtime store required.', 503);
  const claim = await sdk.store.transaction(ctx.tenantId, async (tx) => {
    await authorize(tx);
    const row = await tx.get<MembershipEffect>(ctx.tenantId, effectsCollection, id);
    if (!row || row.actorId !== ctx.actorId)
      throw new InputError('Membership operation not found.', 404);
    if (row.status !== 'pending') return row;
    if (row.kind === 'invite') {
      const invite = await tx.get<{ id: string; email: string; expires: number }>(
        ctx.tenantId,
        'invitations',
        row.invitationId!,
      );
      if (
        !invite ||
        invite.email !== row.email ||
        invite.expires !== row.expiresAt ||
        invite.expires <= Date.now()
      ) {
        const next = { ...row, status: 'expired' as const };
        await tx.put(ctx.tenantId, effectsCollection, next);
        return next;
      }
    }
    return row;
  });
  if (claim.status !== 'pending') return project(claim);
  try {
    if (claim.kind === 'invite') {
      const code = invitationCode(provider, ctx.tenantId, id);
      if (digest(code) !== claim.invitationId)
        throw new InputError('Invitation delivery key changed.', 503);
      await provider.deliver({
        operationId: id,
        tenantId: ctx.tenantId,
        email: claim.email!,
        code,
        expiresAt: claim.expiresAt!,
      });
    } else {
      await provider.revoke({
        operationId: id,
        tenantId: ctx.tenantId,
        userId: claim.userId!,
        membershipId: claim.membershipId!,
        tenantAccessRevoked: claim.tenantAccessRevoked === true,
      });
    }
  } catch {
    // Never expose provider errors, recipient addresses, or invitation credentials.
    return project(claim);
  }
  return sdk.store.transaction(ctx.tenantId, async (tx) => {
    const current = await tx.get<MembershipEffect>(ctx.tenantId, effectsCollection, id);
    if (!current || current.actorId !== ctx.actorId)
      throw new InputError('Membership operation not found.', 404);
    if (current.status !== 'pending') return project(current);
    const next = { ...current, status: 'completed' as const };
    await tx.put(ctx.tenantId, effectsCollection, next);
    await sdk.audit.record(
      ctx,
      'customer.membership.effect.completed',
      effectsCollection,
      id,
      { kind: current.kind },
      tx,
    );
    return project(next);
  });
}

/** Application and console access must be denied after the last membership is revoked,
 * independent of whether the external provider has acknowledged its revocation. */
export async function customerMembershipRevoked(store: Store, tenantId: string, actorId: string) {
  return Boolean(await store.get(tenantId, revocationCollection, actorId));
}
