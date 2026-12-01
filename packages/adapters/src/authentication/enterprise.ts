import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Store, AuthenticationAdapter } from '@saplings/sdk';
import { createHttp, credential, json, record, type HttpOptions } from '../internal/http.js';

type Membership = NonNullable<Awaited<ReturnType<AuthenticationAdapter['verifyAccessToken']>>>;
const random = () => randomBytes(32).toString('base64url');
const hash = (value: string) => createHash('sha256').update(value).digest('base64url');
const valid = (value: string, prefix: string) =>
  typeof value === 'string' && value.startsWith(prefix) && /^[A-Za-z0-9_]{1,128}$/.test(value);
const opaque = (value: string) => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);

/** WorkOS brokered SAML/OIDC login; the host sets secure binding/session cookies. */
export function createWorkosEnterpriseSso(
  options: HttpOptions & {
    store: Store;
    tenantId: string;
    organizationId: string;
    connectionId: string;
    clientId: string;
    clientSecret: () => string | Promise<string>;
    redirectUri: string;
    resolveMembership(profile: {
      subject: string;
      organization: string;
    }): Promise<Membership | undefined>;
  },
) {
  const redirect = new URL(options.redirectUri);
  if (
    !options.store.transaction ||
    !options.tenantId ||
    options.tenantId.startsWith('__sapling_') ||
    !valid(options.organizationId, 'org_') ||
    !valid(options.connectionId, 'conn_') ||
    !valid(options.clientId, 'client_') ||
    redirect.protocol !== 'https:' ||
    redirect.username ||
    redirect.password ||
    redirect.search ||
    redirect.hash
  )
    throw new Error('Invalid enterprise SSO settings');
  const request = createHttp(options);
  const tenant = options.tenantId;
  const collection = 'enterprise-sso-flows';
  return {
    async begin() {
      const state = random();
      const binding = random();
      const verifier = random();
      await options.store.put(tenant, collection, {
        id: hash(state),
        binding: hash(binding),
        verifier,
        expiresAt: Date.now() + 300000,
      });
      const url = new URL('https://api.workos.com/sso/authorize');
      url.search = new URLSearchParams({
        client_id: options.clientId,
        connection: options.connectionId,
        redirect_uri: redirect.href,
        response_type: 'code',
        state,
        code_challenge: hash(verifier),
        code_challenge_method: 'S256',
      }).toString();
      return { url: url.href, binding, maxAgeSeconds: 300 };
    },
    async complete(input: { state: string; binding: string; code: string }) {
      if (
        !opaque(input.state) ||
        !opaque(input.binding) ||
        typeof input.code !== 'string' ||
        !input.code ||
        input.code.length > 2048
      )
        throw new Error('Invalid SSO callback');
      const id = hash(input.state);
      const flow = await options.store.transaction!(tenant, async (tx) => {
        const saved = await tx.get<{ binding: string; verifier: string; expiresAt: number }>(
          tenant,
          collection,
          id,
        );
        if (
          !saved ||
          saved.expiresAt <= Date.now() ||
          !opaque(saved.binding) ||
          !timingSafeEqual(Buffer.from(saved.binding), Buffer.from(hash(input.binding)))
        )
          throw new Error('SSO state rejected');
        await tx.delete(tenant, collection, id);
        return saved;
      });
      const response = await request('https://api.workos.com/sso/token', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          client_id: options.clientId,
          client_secret: credential(await options.clientSecret()),
          grant_type: 'authorization_code',
          code: input.code,
          code_verifier: flow.verifier,
        }),
      });
      const profile = record((await json(response)).profile);
      if (
        profile.organization_id !== options.organizationId ||
        profile.connection_id !== options.connectionId ||
        typeof profile.id !== 'string' ||
        !valid(profile.id, 'prof_')
      )
        throw new Error('SSO organization or connection mismatch');
      const member = await options.resolveMembership({
        subject: profile.id,
        organization: options.organizationId,
      });
      if (!member || member.tenantId !== tenant || !member.userId)
        throw new Error('Enterprise membership denied');
      return member;
    },
  };
}

export interface DirectoryMembership {
  subject: string;
  active: boolean;
  updatedAt: number;
}
/** WorkOS-managed SCIM directory user reconciliation, with host-owned local membership updates. */
export function createWorkosDirectorySync(
  options: HttpOptions & {
    store: Store;
    tenantId: string;
    organizationId: string;
    directoryId: string;
    apiKey: () => string | Promise<string>;
    applyMembership(tx: Store, tenantId: string, user: DirectoryMembership): Promise<void>;
  },
) {
  if (
    !options.store.transaction ||
    !options.tenantId ||
    options.tenantId.startsWith('__sapling_') ||
    !valid(options.organizationId, 'org_') ||
    !valid(options.directoryId, 'directory_')
  )
    throw new Error('Invalid directory configuration');
  const request = createHttp(options);
  return {
    async syncUser(userId: string, signal?: AbortSignal) {
      if (!valid(userId, 'directory_user_')) throw new Error('Invalid directory user');
      const data = await json(
        await request(
          'https://api.workos.com/directories/' + options.directoryId + '/users/' + userId,
          { headers: { authorization: 'Bearer ' + credential(await options.apiKey()) } },
          signal,
        ),
      );
      if (
        data.id !== userId ||
        data.directory_id !== options.directoryId ||
        data.organization_id !== options.organizationId ||
        !['active', 'inactive', 'suspended'].includes(String(data.state))
      )
        throw new Error('Directory user mismatch or unsupported state');
      const updatedAt = Date.parse(String(data.updated_at));
      if (!Number.isFinite(updatedAt)) throw new Error('Invalid directory revision');
      const user = { subject: userId, active: data.state === 'active', updatedAt };
      return options.store.transaction!(options.tenantId, async (tx) => {
        const key = hash(options.directoryId + ':' + userId);
        const previous = await tx.get<DirectoryMembership>(
          options.tenantId,
          'enterprise-directory-revisions',
          key,
        );
        if (previous && previous.updatedAt >= user.updatedAt) return { applied: false };
        await options.applyMembership(tx, options.tenantId, user);
        await tx.put(options.tenantId, 'enterprise-directory-revisions', { id: key, ...user });
        return { applied: true };
      });
    },
  };
}
