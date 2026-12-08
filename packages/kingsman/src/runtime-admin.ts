import { createHash } from 'node:crypto';
import { removeOrganizationTeamMember } from './organization-teams.js';
import { IdentityError, validateRealmConfig, validateRedirectUris } from './config.js';
import type { IdentityStore, RealmConfig, RealmClient, RealmUser } from './types.js';
export type RuntimeClient = RealmClient & { runtimeRevision: number };
type Managed = { id: string; revision: number; client: RealmClient };
type Org = {
  id: string;
  name: string;
  ownerId: string;
  members: Record<string, string>;
  suspendedMembers?: Record<string, string>;
  archived?: boolean;
  revision?: number;
};
type Scope = { id: string; revision: number };
const validId = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(v);
const fail = (message: string, status = 400): never => {
  throw new IdentityError('RUNTIME_ADMIN', message, status);
};
const shape = (v: Record<string, unknown>, keys: string[]) =>
  Object.keys(v).sort().join(',') === keys.sort().join(',');
const rev = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v < Number.MAX_SAFE_INTEGER;
const collection = 'runtime-oidc-clients',
  audit = 'runtime-admin-audit';
export class KingsmanRuntimeAdmin {
  constructor(
    private config: RealmConfig,
    private store: IdentityStore,
    private now = Date.now,
  ) {}
  private get realm() {
    return this.config.metadata.name;
  }
  async clients(tx = this.store): Promise<RuntimeClient[]> {
    const rows = await tx.list<Managed>(this.realm, collection);
    if (rows.length + this.config.spec.clients.length > 200)
      fail('Runtime client capacity exceeded', 503);
    const clients = this.config.spec.clients.map((c) => ({ ...c, runtimeRevision: 0 }));
    for (const row of rows) {
      if (
        !validId(row.id) ||
        !rev(row.revision) ||
        row.revision < 1 ||
        row.client.clientId !== row.id ||
        clients.some((c) => c.clientId === row.id)
      )
        fail('Runtime client registry conflicts with bootstrap configuration', 503);
      clients.push({ ...row.client, runtimeRevision: row.revision });
    }
    validateRealmConfig({ ...this.config, spec: { ...this.config.spec, clients } });
    return clients;
  }
  async client(id: string, tx = this.store): Promise<RuntimeClient> {
    const c = (await this.clients(tx)).find((c) => c.clientId === id && c.enabled !== false);
    if (!c) throw new IdentityError('INVALID_CLIENT', 'Unknown or disabled client', 401);
    return c;
  }
  async snapshot() {
    return this.store.transaction(this.realm, (tx) => this.snapshotInTransaction(tx));
  }
  private async snapshotInTransaction(tx: IdentityStore) {
    const clients = (await this.clients(tx)).map((c) => ({
      clientId: c.clientId,
      enabled: c.enabled !== false,
      accessType: c.accessType,
      revision: c.runtimeRevision,
      managed: c.runtimeRevision > 0,
      redirectUris: c.runtimeRevision > 0 ? (c.redirectUris ?? []) : [],
    }));
    const organizations = this.config.spec.organizations?.enabled
      ? await tx.list<Org>(this.realm, 'organizations')
      : [];
    if (
      organizations.length > 200 ||
      organizations.some((o) => Object.keys(o.members).length > 500)
    )
      fail('Organization inventory exceeds bound', 503);
    return {
      realm: this.realm,
      clients,
      organizations: organizations.filter((o) => !o.archived).map((o) => ({
        id: o.id,
        name: o.name,
        revision: o.revision ?? 0,
        members: Object.entries(o.members).map(([userId, role]) => ({ userId, role })),
      })),
      organizationsEnabled: !!this.config.spec.organizations?.enabled,
    };
  }
  async mutate(actor: string, operationId: string, input: Record<string, unknown>) {
    if (
      typeof actor !== 'string' ||
      !actor ||
      actor.length > 256 ||
      /[\x00-\x1f\x7f]/.test(actor) ||
      !validId(operationId) ||
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input)
    )
      fail('Invalid administrative operation');
    const fingerprint = createHash('sha256')
      .update(JSON.stringify([actor, input]))
      .digest('hex');
    return this.store.transaction(this.realm, async (tx) => {
      const old = await tx.get<{ fingerprint: string; result: Scope }>(
        this.realm,
        audit,
        operationId,
      );
      if (old) {
        if (old.fingerprint !== fingerprint) fail('Operation ID already used', 409);
        return old.result;
      }
      const action = input.action;
      let result: Scope;
      if (action === 'client-create' || action === 'client-update' || action === 'client-revoke') {
        const revoke = action === 'client-revoke';
        if (
          !shape(
            input,
            revoke
              ? ['action', 'clientId', 'revision']
              : ['action', 'clientId', 'revision', 'redirectUris'],
          ) ||
          !validId(input.clientId) ||
          !rev(input.revision)
        )
          return fail('Invalid client operation');
        const id = input.clientId,
          expected = input.revision,
          existing = await tx.get<Managed>(this.realm, collection, id);
        if (this.config.spec.clients.some((c) => c.clientId === id))
          return fail('Bootstrap clients are host managed', 403);
        if (
          action === 'client-create'
            ? existing || expected !== 0
            : !existing || existing.revision !== expected || existing.client.enabled === false
        )
          return fail('Client changed or revoked', 409);
        if (action === 'client-create' && (await this.clients(tx)).length >= 200)
          return fail('Runtime client capacity reached', 409);
        const redirectUris = revoke
          ? existing!.client.redirectUris!
          : validateRedirectUris(input.redirectUris);
        if (!redirectUris.length) return fail('At least one exact redirect URI required');
        const client: RealmClient = {
          clientId: id,
          enabled: !revoke,
          accessType: 'public',
          protocol: 'openid-connect',
          pkce: 'S256',
          grants: { authorizationCode: true, refreshToken: true },
          redirectUris,
        };
        const revision = expected + 1;
        await tx.put(this.realm, collection, { id, revision, client });
        result = { id, revision };
      } else if (action === 'member-add' || action === 'member-remove') {
        if (
          !shape(input, ['action', 'organizationId', 'userId', 'revision']) ||
          !validId(input.organizationId) ||
          !validId(input.userId) ||
          !rev(input.revision)
        )
          return fail('Invalid membership operation');
        if (!this.config.spec.organizations?.enabled) return fail('Organizations disabled', 403);
        const org = await tx.get<Org>(this.realm, 'organizations', input.organizationId),
          user = await tx.get<RealmUser>(this.realm, 'users', input.userId);
        if (!org || org.archived || !user) return fail('Organization or user unavailable', 404);
        if ((org.revision ?? 0) !== input.revision) return fail('Membership changed', 409);
        const suspended = Object.hasOwn(org.suspendedMembers ?? {}, user.id);
        if (suspended)
          return fail('Suspended membership must be managed by organization administration', 409);
        const existing = Object.hasOwn(org.members, user.id) ? org.members[user.id] : undefined;
        if (
          user.id === org.ownerId ||
          (existing && existing !== 'org-member') ||
          user.roles.some((r) => r !== 'member') ||
          user.groups.length
        )
          return fail('Privileged membership is host managed', 403);
        if (
          action === 'member-add' &&
          (!user.enabled ||
            existing ||
            Object.keys(org.members).length + Object.keys(org.suspendedMembers ?? {}).length >= 500)
        )
          return fail('Membership unavailable', 409);
        if (action === 'member-remove' && existing !== 'org-member')
          return fail('Membership unavailable', 409);
        const members = { ...org.members };
        if (action === 'member-add')
          Object.defineProperty(members, user.id, {
            value: 'org-member',
            enumerable: true,
            writable: true,
            configurable: true,
          });
        else delete members[user.id];
        const revision = input.revision + 1;
        await tx.put(this.realm, 'organizations', { ...org, members, revision });
        if (action === 'member-remove')
          await removeOrganizationTeamMember(tx, this.realm, org.id, user.id);
        // Invalidate old user sessions and pending invitations in the same realm transaction.
        for (const session of await tx.list<{ id: string; userId: string; revoked?: boolean }>(
          this.realm,
          'sessions',
        ))
          if (session.userId === user.id && !session.revoked)
            await tx.put(this.realm, 'sessions', { ...session, revoked: true });
        for (const invite of await tx.list<{ id: string; orgId: string; email: string }>(
          this.realm,
          'org-invitations',
        ))
          if (invite.orgId === org.id && invite.email === user.email)
            await tx.delete(this.realm, 'org-invitations', invite.id);
        result = { id: org.id, revision };
      } else return fail('Unknown administrative action');
      await tx.put(this.realm, audit, {
        id: operationId,
        fingerprint,
        actor,
        action,
        at: this.now(),
        target: result.id,
        ...(typeof input.userId === 'string' && { userId: input.userId }),
        result,
      });
      return result;
    });
  }
}
