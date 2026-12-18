import { organizationAuditCorrelation } from './organization-audit-context.js';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { IdentityError } from './config.js';
import { issueManagedCredential } from './managed-credential.js';
import type { IdentityStore } from './types.js';

const collection = 'platform-service-accounts';
const actions = new Set([
  'service-account-list',
  'service-account-create',
  'service-account-rotate',
  'service-account-revoke',
]);
export const isOrganizationServiceAccountAction = (action: unknown) =>
  typeof action === 'string' && actions.has(action);
const key = /^[a-z0-9][a-z0-9-]{0,39}$/;
const tokenPattern = /^sop_([a-f0-9-]{36})\.([A-Za-z0-9_-]{43})$/;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const environments = ['development', 'test', 'staging', 'production', 'shared', 'default'];
type Role = 'viewer' | 'editor' | 'operator';
type Ceiling = { role: Role; projects: Record<string, string[]> };
type Client = { id: string; revision: number; audience: string };
type Account = {
  id: string;
  organizationId: string;
  name: string;
  role: Role;
  projects: string[];
  environments: string[];
  revision: number;
  createdAt: number;
  expiresAt: number;
  revoked: boolean;
  createdBy: string;
  client: Client;
  digest: string;
};
const fail = (message: string, status = 400): never => {
  throw new IdentityError('PLATFORM_SERVICE_ACCOUNT', message, status);
};
function safe(account: Account) {
  const { digest: _digest, client: _client, ...rest } = account;
  return rest;
}
function credential(id: string) {
  const token = 'sop_' + id + '.' + issueManagedCredential().token.slice(4);
  return { token, digest: hash(token) };
}
function exact(op: Record<string, unknown>, keys: string[]) {
  if (Object.keys(op).length !== keys.length || keys.some((key) => !Object.hasOwn(op, key)))
    fail('Invalid service account fields');
}
function validRole(v: unknown): v is Role {
  return v === 'viewer' || v === 'editor' || v === 'operator';
}
function permitted(
  account: Pick<Account, 'role' | 'projects' | 'environments'>,
  ceiling: Ceiling,
  allowedProjects: readonly string[],
) {
  return (
    (account.role === 'viewer' || account.role === ceiling.role) &&
    account.projects.every(
      (project) =>
        allowedProjects.includes(project) &&
        Object.hasOwn(ceiling.projects, project) &&
        account.environments.every((environment) =>
          ceiling.projects[project]!.includes(environment),
        ),
    )
  );
}
function parseCeiling(value: unknown): Ceiling {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return fail('Invalid host ceiling');
  const c = value as Partial<Ceiling>;
  if (
    !validRole(c.role) ||
    !c.projects ||
    typeof c.projects !== 'object' ||
    Array.isArray(c.projects) ||
    Object.entries(c.projects).some(
      ([project, scopes]) =>
        !key.test(project) ||
        !Array.isArray(scopes) ||
        scopes.some((environment) => !environments.includes(environment)),
    )
  )
    return fail('Invalid host ceiling');
  return { role: c.role, projects: c.projects };
}
async function audit(
  tx: IdentityStore,
  realm: string,
  organizationId: string,
  actor: string,
  action: string,
  target: string,
  at: number,
) {
  await tx.put(realm, 'organization-admin-audit', {
    id: randomUUID(),
    organizationId,
    actor,
    action,
    target,
    at,
    ...organizationAuditCorrelation(),
  });
}

