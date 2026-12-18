import { createHash } from 'node:crypto';
import { writeInvitation } from '../kingsman/index.js';
import type { ActorContext, Store } from '../types.js';
import { fail, now, text, type Row } from '../runtime/primitives.js';

export interface TenantSetupDefaults {
  quotas: readonly { metric: string; period: string; limit: number }[];
  entitlements: Readonly<Record<string, boolean>>;
  ownerEmail: string;
  ownerPermissions: readonly string[];
  /** Generated and retained by the trusted host until delivered out of band. Never a browser input. */
  invitationSecret: string;
}
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const role = 'tenant-owner';
const setup = 'tenant-setup';
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const identifier = (v: unknown) => {
  if (typeof v !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(v))
    return fail('Invalid setup identifier');
  return v;
};

/** All setup records share the tenant provisioning transaction. No remote calls or secret delivery. */
export async function initializeTenantSetup(
  tx: Store,
  ctx: ActorContext,
  defaults: TenantSetupDefaults,
) {
  const t = ctx.tenantId;
  if (
    !defaults ||
    !Array.isArray(defaults.quotas) ||
    defaults.quotas.length < 1 ||
    defaults.quotas.length > 50 ||
    !defaults.entitlements ||
    typeof defaults.entitlements !== 'object' ||
    Array.isArray(defaults.entitlements) ||
    Object.keys(defaults.entitlements).length > 100 ||
    !Array.isArray(defaults.ownerPermissions) ||
    !defaults.ownerPermissions.length ||
    defaults.ownerPermissions.length > 100
  )
    return fail('Invalid tenant setup defaults');
  const quotas = defaults.quotas
    .map((q) => {
      const metric = identifier(q.metric),
        period = identifier(q.period);
      if (!Number.isSafeInteger(q.limit) || q.limit < 0) return fail('Invalid quota');
      return { id: period + ':' + metric, period, limit: q.limit };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
  if (new Set(quotas.map((q) => q.id)).size !== quotas.length) return fail('Duplicate quota');
  const entitlements = Object.entries(defaults.entitlements)
    .map(([feature, enabled]) => {
      if (typeof enabled !== 'boolean') return fail('Invalid entitlement');
      return { id: identifier(feature), enabled };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
  const permissions = [...new Set(defaults.ownerPermissions)].sort();
  if (
    permissions.some(
      (p) =>
        typeof p !== 'string' ||
        !/^[a-z][a-z0-9-]*:[a-z][a-z0-9:-]{0,99}$/.test(p) ||
        /^(tenant|roles|capabilities|governance|support|impersonation):/.test(p),
    )
  )
    return fail('Invalid owner grant');
  const email = text(defaults.ownerEmail, 'owner email', 254).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Invalid owner email');
  if (
    typeof defaults.invitationSecret !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(defaults.invitationSecret)
  )
    return fail('Invalid invitation credential');
  const fingerprint = hash(
    JSON.stringify([quotas, entitlements, permissions, email, hash(defaults.invitationSecret)]),
  );
  const previous = await tx.get<Row>(t, setup, 'initial');
  if (previous) {
    if (previous.fingerprint !== fingerprint)
      return fail('Tenant setup already initialized with different inputs', 'CONFLICT', 409);
    return { initialized: true, replayed: true };
  }
  const existingRole = await tx.get<Row>(t, 'roles', role);
  if (existingRole && !same(existingRole.permissions, permissions))
    return fail('Owner role already exists with different grants', 'CONFLICT', 409);
  const stamp = now();
  if (!existingRole)
    await tx.put(t, 'roles', { id: role, permissions, createdAt: stamp, updatedAt: stamp });
  for (const q of quotas) {
    if (!(await tx.get(t, 'quotas', q.id))) await tx.put(t, 'quotas', { ...q, updatedAt: stamp });
    if (!(await tx.get(t, 'usage', q.id)))
      await tx.put(t, 'usage', { id: q.id, period: q.period, quantity: 0, updatedAt: stamp });
  }
  for (const e of entitlements)
    if (!(await tx.get(t, 'entitlements', e.id))) await tx.put(t, 'entitlements', e);
  const invitationId = await writeInvitation(
    tx,
    ctx,
    email,
    [role],
    defaults.invitationSecret,
    Date.now() + 86400000,
  );
  await tx.put(t, setup, {
    id: 'initial',
    fingerprint,
    ownerId: hash(email),
    invitationId,
    quotaIds: quotas.map((q) => q.id),
    entitlementIds: entitlements.map((e) => e.id),
    createdAt: stamp,
  });
  return { initialized: true, replayed: false };
}

/** Read-only check inside the activation transaction. Missing or invalid prerequisites fail closed. */
export async function requireTenantSetup(tx: Store, tenant: string) {
  const record = await tx.get<Row>(tenant, setup, 'initial');
  if (
    !record ||
    !Array.isArray(record.quotaIds) ||
    !record.quotaIds.length ||
    !Array.isArray(record.entitlementIds)
  )
    return fail('Tenant setup is incomplete', 'NOT_READY', 409);
  const ownerRole = await tx.get<Row>(tenant, 'roles', role);
  if (!ownerRole || !Array.isArray(ownerRole.permissions) || !ownerRole.permissions.length)
    return fail('Owner role unavailable', 'NOT_READY', 409);
  const owner = await tx.get<Row>(tenant, 'users', String(record.ownerId));
  const invitation = await tx.get<Row>(tenant, 'invitations', String(record.invitationId));
  const member =
    owner?.verified === true &&
    owner.disabled !== true &&
    Array.isArray(owner.roles) &&
    owner.roles.includes(role);
  const pending =
    invitation &&
    typeof invitation.email === 'string' &&
    hash(invitation.email) === record.ownerId &&
    Array.isArray(invitation.roles) &&
    invitation.roles.includes(role) &&
    Number(invitation.expires) > Date.now();
  if (!member && !pending) return fail('Owner bootstrap unavailable', 'NOT_READY', 409);
  for (const id of record.quotaIds) {
    const quota = await tx.get<Row>(tenant, 'quotas', String(id)),
      usage = await tx.get<Row>(tenant, 'usage', String(id));
    if (
      !quota ||
      !Number.isSafeInteger(quota.limit) ||
      Number(quota.limit) < 0 ||
      !usage ||
      !Number.isSafeInteger(usage.quantity) ||
      Number(usage.quantity) < 0
    )
      return fail('Quota setup incomplete', 'NOT_READY', 409);
  }
  for (const id of record.entitlementIds) {
    const entitlement = await tx.get<Row>(tenant, 'entitlements', String(id));
    if (typeof entitlement?.enabled !== 'boolean')
      return fail('Entitlement setup incomplete', 'NOT_READY', 409);
  }
}
