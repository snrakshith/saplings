import type { IdentityStore } from './types.js';

/** Shared realm credential invalidation used by both trusted administration paths.
 * Run only inside the organization membership transaction.
 */
export async function invalidateOrganizationMemberCredentials(
  tx: IdentityStore,
  realm: string,
  input: { organizationId: string; userId: string; email: string; cancelIssuedInvites: boolean },
) {
  for (const session of await tx.list<{ id: string; userId: string; revoked?: boolean }>(
    realm,
    'sessions',
  ))
    if (session.userId === input.userId && !session.revoked)
      await tx.put(realm, 'sessions', { ...session, revoked: true });
  for (const code of await tx.list<{ id: string; userId: string }>(realm, 'authorization-codes'))
    if (code.userId === input.userId) await tx.delete(realm, 'authorization-codes', code.id);
  const families = new Set(
    (await tx.list<{ userId: string; family: string }>(realm, 'refresh-tokens'))
      .filter((refresh) => refresh.userId === input.userId)
      .map((refresh) => refresh.family),
  );
  for (const family of families)
    await tx.put(realm, 'refresh-families', { id: family, revoked: true });
  for (const invite of await tx.list<{
    id: string;
    orgId: string;
    email: string;
    createdBy?: string;
  }>(realm, 'org-invitations'))
    if (
      invite.orgId === input.organizationId &&
      (invite.email.toLowerCase() === input.email.toLowerCase() ||
        (input.cancelIssuedInvites && invite.createdBy === input.userId))
    )
      await tx.delete(realm, 'org-invitations', invite.id);
}