/** Native organization-owned machine identity. Caller verifies live admin and confidential host. */
export async function organizationServiceAccountOperation(input: {
  tx: IdentityStore;
  realm: string;
  organizationId: string;
  actor: string;
  client: Client;
  allowedProjects: readonly string[];
  op: Record<string, unknown>;
  now: number;
}) {
  const { tx, realm, organizationId, actor, client, allowedProjects, op, now } = input;
  const ceiling = parseCeiling(op.ceiling);
  const rows = (await tx.list<Account>(realm, collection)).filter(
    (account) =>
      account.organizationId === organizationId &&
      account.client.id === client.id &&
      account.client.audience === client.audience,
  );
  const scoped = (account: Account) =>
    account.projects.every((project) => allowedProjects.includes(project));
  if (op.action === 'service-account-list') {
    exact(op, ['action', 'ceiling', ...(op.after === undefined ? [] : ['after'])]);
    if (
      op.after !== undefined &&
      (typeof op.after !== 'string' || !/^[a-f0-9-]{36}$/.test(op.after))
    )
      return fail('Invalid cursor');
    const after = typeof op.after === 'string' ? op.after : '';
    const page = rows
      .filter((row) => scoped(row) && row.id > after)
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .slice(0, 11);
    return { items: page.slice(0, 10).map(safe), next: page.length > 10 ? page[9]!.id : null };
  }
  if (op.action === 'service-account-create') {
    exact(op, ['action', 'ceiling', 'name', 'role', 'projects', 'environments', 'ttlHours']);
    const { name, role, projects, environments: scopes, ttlHours } = op;
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      name.length > 100 ||
      !validRole(role) ||
      !Array.isArray(projects) ||
      !projects.length ||
      projects.length > 20 ||
      projects.some((project) => typeof project !== 'string' || !key.test(project)) ||
      new Set(projects).size !== projects.length ||
      !Array.isArray(scopes) ||
      !scopes.length ||
      scopes.some((scope) => typeof scope !== 'string' || !environments.includes(scope)) ||
      new Set(scopes).size !== scopes.length ||
      typeof ttlHours !== 'number' ||
      !Number.isSafeInteger(ttlHours) ||
      ttlHours < 1 ||
      ttlHours > 2160
    )
      return fail('Explicit service account scope and lifetime required');
    if (!permitted({ role, projects, environments: scopes }, ceiling, allowedProjects))
      return fail('Service account exceeds host grant', 403);
    if (rows.length >= 200) return fail('Service account capacity reached', 429);
    const id = randomUUID(),
      { token, digest } = credential(id);
    const account: Account = {
      id,
      organizationId,
      name: name.trim(),
      role,
      projects,
      environments: scopes,
      revision: 1,
      createdAt: now,
      expiresAt: now + ttlHours * 3600000,
      revoked: false,
      createdBy: actor,
      client,
      digest,
    };
    await tx.put(realm, collection, account);
    await audit(tx, realm, organizationId, actor, String(op.action), id, now);
    return { account: safe(account), token };
  }
  exact(op, ['action', 'ceiling', 'accountId', 'revision']);
  const account = rows.find((row) => row.id === op.accountId);
  if (!account || !scoped(account)) return fail('Service account unavailable', 404);
  if (account.revoked || account.revision !== op.revision)
    return fail('Service account changed', 409);
  if (op.action === 'service-account-revoke') {
    const updated = { ...account, revoked: true, revision: account.revision + 1, digest: '' };
    await tx.put(realm, collection, updated);
    await audit(tx, realm, organizationId, actor, String(op.action), account.id, now);
    return { account: safe(updated) };
  }
  if (op.action === 'service-account-rotate') {
    if (account.expiresAt <= now || !permitted(account, ceiling, allowedProjects))
      return fail('Service account expired or outside host scope', 403);
    const { token, digest } = credential(account.id);
    const updated = { ...account, digest, revision: account.revision + 1, client };
    await tx.put(realm, collection, updated);
    await audit(tx, realm, organizationId, actor, String(op.action), account.id, now);
    return { account: safe(updated), token };
  }
  return fail('Unsupported service account operation');
}
export async function verifyOrganizationServiceAccount(
  tx: IdentityStore,
  realm: string,
  token: string,
  client: { id: string; revision: number; audiences: readonly string[] },
  now: number,
) {
  const match = tokenPattern.exec(token);
  if (!match) return undefined;
  const account = await tx.get<Account>(realm, collection, match[1]!);
  if (
    !account ||
    account.revoked ||
    account.expiresAt <= now ||
    !/^[a-f0-9]{64}$/.test(account.digest) ||
    !timingSafeEqual(Buffer.from(account.digest, 'hex'), Buffer.from(hash(token), 'hex')) ||
    account.client.id !== client.id ||
    account.client.revision !== client.revision ||
    !client.audiences.includes(account.client.audience)
  )
    return undefined;
  const organization = await tx.get<{ archived?: boolean }>(
    realm,
    'organizations',
    account.organizationId,
  );
  if (!organization || organization.archived) return undefined;
  return { account: safe(account), audience: account.client.audience };
}
export async function organizationHasActiveServiceAccounts(
  tx: IdentityStore,
  realm: string,
  organizationId: string,
  now: number,
) {
  return (await tx.list<Account>(realm, collection)).some(
    (row) => row.organizationId === organizationId && !row.revoked && row.expiresAt > now,
  );
}
