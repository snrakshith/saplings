import {
  hash,
  fail,
  text,
  strings,
  type SaasStore,
  type SaasActorContext,
} from './saas-foundation.js';

/** Canonical tenant-scoped invitation record. Only the digest of a host-generated secret is stored. */
export async function writeInvitation(
  tx: SaasStore,
  ctx: SaasActorContext,
  address: unknown,
  roles: unknown,
  secret: string,
  expires: number,
) {
  const email = text(address, 'email', 254).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Invalid email');
  if (
    !/^[A-Za-z0-9_-]{43}$/.test(secret) ||
    Buffer.from(secret, 'base64url').length !== 32 ||
    !Number.isSafeInteger(expires) ||
    expires <= Date.now()
  )
    return fail('Invalid invitation credential');
  const id = hash(secret);
  if (await tx.get(ctx.tenantId, 'invitations', id))
    return fail('Invitation key already used', 'CONFLICT', 409);
  await tx.put(ctx.tenantId, 'invitations', {
    id,
    email,
    roles: [...new Set(strings(roles))],
    expires,
    invitedBy: ctx.actorId,
  });
  return id;
}
