import {
  createHmac,
  createHash,
  hkdfSync,
  randomBytes,
  randomUUID,
  generateKeyPairSync,
  createSign,
  createVerify,
  timingSafeEqual,
  type KeyObject,
} from 'node:crypto';
import { IdentityError, validateRealmConfig, loadRealmConfig, period } from './config.js';
import { MemoryIdentityStore } from './store.js';
import { invalidateOrganizationMemberCredentials } from './organization-member-credentials.js';
import {
  organizationAuditCorrelation,
  withOrganizationAuditCorrelation,
} from './organization-audit-context.js';
import {
  activeProjectBindings,
  isProjectBindingAction,
  projectBindingOperation,
} from './organization-project-bindings.js';
import {
  isOrganizationServiceAccountAction,
  organizationServiceAccountOperation,
  verifyOrganizationServiceAccount,
  organizationHasActiveServiceAccounts,
} from './organization-service-accounts.js';
import {
  enqueueInvitationDelivery,
  flushInvitationDeliveries,
  type InvitationDeliveryState,
} from './organization-invitation-delivery.js';
import {
  isOrganizationTeamAction,
  organizationHasActiveTeams,
  organizationTeamOperation,
  removeOrganizationTeamMember,
} from './organization-teams.js';
import { KingsmanRuntimeAdmin, type RuntimeClient } from './runtime-admin.js';
export { KingsmanRuntimeAdmin } from './runtime-admin.js';
import type {
  RealmConfig,
  RealmClient,
  IdentityStore,
  IdentityDependencies,
  RealmPasswordHasher,
  RealmUser,
  TokenSet,
  AuthPrincipal,
} from './types.js';
export type * from './types.js';
export type { OrganizationInvitationDelivery } from './organization-invitation-delivery.js';
export { startOrganizationInvitationWorker } from './organization-invitation-delivery.js';
export { platformRealmStore } from './platform-realm-store.js';
export { IdentityError, validateRealmConfig, loadRealmConfig, MemoryIdentityStore };
export { validateRedirectUris } from './config.js';
const digest = (v: string) => createHash('sha256').update(v).digest('hex');
const opaque = () => randomBytes(32).toString('base64url');
const comparisonKey = randomBytes(32);
const safeEqual = (a: string, b: string) =>
  timingSafeEqual(
    createHmac('sha256', comparisonKey).update(a).digest(),
    createHmac('sha256', comparisonKey).update(b).digest(),
  );
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
const parse = (v: string) =>
  JSON.parse(Buffer.from(v, 'base64url').toString('utf8')) as Record<string, unknown>;
const asStr = (v: unknown, label: string, max = 200) => {
  if (typeof v !== 'string' || !v.trim() || v.length > max)
    throw new IdentityError('INVALID_INPUT', `Invalid ${label}`);
  return v;
};
interface Session {
  id: string;
  userId: string;
  clientId?: string;
  createdAt: number;
  idleUntil: number;
  expiresAt: number;
  idleMs?: number;
  /** Set only after a verified second factor; never refreshed by session renewal. */
  mfaAt?: number;
  revoked?: boolean;
}
type OrganizationActor = {
  session: Session;
  userId: string;
  proof?: {
    digest: string;
    expiresAt: number;
    clientId: string;
    revision: number;
    requireMfa: boolean;
  };
};
interface Credential {
  id: string;
  hash: string;
  history: string[];
  changedAt: number;
}
interface Action {
  id: string;
  userId: string;
  purpose: string;
  expiresAt: number;
}
interface AuthCode {
  id: string;
  userId: string;
  sessionId: string;
  clientId: string;
  redirectUri: string;
  clientRevision?: number;
  challenge: string;
  scope: string;
  nonce?: string;
  expiresAt: number;
}
interface Refresh {
  id: string;
  family: string;
  userId: string;
  sessionId?: string;
  clientId: string;
  scope: string;
  expiresAt: number;
  familyExpiresAt?: number;
  clientRevision?: number;
  used?: boolean;
}
interface OrgInvitation {
  id: string;
  publicId?: string;
  orgId: string;
  email: string;
  expiresAt: number;
  createdBy?: string;
  delivery?: InvitationDeliveryState;
}
interface Org {
  id: string;
  name: string;
  ownerId: string;
  domains: string[];
  members: Record<string, string>;
  suspendedMembers?: Record<string, string>;
  archived?: boolean;
  revision?: number;
  createdAt: number;
}
export class IdentityPlatform {
  readonly config: RealmConfig;
  readonly store: IdentityStore;
  readonly runtimeAdmin: KingsmanRuntimeAdmin;
  private now: () => number;
  private signer: { privateKey: KeyObject; publicKey: KeyObject; kid: string };
  private readonly hasher?: RealmPasswordHasher;
  private readonly sessionKey: Buffer;
  private readonly sessionPrefix: string;
  constructor(
    config: RealmConfig,
    readonly deps: IdentityDependencies = {},
  ) {
    this.config = validateRealmConfig(config);
    this.store = deps.store ?? new MemoryIdentityStore();
    this.now = deps.now ?? Date.now;
    this.runtimeAdmin = new KingsmanRuntimeAdmin(this.config, this.store, this.now);
    this.hasher = deps.passwordHasher;
    if (deps.passwordHasher && deps.passwordHasher.algorithm !== 'argon2id')
      throw new IdentityError('INSECURE_HASHER', 'Argon2id credential adapter required');
    if (
      config.metadata.environment === 'production' &&
      (!deps.store ||
        deps.store instanceof MemoryIdentityStore ||
        !deps.signingKey ||
        !deps.passwordHasher)
    )
      throw new IdentityError(
        'INSECURE_CONFIG',
        'Production requires persistent store, stable signing key and Argon2id hasher',
      );
    if (!deps.signingKey && config.metadata.environment === 'production')
      throw new IdentityError('SIGNER_REQUIRED', 'Production key provider required');
    if (
      config.metadata.environment === 'production' &&
      config.spec.identityProviders?.some((x) => x.enabled)
    )
      throw new IdentityError(
        'FEDERATION_REQUIRED',
        'Configured identity provider is not implemented; disable it or integrate an approved broker before production',
        503,
      );
    const keys = deps.signingKey ?? generateKeyPairSync('rsa', { modulusLength: 2048 });
    if (
      keys.publicKey.asymmetricKeyType !== 'rsa' ||
      keys.privateKey.asymmetricKeyType !== 'rsa' ||
      (keys.publicKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048
    )
      throw new IdentityError('INSECURE_KEY', 'RSA 2048+ required');
    const proof = randomBytes(32);
    const signature = createSign('RSA-SHA256').update(proof).sign(keys.privateKey);
    if (!createVerify('RSA-SHA256').update(proof).verify(keys.publicKey, signature))
      throw new IdentityError('INSECURE_KEY', 'Signing key pair does not match');
    const kid =
      deps.signingKey?.kid ??
      digest(keys.publicKey.export({ type: 'spki', format: 'der' }).toString('base64')).slice(
        0,
        24,
      );
    this.signer = { ...keys, kid };
    // Domain-separated from RSA signing; identical realm/signing keys work across replicas.
    // A signing-key rotation or migration from unkeyed IDs requires reauthentication.
    this.sessionKey = Buffer.from(
      hkdfSync(
        'sha256',
        keys.privateKey.export({ type: 'pkcs8', format: 'der' }),
        this.realm,
        'saplings/kingsman/session-id/v2',
        32,
      ),
    );
    const version = createHmac('sha256', this.sessionKey)
      .update('session-key-version')
      .digest('hex')
      .slice(0, 16);
    this.sessionPrefix = 'v2-' + version + '-';
  }
  private sessionId(token: string) {
    return this.sessionPrefix + createHmac('sha256', this.sessionKey).update(token).digest('hex');
  }
  get realm() {
    return this.config.metadata.name;
  }
  get issuer() {
    return this.config.spec.frontend.issuer;
  }
  get capabilities() {
    return {
      supported: [
        'realm-config',
        'users',
        'local-password',
        'hashed-actions',
        'session-revocation',
        'RS256-JWT',
        'JWKS',
        'authorization-code-PKCE-S256',
        'client-credentials-client-secret',
        'refresh-rotation-replay-protection',
        'groups',
        'realm-roles',
        'organization-membership',
        'organization-invitation',
        'TOTP-SHA256',
      ],
      integrationRequired: [
        'argon2id-hasher',
        'breached-password-check',
        'email-delivery',
        'persistent-session-store',
        'stable-KMS-signing-key',
        'key-rotation',
        'external-IdP',
        'google',
        'SAML',
        'LDAP',
        'WebAuthn',
        'private-key-jwt',
        'DPoP',
        'theme-rendering',
        'SMTP',
        'SIEM',
      ],
    };
  }
  private checkActive() {
    if (this.config.spec.state && this.config.spec.state !== 'active')
      throw new IdentityError('REALM_DISABLED', 'Realm is disabled', 403);
  }
  private async emit(type: string, fields: Record<string, unknown>) {
    await this.deps.onEvent?.(type, { realm: this.realm, ...fields });
  }
  private async hashPassword(password: string, user: string, email: string) {
    if (!this.hasher)
      throw new IdentityError('HASHER_REQUIRED', 'Argon2id implementation not configured', 503);
    const p = this.config.spec.security.passwordPolicy;
    const length = [...password].length;
    if (
      length < p.minLength ||
      length > (p.maxLength ?? 128) ||
      (p.notUsername && password.toLowerCase().includes(user.toLowerCase())) ||
      (p.notEmail && password.toLowerCase().includes(email.split('@')[0].toLowerCase()))
    )
      throw new IdentityError('PASSWORD_POLICY', 'Password does not meet policy', 422);
    for (const [name, regex] of [
      ['digits', /\d/g],
      ['uppercase', /[A-Z]/g],
      ['lowercase', /[a-z]/g],
      ['symbols', /[^\p{L}\p{N}\s]/gu],
    ] as const)
      if ((password.match(regex)?.length ?? 0) < (p.require?.[name] ?? 0))
        throw new IdentityError('PASSWORD_POLICY', 'Password does not meet policy', 422);
    if (p.breachedPasswordCheck) {
      if (!this.deps.breachedPassword)
        throw new IdentityError(
          'BREACH_CHECK_REQUIRED',
          'Breached-password checker unavailable',
          503,
        );
      if (await this.deps.breachedPassword(password))
        throw new IdentityError('PASSWORD_POLICY', 'Password is not allowed', 422);
    }
    return this.hasher.hash(password);
  }
  private findUser = async (login: string) => {
    const id = await this.store.get<{ id: string; userId: string }>(
      this.realm,
      'user-index',
      digest(login.toLowerCase()),
    );
    return id ? this.store.get<RealmUser>(this.realm, 'users', id.userId) : undefined;
  };
  async registerUser(input: {
    username: string;
    email: string;
    password: string;
    attributes?: Record<string, unknown>;
  }) {
    this.checkActive();
    const r = this.config.spec.registration;
    if (!r?.enabled)
      throw new IdentityError('REGISTRATION_DISABLED', 'Registration is disabled', 403);
    const username = asStr(input.username, 'username', 150).trim().toLowerCase(),
      email = asStr(input.email, 'email', 320).trim().toLowerCase();
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      (r.allowedEmailDomains?.length && !r.allowedEmailDomains.includes(email.split('@')[1]))
    )
      throw new IdentityError('INVALID_EMAIL', 'Email domain not allowed', 422);
    if (r.verifyEmail && !this.deps.sendAction)
      throw new IdentityError(
        'DELIVERY_REQUIRED',
        'Email verification delivery not configured',
        503,
      );
    const encrypted = await this.hashPassword(input.password, username, email),
      id = randomUUID(),
      groups = [...(this.config.spec.defaultGroups ?? [])],
      roles = [...(this.config.spec.roles?.defaultRoles ?? [])];
    const attributes = input.attributes ?? {};
    const rules = this.config.spec.userProfile?.attributes ?? [];
    for (const [key, v] of Object.entries(attributes)) {
      const rule = rules.find((a) => a.name === key);
      if (
        [
          'id',
          'username',
          'email',
          'emailVerified',
          'roles',
          'groups',
          'enabled',
          'createdAt',
        ].includes(key) ||
        !rule ||
        !rule.permissions?.edit?.includes('user') ||
        typeof v !== 'string' ||
        v.length > 1000
      )
        throw new IdentityError('INVALID_PROFILE', 'Profile attribute not user-editable', 422);
      const len = (rule.validations?.length ?? {}) as { max?: number };
      if (len.max && v.length > len.max)
        throw new IdentityError('INVALID_PROFILE', 'Profile attribute exceeds limit', 422);
      const pattern = (rule.validations?.pattern ?? {}) as { regex?: string };
      if (pattern.regex && !new RegExp(pattern.regex).test(v))
        throw new IdentityError('INVALID_PROFILE', 'Profile attribute invalid', 422);
    }
    const user: RealmUser = {
      id,
      username,
      email,
      emailVerified: !r.verifyEmail,
      roles,
      groups,
      enabled: true,
      createdAt: this.now(),
      ...attributes,
    };
    await this.store.transaction(this.realm, async (tx) => {
      for (const key of [username, email])
        if (await tx.get(this.realm, 'user-index', digest(key)))
          throw new IdentityError('ACCOUNT_EXISTS', 'Account exists', 409);
      await tx.put(this.realm, 'users', user);
      await tx.put(this.realm, 'credentials', {
        id,
        hash: encrypted,
        history: [],
        changedAt: this.now(),
      });
      for (const key of [username, email])
        await tx.put(this.realm, 'user-index', { id: digest(key), userId: id });
    });
    await this.emit('REGISTER', { userId: id });
    if (r.verifyEmail) await this.issueAction(id, 'VERIFY_EMAIL', period('12h', 43200000));
    return this.publicUser(user);
  }
  /**
   * Trusted platform host entry point for invitation-only account enrollment.
   * Independent email proof is mandatory: the organization admin may also know
   * the invitation code. Never expose a caller-supplied verified-email flag.
   * This does not enable public registration or issue a session.
   */
  async provisionInvitedUser(input: {
    code: string;
    username: string;
    password: string;
    emailProof: string;
  }) {
    this.checkActive();
    const verify = this.deps.verifyInvitedEmail;
    if (
      !this.config.spec.organizations?.enabled ||
      !this.config.spec.organizations.invitations?.enabled ||
      !verify
    )
      throw new IdentityError(
        'PROVISIONING_DISABLED',
        'Invited user provisioning not configured',
        503,
      );
    const invalid = () => new IdentityError('INVALID_INVITE', 'Invitation invalid', 401);
    if (
      typeof input.code !== 'string' ||
      !/^[A-Za-z0-9_-]{43}$/.test(input.code) ||
      typeof input.emailProof !== 'string' ||
      !input.emailProof ||
      input.emailProof.length > 8192 ||
      typeof input.password !== 'string' ||
      input.password.length > 1024
    )
      throw invalid();
    const key = digest(input.code);
    const invite = await this.store.get<OrgInvitation>(this.realm, 'org-invitations', key);
    if (!invite || invite.expiresAt <= this.now()) throw invalid();
    const email = invite.email.toLowerCase();
    const username = asStr(input.username, 'username', 150).trim().toLowerCase();
    if (!username) throw invalid();
    if (
      !(await verify({
        realm: this.realm,
        organizationId: invite.orgId,
        email,
        proof: input.emailProof,
      }))
    )
      throw invalid();
    const hash = await this.hashPassword(input.password, username, email);
    return this.store.transaction(this.realm, async (tx) => {
      const current = await tx.get<OrgInvitation>(this.realm, 'org-invitations', key);
      const org = await tx.get<Org>(this.realm, 'organizations', invite.orgId);
      const domain = email.split('@')[1] ?? '';
      const allowed = this.config.spec.registration?.allowedEmailDomains;
      if (
        !current ||
        current.email.toLowerCase() !== email ||
        current.orgId !== invite.orgId ||
        current.expiresAt <= this.now() ||
        !org ||
        org.archived ||
        (allowed?.length && !allowed.includes(domain)) ||
        (this.config.spec.organizations?.invitations?.allowedEmailDomainsFromOrg &&
          !org.domains.some((entry) => entry.toLowerCase() === domain)) ||
        Object.keys(org.members).length + Object.keys(org.suspendedMembers ?? {}).length >= 500
      )
        throw invalid();
      for (const value of [username, email])
        if (await tx.get(this.realm, 'user-index', digest(value)))
          throw new IdentityError('ACCOUNT_EXISTS', 'Account exists', 409);
      const user: RealmUser = {
        id: randomUUID(),
        username,
        email,
        emailVerified: true,
        enabled: true,
        roles: [],
        groups: [],
        createdAt: this.now(),
      };
      await tx.put(this.realm, 'users', user);
      await tx.put(this.realm, 'credentials', {
        id: user.id,
        hash,
        history: [],
        changedAt: this.now(),
      });
      for (const value of [username, email])
        await tx.put(this.realm, 'user-index', { id: digest(value), userId: user.id });
      await tx.put(this.realm, 'organizations', {
        ...org,
        revision: (org.revision ?? 0) + 1,
        members: { ...org.members, [user.id]: 'org-member' },
      });
      await tx.delete(this.realm, 'org-invitations', key);
      await this.organizationAudit(tx, org.id, user.id, 'invitation.provision', user.id);
      return { user: this.publicUser(user), organizationId: org.id, role: 'org-member' as const };
    });
  }

  private publicUser(user: RealmUser) {
    const allowed = new Set(
      (this.config.spec.userProfile?.attributes ?? [])
        .filter((a) => a.permissions?.view?.includes('user') && !a.sensitive)
        .map((a) => a.name),
    );
    return Object.fromEntries(
      Object.entries(user).filter(
        ([k]) =>
          [
            'id',
            'username',
            'email',
            'emailVerified',
            'roles',
            'groups',
            'enabled',
            'createdAt',
          ].includes(k) || allowed.has(k),
      ),
    ) as Partial<RealmUser>;
  }
  private async issueAction(
    userId: string,
    purpose: 'VERIFY_EMAIL' | 'RESET_PASSWORD' | 'INVITE',
    ttlMs: number,
  ) {
    const user = await this.store.get<RealmUser>(this.realm, 'users', userId);
    if (!user || !this.deps.sendAction)
      throw new IdentityError('DELIVERY_REQUIRED', 'Action delivery not configured', 503);
    const token = opaque(),
      id = digest(token);
    await this.store.put(this.realm, 'action-tokens', {
      id,
      userId,
      purpose,
      expiresAt: this.now() + ttlMs,
    });
    await this.deps.sendAction({
      type: purpose,
      userId,
      email: user.email,
      token,
      realm: this.realm,
    });
    return { issued: true };
  }
  async verifyEmail(token: string) {
    const id = digest(asStr(token, 'token', 200));
    const result = await this.store.transaction(this.realm, async (tx) => {
      const a = await tx.get<Action>(this.realm, 'action-tokens', id);
      if (!a || a.purpose !== 'VERIFY_EMAIL' || a.expiresAt <= this.now())
        throw new IdentityError('INVALID_TOKEN', 'Invalid or expired verification token', 401);
      const user = await tx.get<RealmUser>(this.realm, 'users', a.userId);
      if (!user || !user.enabled) throw new IdentityError('INVALID_TOKEN', 'User unavailable', 401);
      await tx.delete(this.realm, 'action-tokens', id);
      await tx.put(this.realm, 'users', { ...user, emailVerified: true });
      return user.id;
    });
    await this.emit('VERIFY_EMAIL', { userId: result });
    return { verified: true };
  }
  async requestPasswordReset(email: string) {
    const user = await this.findUser(asStr(email, 'email', 320));
    if (user && this.config.spec.registration?.resetPasswordAllowed)
      await this.issueAction(user.id, 'RESET_PASSWORD', period('15m', 900000));
    return { accepted: true };
  }
  async resetPassword(token: string, password: string) {
    const id = digest(asStr(token, 'token', 200)),
      a = await this.store.get<Action>(this.realm, 'action-tokens', id);
    if (!a || a.purpose !== 'RESET_PASSWORD' || a.expiresAt <= this.now())
      throw new IdentityError('INVALID_TOKEN', 'Invalid reset token', 401);
    const user = await this.store.get<RealmUser>(this.realm, 'users', a.userId);
    if (!user) throw new IdentityError('INVALID_TOKEN', 'Account not found', 401);
    const current = await this.store.get<Credential>(this.realm, 'credentials', user.id);
    if (current && this.hasher) {
      for (const prior of [current.hash, ...current.history])
        if (await this.hasher.verify(prior, password))
          throw new IdentityError('PASSWORD_HISTORY', 'Recent password cannot be reused', 422);
    }
    const encrypted = await this.hashPassword(password, user.username, user.email);
    await this.store.transaction(this.realm, async (tx) => {
      const tokenRow = await tx.get<Action>(this.realm, 'action-tokens', id);
      if (!tokenRow || tokenRow.expiresAt <= this.now())
        throw new IdentityError('INVALID_TOKEN', 'Reset already used', 401);
      const old = await tx.get<Credential>(this.realm, 'credentials', user.id);
      if (!old) throw new IdentityError('INVALID_CREDENTIAL', 'Credential missing', 401);
      await tx.put(this.realm, 'credentials', {
        id: user.id,
        hash: encrypted,
        history: [old.hash, ...old.history].slice(
          0,
          this.config.spec.security.passwordPolicy.history ?? 5,
        ),
        changedAt: this.now(),
      });
      await tx.delete(this.realm, 'action-tokens', id);
      for (const session of await tx.list<Session>(this.realm, 'sessions'))
        if (session.userId === user.id)
          await tx.put(this.realm, 'sessions', { ...session, revoked: true });
    });
    await this.emit('RESET_PASSWORD', { userId: user.id });
    return { reset: true };
  }
  /** Trusted host-only lookup of current enabled user roles; no credential or token is returned. */
  async currentUserRoles(userId: string) {
    if (typeof userId !== 'string' || !userId || userId.length > 200) return undefined;
    const user = await this.store.get<RealmUser>(this.realm, 'users', userId);
    if (!user?.enabled || (this.config.spec.registration?.verifyEmail && !user.emailVerified))
      return undefined;
    return this.effectiveRoles(user);
  }
  private effectiveRoles(user: RealmUser) {
    const roles = new Set(user.roles);
    const find = (
      path: string,
      groups: NonNullable<RealmConfig['spec']['groups']>,
      prefix = '',
    ) => {
      for (const g of groups) {
        const full = prefix + '/' + g.name;
        if (path === full) for (const role of g.roles?.realm ?? []) roles.add(role);
        if (g.children?.length) find(path, g.children, full);
      }
    };
    for (const group of user.groups) find(group, this.config.spec.groups ?? []);
    const defs = this.config.spec.roles?.realm ?? [];
    for (let i = 0; i < defs.length; i++)
      for (const r of defs)
        if (roles.has(r.name)) for (const c of r.composites?.realm ?? []) roles.add(c);
    return [...roles];
  }
  private totp(secret: string, at: number) {
    const p = this.config.spec.security.otpPolicy,
      step = period(p?.period ?? '30s', 30000),
      digits = p?.digits ?? 6,
      buf = Buffer.alloc(8);
    buf.writeBigUInt64BE(BigInt(Math.floor(at / step)));
    const result = createHmac(
        p?.algorithm === 'SHA1' ? 'sha1' : 'sha256',
        Buffer.from(secret, 'base64url'),
      )
        .update(buf)
        .digest(),
      offset = result.at(-1)! & 15;
    return String((result.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits).padStart(digits, '0');
  }
  private async verifyTotp(user: RealmUser, otp?: string) {
    const roles = this.effectiveRoles(user);
    const required = this.config.spec.authenticationFlows?.some((flow) =>
      flow.steps.some(
        (step) =>
          step.authenticator === 'otp-form' &&
          (step.requirement === 'required' ||
            (step.requirement === 'conditional' &&
              step.condition?.type === 'user-role' &&
              roles.includes(String(step.condition.role)))),
      ),
    );
    if (!required) return false;
    const p = this.config.spec.security.otpPolicy,
      digits = p?.digits ?? 6,
      lookAhead = p?.lookAhead ?? 1,
      stepMs = period(p?.period ?? '30s', 30000);
    if (
      !Number.isSafeInteger(digits) ||
      digits < 6 ||
      digits > 8 ||
      !Number.isSafeInteger(lookAhead) ||
      lookAhead < 0 ||
      lookAhead > 2
    )
      throw new IdentityError('INVALID_MFA_POLICY', 'Unsupported OTP security settings', 503);
    const stored = await this.store.get<{ secret?: string; sealed?: string }>(
      this.realm,
      'mfa-totp',
      user.id,
    );
    if (!stored || typeof otp !== 'string' || !new RegExp(`^[0-9]{${digits}}$`).test(otp))
      throw new IdentityError('MFA_REQUIRED', 'Additional authentication required', 401);
    const secret = stored.sealed
      ? await this.deps.totpCipher?.decrypt(user.id, stored.sealed)
      : this.config.metadata.environment === 'production'
        ? undefined
        : stored.secret;
    if (!secret)
      throw new IdentityError(
        'MFA_KEY_PROVIDER_REQUIRED',
        'Encrypted TOTP storage adapter required',
        503,
      );
    let matchedStep: number | undefined;
    for (let offset = -lookAhead; offset <= lookAhead; offset++)
      if (safeEqual(this.totp(secret, this.now() + offset * stepMs), otp)) {
        matchedStep = Math.floor(this.now() / stepMs) + offset;
        break;
      }
    if (matchedStep === undefined)
      throw new IdentityError('MFA_REQUIRED', 'Additional authentication required', 401);
    const step = matchedStep;
    await this.store.transaction(this.realm, async (tx) => {
      const previous = await tx.get<{ id: string; step: number }>(
        this.realm,
        'mfa-replays',
        user.id,
      );
      if (previous && previous.step >= step)
        throw new IdentityError('MFA_REPLAY', 'One-time code was already used', 401);
      await tx.put(this.realm, 'mfa-replays', { id: user.id, step });
    });
    return true;
  }
  /** Privileged enrollment requires caller to verify identity/step-up before using this API. Secret must be protected by the store. */
  async configureTotp(userId: string, secret: string) {
    if (this.config.metadata.environment === 'production' && !this.deps.totpCipher)
      throw new IdentityError(
        'MFA_KEY_PROVIDER_REQUIRED',
        'Encrypted TOTP storage adapter required',
        503,
      );
    asStr(secret, 'TOTP secret');
    const stored = this.deps.totpCipher
      ? { sealed: await this.deps.totpCipher.encrypt(userId, secret) }
      : { secret };
    await this.store.put(this.realm, 'mfa-totp', { id: userId, ...stored });
    return { configured: true };
  }
  /** Reserve a bounded in-flight attempt under the store transaction so parallel guesses cannot bypass lockout. */
  private async reserveLoginAttempt(key: string): Promise<string> {
    const reservation = randomUUID();
    const policy = this.config.spec.security.bruteForce;
    await this.store.transaction(this.realm, async (tx) => {
      const now = this.now();
      const current = await tx.get<{
        id: string;
        failures: number;
        until: number;
        permanent?: boolean;
        pending?: Record<string, number>;
      }>(this.realm, 'login-attempts', key);
      const pending = Object.fromEntries(
        Object.entries(current?.pending ?? {}).filter(([, expires]) => expires > now),
      );
      if (
        current?.permanent ||
        (current && current.until > now) ||
        (policy?.enabled &&
          Object.keys(pending).length >=
            Math.max(1, (policy.failureFactor ?? 5) - (current?.failures ?? 0)))
      )
        throw new IdentityError('ACCOUNT_LOCKED', 'Account temporarily unavailable', 429);
      pending[reservation] = now + 120_000;
      await tx.put(this.realm, 'login-attempts', {
        id: key,
        failures: current?.failures ?? 0,
        until: current?.until ?? 0,
        permanent: current?.permanent ?? false,
        pending,
      });
    });
    return reservation;
  }
  private async finishLoginAttempt(
    key: string,
    reservation: string,
    result: 'success' | 'failure' | 'neutral',
  ): Promise<void> {
    const policy = this.config.spec.security.bruteForce;
    await this.store.transaction(this.realm, async (tx) => {
      const current = await tx.get<{
        id: string;
        failures: number;
        until: number;
        permanent?: boolean;
        pending?: Record<string, number>;
      }>(this.realm, 'login-attempts', key);
      if (!current?.pending?.[reservation]) return;
      delete current.pending[reservation];
      if (result === 'success') {
        current.failures = 0;
        current.until = 0;
        current.permanent = false;
      } else if (result === 'failure') {
        current.failures++;
        const factor = policy?.failureFactor ?? 5;
        if (policy?.enabled && current.failures >= factor) {
          const wait = Math.min(
            period(policy.waitIncrement ?? '1m', 60000) * (current.failures - factor + 1),
            period(policy.maxWait ?? '15m', 900000),
          );
          current.until = this.now() + wait;
        }
        if (policy?.permanentLockoutAfter && current.failures >= policy.permanentLockoutAfter)
          current.permanent = true;
      }
      await tx.put(this.realm, 'login-attempts', current);
    });
  }
  async authenticatePassword(input: {
    login: string;
    password: string;
    otp?: string;
    rememberMe?: boolean;
  }) {
    this.checkActive();
    if (!this.hasher)
      throw new IdentityError('HASHER_REQUIRED', 'Argon2id hasher not configured', 503);
    const login = asStr(input.login, 'login').toLowerCase();
    const key = digest(login);
    const reservation = await this.reserveLoginAttempt(key);
    let outcome: 'success' | 'failure' | 'neutral' = 'neutral';
    try {
      const user = await this.findUser(login);
      const cred = user && (await this.store.get<Credential>(this.realm, 'credentials', user.id));
      const valid =
        !!user?.enabled && !!cred && (await this.hasher.verify(cred.hash, input.password));
      if (!valid) {
        outcome = 'failure';
        await this.emit('LOGIN_ERROR', { reason: 'invalid-credentials' });
        throw new IdentityError('INVALID_CREDENTIALS', 'Invalid credentials', 401);
      }
      if (this.config.spec.registration?.verifyEmail && !user.emailVerified)
        throw new IdentityError('VERIFY_EMAIL_REQUIRED', 'Email verification required', 403);
      let mfaVerified: boolean;
      try {
        mfaVerified = await this.verifyTotp(user, input.otp);
      } catch (error) {
        if (
          input.otp !== undefined &&
          error instanceof IdentityError &&
          (error.code === 'MFA_REQUIRED' || error.code === 'MFA_REPLAY')
        )
          outcome = 'failure';
        throw error;
      }
      outcome = 'success';
      const session = await this.openSession(
        user.id,
        input.rememberMe ?? false,
        undefined,
        mfaVerified ? this.now() : undefined,
      );
      await this.emit('LOGIN', { userId: user.id });
      return { sessionId: session.id, user: this.publicUser(user) };
    } finally {
      await this.finishLoginAttempt(key, reservation, outcome);
    }
  }
  private async openSession(
    userId: string,
    remember: boolean,
    attemptKey?: string,
    mfaAt?: number,
  ) {
    const now = this.now(),
      settings =
        remember && this.config.spec.sessions.rememberMe?.enabled
          ? this.config.spec.sessions.rememberMe
          : this.config.spec.sessions.sso,
      id = opaque(),
      idleMs = period(settings.idle, 1800000),
      session: Session = {
        id: this.sessionId(id),
        userId,
        createdAt: now,
        ...(mfaAt !== undefined && { mfaAt }),
        idleMs,
        idleUntil: now + idleMs,
        expiresAt: now + period(settings.max, 36000000),
      };
    await this.store.transaction(this.realm, async (tx) => {
      if (attemptKey) {
        const attempt = await tx.get<{ until: number; permanent?: boolean }>(
          this.realm,
          'login-attempts',
          attemptKey,
        );
        if (attempt?.permanent || (attempt && attempt.until > this.now()))
          throw new IdentityError('ACCOUNT_LOCKED', 'Account temporarily unavailable', 429);
        await tx.delete(this.realm, 'login-attempts', attemptKey);
      }
      await tx.put(this.realm, 'sessions', session);
    });
    return { id };
  }
  async sessionUser(sessionToken: string) {
    return this.store.transaction(this.realm, async (tx) => {
      const session = await tx.get<Session>(this.realm, 'sessions', this.sessionId(sessionToken));
      if (
        !session ||
        session.revoked ||
        session.idleUntil <= this.now() ||
        session.expiresAt <= this.now()
      )
        throw new IdentityError('SESSION_EXPIRED', 'Session invalid', 401);
      const user = await tx.get<RealmUser>(this.realm, 'users', session.userId);
      if (!user?.enabled) throw new IdentityError('SESSION_EXPIRED', 'Session user invalid', 401);
      const idle = session.idleMs ?? period(this.config.spec.sessions.sso.idle, 1800000),
        next = { ...session, idleUntil: Math.min(session.expiresAt, this.now() + idle) };
      await tx.put(this.realm, 'sessions', next);
      return { session: next, user };
    });
  }
  async revokeSession(token: string) {
    const id = this.sessionId(token);
    await this.store.transaction(this.realm, async (tx) => {
      const session = await tx.get<Session>(this.realm, 'sessions', id);
      if (session) await tx.put(this.realm, 'sessions', { ...session, revoked: true });
    });
    return { revoked: true };
  }
  async authorizeCode(input: {
    sessionId: string;
    clientId: string;
    redirectUri: string;
    codeChallenge: string;
    scope?: string;
    nonce?: string;
    state: string;
  }) {
    this.checkActive();
    const { user, session } = await this.sessionUser(input.sessionId),
      client = await this.runtimeAdmin.client(input.clientId);
    if (!client.grants?.authorizationCode || !client.redirectUris?.includes(input.redirectUri))
      throw new IdentityError('INVALID_CLIENT', 'Client redirect/grant rejected', 401);
    if (!/^[a-zA-Z0-9_-]{43}$/.test(input.codeChallenge) || !input.state || input.state.length < 8)
      throw new IdentityError('PKCE_REQUIRED', 'S256 PKCE and state required', 400);
    const scopes = new Set([
      ...(client.scopes?.default ?? this.config.spec.defaultClientScopes?.default ?? []),
      ...(client.scopes?.optional ?? []),
      'openid',
    ]);
    const requested = (input.scope ?? 'openid').split(' ').filter(Boolean);
    if (!requested.includes('openid') || requested.some((s) => !scopes.has(s)))
      throw new IdentityError('INVALID_SCOPE', 'Scope is not permitted', 400);
    const token = opaque(),
      row: AuthCode = {
        id: digest(token),
        userId: user.id,
        sessionId: session.id,
        clientId: input.clientId,
        clientRevision: client.runtimeRevision,
        redirectUri: input.redirectUri,
        challenge: input.codeChallenge,
        scope: requested.join(' '),
        nonce: input.nonce,
        expiresAt: this.now() + period(this.config.spec.tokens.authorizationCode?.ttl, 60000),
      };
    await this.store.put(this.realm, 'authorization-codes', row);
    return { code: token, state: input.state };
  }
  private async checkClient(client: RealmClient, secret?: string) {
    if (client.accessType === 'public') return;
    if (client.authenticator !== 'client-secret')
      throw new IdentityError(
        'CLIENT_AUTH_UNSUPPORTED',
        'Private-key-JWT/mTLS requires external authenticator',
        503,
      );
    if (!secret || !client.secret || !this.deps.resolveSecret)
      throw new IdentityError('INVALID_CLIENT', 'Client authentication required', 401);
    const expected = await this.deps.resolveSecret(client.secret);
    if (!expected || !safeEqual(expected, secret))
      throw new IdentityError('INVALID_CLIENT', 'Invalid client authentication', 401);
  }
  private jwt(payload: Record<string, unknown>) {
    const header = b64({ typ: 'JWT', alg: 'RS256', kid: this.signer.kid }),
      encoded = b64(payload),
      message = header + '.' + encoded;
    return (
      message +
      '.' +
      createSign('RSA-SHA256')
        .update(message)
        .end()
        .sign(this.signer.privateKey)
        .toString('base64url')
    );
  }
  jwks() {
    const jwk = this.signer.publicKey.export({ format: 'jwk' }) as Record<string, unknown>;
    return { keys: [{ ...jwk, alg: 'RS256', use: 'sig', kid: this.signer.kid }] };
  }
  discovery() {
    const base = this.issuer,
      oidc = base + '/protocol/openid-connect';
    return {
      issuer: base,
      authorization_endpoint: oidc + '/auth',
      token_endpoint: oidc + '/token',
      userinfo_endpoint: oidc + '/userinfo',
      jwks_uri: oidc + '/certs',
      revocation_endpoint: oidc + '/revoke',
      introspection_endpoint: oidc + '/introspect',
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token', 'client_credentials'],
      code_challenge_methods_supported: ['S256'],
      subject_types_supported: ['public'],
      id_token_signing_alg_values_supported: ['RS256'],
      token_endpoint_auth_methods_supported: ['client_secret_post', 'none'],
    };
  }
  private async issue(
    user: RealmUser,
    client: RuntimeClient,
    scope: string,
    sessionId?: string,
    nonce?: string,
    refreshFamily?: string,
    refreshFamilyExpiresAt?: number,
  ): Promise<TokenSet> {
    if (
      (await this.runtimeAdmin.client(client.clientId)).runtimeRevision !== client.runtimeRevision
    )
      throw new IdentityError('INVALID_CLIENT', 'Client revision changed', 401);
    const session = sessionId
      ? await this.store.get<Session>(this.realm, 'sessions', sessionId)
      : undefined;
    const verifiedMfa =
      session?.userId === user.id &&
      !session.revoked &&
      typeof session.mfaAt === 'number' &&
      session.mfaAt <= this.now()
        ? session.mfaAt
        : undefined;
    const orgs = (await this.store.list<Org>(this.realm, 'organizations'))
      .filter((o) => !o.archived && Object.hasOwn(o.members, user.id))
      .slice(0, 100)
      .map((o) => ({ id: o.id, name: o.name, roles: [o.members[user.id]] }));
    const now = Math.floor(this.now() / 1000),
      ttl = Math.max(
        1,
        Math.floor(
          period(
            client.overrides?.accessToken?.ttl ?? this.config.spec.tokens.accessToken.ttl,
            300000,
          ) / 1000,
        ),
      ),
      roles = this.effectiveRoles(user),
      groups = user.groups,
      base = {
        iss: this.issuer,
        sub: user.id,
        iat: now,
        realm: this.realm,
        tenantId: this.realm,
        client_id: client.clientId,
        client_revision: client.runtimeRevision,
        roles,
        groups,
        organizations: orgs,
        scope,
      },
      aud = client.clientAudienceOnly ? [client.clientId] : ['school-platform', client.clientId],
      access = this.jwt({
        ...base,
        aud,
        exp: now + ttl,
        jti: randomUUID(),
        sid: sessionId,
        token_use: 'access',
      }),
      id = this.jwt({
        ...base,
        aud: client.clientId,
        exp: now + Math.floor(period(this.config.spec.tokens.idToken?.ttl, 300000) / 1000),
        email: user.email,
        email_verified: user.emailVerified,
        preferred_username: user.username,
        ...(verifiedMfa !== undefined && {
          auth_time: Math.floor(verifiedMfa / 1000),
          amr: ['pwd', 'otp', 'mfa'],
        }),
        nonce,
        token_use: 'id',
      }),
      out: TokenSet = {
        access_token: access,
        id_token: id,
        token_type: 'Bearer',
        expires_in: ttl,
        scope,
      };
    if (client.grants?.refreshToken && sessionId) {
      const refresh = opaque(),
        family = refreshFamily ?? randomUUID();
      await this.store.transaction(this.realm, async (tx) => {
        if (
          (await this.runtimeAdmin.client(client.clientId, tx)).runtimeRevision !==
          client.runtimeRevision
        )
          throw new IdentityError('INVALID_CLIENT', 'Client revision changed', 401);
        const current = await tx.get<Session>(this.realm, 'sessions', sessionId);
        const account = await tx.get<RealmUser>(this.realm, 'users', user.id);
        const at = this.now();
        const revoked = await tx.get<{ revoked: boolean }>(this.realm, 'refresh-families', family);
        if (
          !current ||
          !current.id.startsWith(this.sessionPrefix) ||
          current.userId !== user.id ||
          current.revoked ||
          current.idleUntil <= at ||
          current.expiresAt <= at ||
          !account?.enabled ||
          revoked?.revoked ||
          (refreshFamilyExpiresAt !== undefined && refreshFamilyExpiresAt <= at)
        )
          throw new IdentityError('INVALID_GRANT', 'Refresh denied or token family revoked', 401);
        await tx.put(this.realm, 'refresh-tokens', {
          id: digest(refresh),
          family,
          userId: user.id,
          sessionId,
          clientId: client.clientId,
          clientRevision: client.runtimeRevision,
          scope,
          expiresAt: Math.min(
            this.now() + period(this.config.spec.tokens.refreshToken.ttl, 2592000000),
            refreshFamilyExpiresAt ?? Number.MAX_SAFE_INTEGER,
          ),
          familyExpiresAt:
            refreshFamilyExpiresAt ??
            this.now() + period(this.config.spec.tokens.refreshToken.ttl, 2592000000),
        });
      });
      out.refresh_token = refresh;
    }
    return out;
  }
  async exchangeCode(input: {
    clientId: string;
    clientSecret?: string;
    code: string;
    redirectUri: string;
    codeVerifier: string;
  }) {
    this.checkActive();
    const client = await this.runtimeAdmin.client(input.clientId);
    await this.checkClient(client, input.clientSecret);
    if (!client.grants?.authorizationCode || !/^[-._~a-zA-Z0-9]{43,128}$/.test(input.codeVerifier))
      throw new IdentityError('INVALID_GRANT', 'Invalid authorization grant', 401);
    const id = digest(input.code),
      result = await this.store.transaction(this.realm, async (tx) => {
        const row = await tx.get<AuthCode>(this.realm, 'authorization-codes', id);
        if (
          !row ||
          row.expiresAt <= this.now() ||
          row.clientId !== client.clientId ||
          (row.clientRevision ?? 0) !== client.runtimeRevision ||
          (await this.runtimeAdmin.client(client.clientId, tx)).runtimeRevision !==
            client.runtimeRevision ||
          !client.redirectUris?.includes(input.redirectUri) ||
          row.redirectUri !== input.redirectUri ||
          !safeEqual(
            row.challenge,
            createHash('sha256').update(input.codeVerifier).digest('base64url'),
          )
        )
          throw new IdentityError('INVALID_GRANT', 'Invalid/expired authorization code', 401);
        const session = await tx.get<Session>(this.realm, 'sessions', row.sessionId),
          user = await tx.get<RealmUser>(this.realm, 'users', row.userId);
        if (
          !session ||
          !session.id.startsWith(this.sessionPrefix) ||
          session.revoked ||
          session.idleUntil <= this.now() ||
          session.expiresAt <= this.now() ||
          !user?.enabled
        )
          throw new IdentityError('INVALID_GRANT', 'Session expired', 401);
        await tx.delete(this.realm, 'authorization-codes', id);
        return { row, user };
      });
    return this.issue(
      result.user,
      client,
      result.row.scope,
      result.row.sessionId,
      result.row.nonce,
    );
  }
  async refresh(input: { clientId: string; clientSecret?: string; refreshToken: string }) {
    this.checkActive();
    const client = await this.runtimeAdmin.client(input.clientId);
    await this.checkClient(client, input.clientSecret);
    if (!client.grants?.refreshToken)
      throw new IdentityError('UNAUTHORIZED_CLIENT', 'Refresh grant disabled', 403);
    const id = digest(input.refreshToken),
      now = this.now();
    const claim = await this.store.transaction(this.realm, async (tx) => {
      const r = await tx.get<Refresh>(this.realm, 'refresh-tokens', id);
      if (
        !r ||
        r.clientId !== client.clientId ||
        (r.clientRevision ?? 0) !== client.runtimeRevision ||
        (await this.runtimeAdmin.client(client.clientId, tx)).runtimeRevision !==
          client.runtimeRevision
      )
        return { error: true };
      const family = await tx.get<{ revoked: boolean }>(this.realm, 'refresh-families', r.family);
      if (r.used || family?.revoked) {
        await tx.put(this.realm, 'refresh-families', { id: r.family, revoked: true });
        if (r.sessionId) {
          const session = await tx.get<Session>(this.realm, 'sessions', r.sessionId);
          if (session) await tx.put(this.realm, 'sessions', { ...session, revoked: true });
        }
        return { error: true };
      }
      if (r.expiresAt <= now || (r.familyExpiresAt ?? r.expiresAt) <= now) return { error: true };
      const session = r.sessionId && (await tx.get<Session>(this.realm, 'sessions', r.sessionId));
      if (
        !session ||
        !session.id.startsWith(this.sessionPrefix) ||
        session.revoked ||
        session.idleUntil <= now ||
        session.expiresAt <= now
      )
        return { error: true };
      const user = await tx.get<RealmUser>(this.realm, 'users', r.userId);
      if (!user?.enabled) return { error: true };
      await tx.put(this.realm, 'refresh-tokens', { ...r, used: true });
      return {
        user,
        scope: r.scope,
        sessionId: r.sessionId,
        family: r.family,
        familyExpiresAt: r.familyExpiresAt ?? r.expiresAt,
      };
    });
    if ('error' in claim)
      throw new IdentityError('INVALID_GRANT', 'Refresh denied or token family revoked', 401);
    return this.issue(
      claim.user!,
      client,
      claim.scope!,
      claim.sessionId,
      undefined,
      claim.family,
      claim.familyExpiresAt,
    );
  }
  async clientCredentials(input: { clientId: string; clientSecret: string; scope?: string }) {
    this.checkActive();
    const c = await this.runtimeAdmin.client(input.clientId);
    if (!c.grants?.clientCredentials || c.accessType !== 'confidential')
      throw new IdentityError('UNAUTHORIZED_CLIENT', 'Client credentials disabled', 403);
    await this.checkClient(c, input.clientSecret);
    const requested = (input.scope ?? 'openid').split(/\s+/).filter(Boolean);
    if (
      !requested.length ||
      requested.length > 20 ||
      requested.some(
        (x) => !['openid', ...(c.scopes?.default ?? []), ...(c.scopes?.optional ?? [])].includes(x),
      )
    )
      throw new IdentityError('INVALID_SCOPE', 'Client scope not allowed', 400);
    const user: RealmUser = {
      id: 'service:' + c.clientId,
      username: c.clientId,
      email: '',
      emailVerified: true,
      groups: [],
      roles: (c.serviceAccount?.roles as { realm?: string[] } | undefined)?.realm ?? [],
      enabled: true,
      createdAt: this.now(),
    };
    const token = await this.issue(
      user,
      { ...c, grants: { clientCredentials: true } },
      requested.join(' '),
    );
    delete token.id_token;
    return token;
  }
  async verifyAccessToken(
    token: string,
    options: { audiences?: string[]; clockSkewMs?: number } = {},
  ) {
    this.checkActive();
    const [a, b, signature, ...extra] = token.split('.');
    if (!a || !b || !signature || extra.length || token.length > 16384)
      throw new IdentityError('INVALID_TOKEN', 'Invalid JWT', 401);
    let header: Record<string, unknown>, payload: AuthPrincipal;
    try {
      header = parse(a);
      payload = parse(b) as unknown as AuthPrincipal;
    } catch {
      throw new IdentityError('INVALID_TOKEN', 'Malformed JWT', 401);
    }
    if (
      header.alg !== 'RS256' ||
      header.kid !== this.signer.kid ||
      header.typ !== 'JWT' ||
      !createVerify('RSA-SHA256')
        .update(a + '.' + b)
        .end()
        .verify(this.signer.publicKey, Buffer.from(signature, 'base64url'))
    )
      throw new IdentityError('INVALID_TOKEN', 'JWT signature rejected', 401);
    const now = Math.floor(this.now() / 1000),
      skew = Math.min(Math.max(0, Math.floor((options.clockSkewMs ?? 0) / 1000)), 60);
    if (
      payload.iss !== this.issuer ||
      payload.tenantId !== this.realm ||
      payload.token_use !== 'access' ||
      !payload.sub ||
      typeof payload.exp !== 'number' ||
      payload.exp <= now - skew ||
      typeof payload.iat !== 'number' ||
      payload.iat > now + skew
    )
      throw new IdentityError('INVALID_TOKEN', 'JWT claim rejected', 401);
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (options.audiences?.length && !options.audiences.some((x) => aud.includes(x)))
      throw new IdentityError('INVALID_AUDIENCE', 'Invalid JWT audience', 401);
    if (await this.store.get<{ id: string }>(this.realm, 'access-revocations', digest(token)))
      throw new IdentityError('TOKEN_REVOKED', 'Access token revoked', 401);
    const tokenClient = await this.runtimeAdmin.client(payload.client_id);
    if (tokenClient.runtimeRevision !== (payload.client_revision ?? 0))
      throw new IdentityError('INVALID_CLIENT', 'Token client is disabled', 401);
    if (tokenClient.clientAudienceOnly && (aud.length !== 1 || aud[0] !== tokenClient.clientId))
      throw new IdentityError('INVALID_AUDIENCE', 'Exact client audience required', 401);
    if (payload.sid) {
      const s = await this.store.get<Session>(this.realm, 'sessions', String(payload.sid));
      if (
        !s ||
        !s.id.startsWith(this.sessionPrefix) ||
        s.revoked ||
        s.userId !== payload.sub ||
        s.idleUntil <= this.now() ||
        s.expiresAt <= this.now()
      )
        throw new IdentityError('SESSION_EXPIRED', 'Access session revoked', 401);
      const user = await this.store.get<RealmUser>(this.realm, 'users', s.userId);
      if (!user?.enabled) throw new IdentityError('SESSION_EXPIRED', 'Account disabled', 401);
    }
    return payload;
  }
  /** Native realm session inventory. Session handles are not bearer tokens. */
  async listMySessions(sessionToken: string, after?: string) {
    if (after !== undefined && (typeof after !== 'string' || after.length > 200))
      throw new IdentityError('INVALID_INPUT', 'Invalid session cursor');
    const { session, user } = await this.sessionUser(sessionToken);
    return this.store.transaction(this.realm, async (tx) => {
      const current = await tx.get<Session>(this.realm, 'sessions', session.id);
      const account = await tx.get<RealmUser>(this.realm, 'users', user.id);
      const now = this.now();
      if (
        !current ||
        current.userId !== user.id ||
        current.revoked ||
        current.expiresAt <= now ||
        current.idleUntil <= now ||
        !account?.enabled
      )
        throw new IdentityError('SESSION_EXPIRED', 'Session invalid', 401);
      const rows = (await tx.list<Session>(this.realm, 'sessions'))
        .filter(
          (item) =>
            item.userId === user.id &&
            item.id.startsWith(this.sessionPrefix) &&
            !item.revoked &&
            item.expiresAt > now &&
            item.idleUntil > now &&
            (!after || item.id > after),
        )
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .slice(0, 51);
      const items = rows.slice(0, 50).map((item) => ({
        id: item.id,
        current: item.id === current.id,
        createdAt: item.createdAt,
        expiresAt: item.expiresAt,
        idleUntil: item.idleUntil,
      }));
      return { items, next: rows.length > 50 ? items[49]!.id : null };
    });
  }
  /** Revoke another session belonging to the same currently authenticated realm user. */
  async revokeMySession(sessionToken: string, sessionId: string) {
    if (
      typeof sessionId !== 'string' ||
      sessionId.length > 200 ||
      !sessionId.startsWith(this.sessionPrefix)
    )
      throw new IdentityError('INVALID_INPUT', 'Invalid session handle');
    const { session, user } = await this.sessionUser(sessionToken);
    if (session.id === sessionId)
      throw new IdentityError('INVALID_INPUT', 'Use sign out for the current session');
    return this.store.transaction(this.realm, async (tx) => {
      const current = await tx.get<Session>(this.realm, 'sessions', session.id);
      const account = await tx.get<RealmUser>(this.realm, 'users', user.id);
      const now = this.now();
      if (
        !current ||
        current.userId !== user.id ||
        current.revoked ||
        current.expiresAt <= now ||
        current.idleUntil <= now ||
        !account?.enabled
      )
        throw new IdentityError('SESSION_EXPIRED', 'Session invalid', 401);
      const target = await tx.get<Session>(this.realm, 'sessions', sessionId);
      if (!target || target.userId !== user.id)
        throw new IdentityError('FORBIDDEN', 'Session unavailable', 403);
      if (!target.revoked) await tx.put(this.realm, 'sessions', { ...target, revoked: true });
      return { revoked: true };
    });
  }

  /** Only memberships of the authenticated native realm user, never a host-wide directory. */
  async listMyOrganizations(sessionToken: string, after?: string) {
    if (!this.config.spec.organizations?.enabled)
      throw new IdentityError('ORGANIZATIONS_DISABLED', 'Organizations disabled', 403);
    if (after !== undefined && (typeof after !== 'string' || after.length > 200))
      throw new IdentityError('INVALID_INPUT', 'Invalid organization cursor');
    const { user, session } = await this.sessionUser(sessionToken);
    return this.store.transaction(this.realm, async (tx) => {
      const current = await tx.get<Session>(this.realm, 'sessions', session.id);
      const account = await tx.get<RealmUser>(this.realm, 'users', user.id);
      if (
        !current ||
        current.userId !== user.id ||
        current.revoked ||
        current.expiresAt <= this.now() ||
        current.idleUntil <= this.now() ||
        !account?.enabled
      )
        throw new IdentityError('SESSION_EXPIRED', 'Session invalid', 401);
      const rows = (await tx.list<Org>(this.realm, 'organizations'))
        .filter(
          (org) =>
            !org.archived && Object.hasOwn(org.members, user.id) && (!after || org.id > after),
        )
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .slice(0, 51);
      const items = rows.slice(0, 50).map((org) => ({
        id: org.id,
        name: org.name,
        role: org.members[user.id]!,
        revision: org.revision ?? 0,
      }));
      return { items, next: rows.length > 50 ? items[49]!.id : null };
    });
  }
  async createOrganization(ownerSession: string, name: string) {
    const { user } = await this.sessionUser(ownerSession);
    if (!this.config.spec.organizations?.enabled)
      throw new IdentityError('ORGANIZATIONS_DISABLED', 'Organizations disabled', 403);
    const id = randomUUID(),
      row: Org = {
        id,
        name: asStr(name, 'organization name', 100),
        ownerId: user.id,
        domains: [],
        members: { [user.id]: 'org-owner' },
        createdAt: this.now(),
      };
    await this.store.put(this.realm, 'organizations', row);
    return { id, name: row.name };
  }
  private async assertOrganizationActor(
    tx: IdentityStore,
    session: Session,
    userId: string,
    proof?: OrganizationActor['proof'],
  ) {
    if (!this.config.spec.organizations?.enabled)
      throw new IdentityError('ORGANIZATIONS_DISABLED', 'Organizations disabled', 403);
    const current = await tx.get<Session>(this.realm, 'sessions', session.id);
    const account = await tx.get<RealmUser>(this.realm, 'users', userId);
    const now = this.now();
    if (
      !current ||
      current.userId !== userId ||
      current.revoked ||
      current.expiresAt <= now ||
      current.idleUntil <= now ||
      !account?.enabled
    )
      throw new IdentityError('SESSION_EXPIRED', 'Session invalid', 401);
    if (
      proof &&
      (proof.expiresAt <= now ||
        (await tx.get(this.realm, 'access-revocations', proof.digest)) ||
        (await this.runtimeAdmin.client(proof.clientId, tx)).runtimeRevision !== proof.revision)
    )
      throw new IdentityError('SESSION_EXPIRED', 'Access token invalid', 401);
    if (
      proof?.requireMfa &&
      (typeof current.mfaAt !== 'number' || current.mfaAt > now || now - current.mfaAt > 300000)
    )
      throw new IdentityError('MFA_REQUIRED', 'Fresh native MFA required', 403);
    return current;
  }
  private async organizationAdministrator(
    tx: IdentityStore,
    session: Session,
    userId: string,
    orgId: string,
    proof?: OrganizationActor['proof'],
    requireAdmin = true,
  ) {
    await this.assertOrganizationActor(tx, session, userId, proof);
    const org = await tx.get<Org>(this.realm, 'organizations', asStr(orgId, 'organization id'));
    if (
      !org ||
      org.archived ||
      !Object.hasOwn(org.members, userId) ||
      (requireAdmin && !['org-owner', 'org-admin'].includes(org.members[userId]!))
    )
      throw new IdentityError('FORBIDDEN', 'Organization administration denied', 403);
    return org;
  }
  /** Admin-only, bounded native organization directory. Never returns realm-wide users. */
  async listOrganizationMembers(
    sessionToken: string,
    orgId: string,
    after?: string,
    search?: string,
  ) {
    const { user, session } = await this.sessionUser(sessionToken);
    return this.organizationMembers({ session, userId: user.id }, orgId, after, search);
  }
  private async organizationMembers(
    actor: OrganizationActor,
    orgId: string,
    after?: string,
    search?: string,
  ) {
    if (after !== undefined && (typeof after !== 'string' || after.length > 200))
      throw new IdentityError('INVALID_INPUT', 'Invalid member cursor');
    if (search !== undefined && (typeof search !== 'string' || search.length > 100))
      throw new IdentityError('INVALID_INPUT', 'Invalid member search');
    const term = search?.trim().toLowerCase() ?? '';
    return this.store.transaction(this.realm, async (tx) => {
      const org = await this.organizationAdministrator(
        tx,
        actor.session,
        actor.userId,
        orgId,
        actor.proof,
      );
      const suspended = org.suspendedMembers ?? {};
      const ids = [...new Set([...Object.keys(org.members), ...Object.keys(suspended)])]
        .filter((id) => !after || id > after)
        .sort();
      const items = [];
      for (const id of ids) {
        const member = await tx.get<RealmUser>(this.realm, 'users', id);
        const role = Object.hasOwn(org.members, id) ? org.members[id]! : suspended[id]!;
        if (
          term &&
          ![id, role, member?.username, member?.email].some((value) =>
            value?.toLowerCase().includes(term),
          )
        )
          continue;
        items.push({
          id,
          role,
          suspended: Object.hasOwn(suspended, id),
          owner: org.ownerId === id,
          username: member?.username ?? null,
          email: member?.email ?? null,
          emailVerified: member?.emailVerified === true,
          enabled: member?.enabled === true,
        });
        if (items.length === 51) break;
      }
      return {
        items: items.slice(0, 50),
        revision: org.revision ?? 0,
        next: items.length > 50 ? items[49]!.id : null,
        invitationDomains: this.config.spec.organizations?.invitations?.allowedEmailDomainsFromOrg
          ? (org.domains ?? [])
          : null,
      };
    });
  }
  async inviteOrganization(ownerSession: string, orgId: string, email: string) {
    const { user, session } = await this.sessionUser(ownerSession);
    return this.organizationInvite({ session, userId: user.id }, orgId, email);
  }
  private async organizationInvite(actor: OrganizationActor, orgId: string, email: string) {
    if (
      typeof email !== 'string' ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    )
      throw new IdentityError('INVALID_INPUT', 'Invalid invitation email');
    const recipient = email.toLowerCase();
    if (!this.config.spec.organizations?.invitations?.enabled)
      throw new IdentityError('FORBIDDEN', 'Invitations disabled', 403);
    return this.store.transaction(this.realm, async (tx) => {
      const org = await this.organizationAdministrator(
        tx,
        actor.session,
        actor.userId,
        orgId,
        actor.proof,
      );
      if (
        this.config.spec.organizations?.invitations?.allowedEmailDomainsFromOrg &&
        !(org.domains ?? []).some((domain) => domain.toLowerCase() === recipient.split('@')[1])
      )
        throw new IdentityError('FORBIDDEN', 'Invitation domain not allowed', 403);
      const now = this.now();
      const invites = (await tx.list<OrgInvitation>(this.realm, 'org-invitations')).filter(
        (invite) => invite.orgId === org.id,
      );
      // Reissue atomically invalidates any previous token for this email and organization.
      for (const invite of invites)
        if (invite.email === recipient || invite.expiresAt <= now)
          await tx.delete(this.realm, 'org-invitations', invite.id);
      if (
        invites.filter((invite) => invite.email !== recipient && invite.expiresAt > now).length >=
        500
      )
        throw new IdentityError('LIMIT', 'Organization invitation limit reached', 429);
      const code = opaque();
      const invitationId = randomUUID();
      const expiresAt = now + period(this.config.spec.organizations?.invitations?.ttl, 259200000);
      await tx.put(this.realm, 'org-invitations', {
        id: digest(code),
        publicId: invitationId,
        orgId: org.id,
        email: recipient,
        expiresAt,
        createdBy: actor.userId,
        ...(this.deps.organizationInvitationDelivery && {
          delivery: enqueueInvitationDelivery(
            this.deps.organizationInvitationDelivery,
            this.realm,
            invitationId,
            code,
            now,
          ),
        }),
      });
      await this.organizationAudit(tx, org.id, actor.userId, 'invitation.issue', invitationId);
      return { token: code, invitationId, expiresAt };
    });
  }
  /** Trusted host worker entry point; never expose this method to browser clients. */
  async flushOrganizationInvitationDelivery() {
    const port = this.deps.organizationInvitationDelivery;
    if (!port)
      throw new IdentityError('DELIVERY_REQUIRED', 'Invitation delivery not configured', 503);
    return flushInvitationDeliveries(this.store, this.realm, port, this.now);
  }
  /** List revocable invitation handles, not bearer tokens or token digests. */
  async listOrganizationInvitations(sessionToken: string, orgId: string, after?: string) {
    const { user, session } = await this.sessionUser(sessionToken);
    return this.organizationInvitations({ session, userId: user.id }, orgId, after);
  }
  private async organizationInvitations(actor: OrganizationActor, orgId: string, after?: string) {
    if (after !== undefined && (typeof after !== 'string' || after.length > 200))
      throw new IdentityError('INVALID_INPUT', 'Invalid invitation cursor');
    return this.store.transaction(this.realm, async (tx) => {
      const org = await this.organizationAdministrator(
        tx,
        actor.session,
        actor.userId,
        orgId,
        actor.proof,
      );
      const now = this.now();
      const rows = (await tx.list<OrgInvitation>(this.realm, 'org-invitations'))
        .filter(
          (invite) =>
            invite.orgId === org.id &&
            invite.expiresAt > now &&
            invite.publicId &&
            (!after || invite.publicId > after),
        )
        .sort((a, b) => (a.publicId! < b.publicId! ? -1 : a.publicId! > b.publicId! ? 1 : 0))
        .slice(0, 51);
      const items = rows.slice(0, 50).map((invite) => ({
        id: invite.publicId!,
        email: invite.email,
        expiresAt: invite.expiresAt,
        ...(invite.delivery && { deliveryStatus: invite.delivery.status }),
      }));
      return { items, next: rows.length > 50 ? items[49]!.id : null };
    });
  }
  async revokeOrganizationInvitation(sessionToken: string, orgId: string, invitationId: string) {
    const { user, session } = await this.sessionUser(sessionToken);
    return this.organizationRevokeInvite({ session, userId: user.id }, orgId, invitationId);
  }
  private async organizationRevokeInvite(
    actor: OrganizationActor,
    orgId: string,
    invitationId: string,
  ) {
    if (typeof invitationId !== 'string' || !/^[0-9a-f-]{36}$/.test(invitationId))
      throw new IdentityError('INVALID_INPUT', 'Invalid invitation handle');
    return this.store.transaction(this.realm, async (tx) => {
      const org = await this.organizationAdministrator(
        tx,
        actor.session,
        actor.userId,
        orgId,
        actor.proof,
      );
      const invite = (await tx.list<OrgInvitation>(this.realm, 'org-invitations')).find(
        (item) => item.orgId === org.id && item.publicId === invitationId,
      );
      if (!invite) throw new IdentityError('NOT_FOUND', 'Invitation unavailable', 404);
      await tx.delete(this.realm, 'org-invitations', invite.id);
      await this.organizationAudit(tx, org.id, actor.userId, 'invitation.revoke', invitationId);
      return { revoked: true };
    });
  }
  private async organizationAudit(
    tx: IdentityStore,
    organizationId: string,
    actor: string,
    action: string,
    target: string,
  ) {
    await tx.put(this.realm, 'organization-admin-audit', {
      id: randomUUID(),
      organizationId,
      actor,
      action,
      target,
      at: this.now(),
      ...organizationAuditCorrelation(),
    });
  }
  private async organizationChangeMember(
    actor: OrganizationActor,
    orgId: string,
    input: Record<string, unknown>,
  ) {
    const target = asStr(input.userId, 'member id');
    const expected = input.revision;
    if (typeof expected !== 'number' || !Number.isSafeInteger(expected) || expected < 0)
      throw new IdentityError('INVALID_INPUT', 'Invalid organization revision');
    const action = input.action;
    const nextRole = input.role;
    if (
      !['member-remove', 'member-role', 'member-suspend', 'member-reactivate'].includes(
        String(action),
      ) ||
      (action === 'member-role' && nextRole !== 'org-member' && nextRole !== 'org-admin')
    )
      throw new IdentityError('INVALID_INPUT', 'Invalid membership action');
    return this.store.transaction(this.realm, async (tx) => {
      const org = await this.organizationAdministrator(
        tx,
        actor.session,
        actor.userId,
        orgId,
        actor.proof,
      );
      if ((org.revision ?? 0) !== expected)
        throw new IdentityError('CONFLICT', 'Organization changed', 409);
      const suspended = { ...org.suspendedMembers };
      const isSuspended = Object.hasOwn(suspended, target);
      const activeRole = Object.hasOwn(org.members, target) ? org.members[target] : undefined;
      const currentRole = isSuspended ? suspended[target] : activeRole;
      if (
        !currentRole ||
        target === org.ownerId ||
        target === actor.userId ||
        (currentRole !== 'org-member' && currentRole !== 'org-admin') ||
        ((action === 'member-role' || currentRole === 'org-admin') && org.ownerId !== actor.userId)
      )
        throw new IdentityError('FORBIDDEN', 'Protected organization membership', 403);
      if (
        (action === 'member-suspend' && isSuspended) ||
        (action === 'member-reactivate' && !isSuspended) ||
        (action === 'member-role' && isSuspended)
      )
        throw new IdentityError('CONFLICT', 'Membership status changed', 409);
      const account = await tx.get<RealmUser>(this.realm, 'users', target);
      if (
        !account ||
        ((action === 'member-role' || action === 'member-reactivate') && !account.enabled)
      )
        throw new IdentityError('NOT_FOUND', 'Member unavailable', 404);
      const members = { ...org.members };
      if (action === 'member-remove' || action === 'member-suspend') {
        delete members[target];
        if (action === 'member-remove') delete suspended[target];
        else
          Object.defineProperty(suspended, target, {
            value: currentRole,
            enumerable: true,
            writable: true,
            configurable: true,
          });
      } else {
        Object.defineProperty(members, target, {
          value: action === 'member-reactivate' ? currentRole : nextRole,
          enumerable: true,
          writable: true,
          configurable: true,
        });
        delete suspended[target];
      }
      const revision = expected + 1;
      await tx.put(this.realm, 'organizations', {
        ...org,
        members,
        suspendedMembers: suspended,
        revision,
      });
      if (action === 'member-remove' || action === 'member-suspend')
        await removeOrganizationTeamMember(tx, this.realm, org.id, target);
      await invalidateOrganizationMemberCredentials(tx, this.realm, {
        organizationId: org.id,
        userId: target,
        email: account.email,
        cancelIssuedInvites: action === 'member-remove' || action === 'member-suspend',
      });
      await this.organizationAudit(tx, org.id, actor.userId, String(action), target);
      return {
        revision,
        userId: target,
        role: Object.hasOwn(members, target) ? members[target] : null,
        suspended: Object.hasOwn(suspended, target),
      };
    });
  }
  /**
   * Host-managed confidential delegation for platform admin requests. The access token
   * must belong to an explicitly named singleton-audience public client and live user session.
   * No caller-supplied principal or native session handle is trusted.
   */
  async platformOrganizationOperation(input: {
    clientId: string;
    clientSecret?: string;
    token: string;
    organizationId: string;
    operation: Record<string, unknown>;
    /** Server-derived grant ceiling from the trusted confidential console host. */
    allowedProjects?: string[];
    /** Trusted host audit correlation only; never used to authorize a request. */
    requestId?: string;
  }) {
    return withOrganizationAuditCorrelation(input.requestId, () =>
      this.executePlatformOrganizationOperation(input),
    );
  }

  private async executePlatformOrganizationOperation(input: {
    clientId: string;
    clientSecret?: string;
    token: string;
    organizationId: string;
    operation: Record<string, unknown>;
    allowedProjects?: string[];
  }) {
    this.checkActive();
    const client = await this.runtimeAdmin.client(asStr(input.clientId, 'clientId'));
    if (client.accessType !== 'confidential' || client.administerOrganizations !== true)
      throw new IdentityError('FORBIDDEN', 'Platform administration not delegated', 403);
    await this.checkClient(client, input.clientSecret);
    const token = asStr(input.token, 'token', 16384);
    const principal = await this.verifyAccessToken(token, {
      audiences: client.introspectAccessFor,
    });
    if (
      !client.introspectAccessFor?.includes(principal.client_id) ||
      !Array.isArray(principal.aud) ||
      principal.aud.length !== 1 ||
      principal.aud[0] !== principal.client_id ||
      typeof principal.sid !== 'string'
    )
      throw new IdentityError('FORBIDDEN', 'Delegated user token required', 403);
    const session = await this.store.get<Session>(this.realm, 'sessions', principal.sid);
    if (!session || !session.id.startsWith(this.sessionPrefix))
      throw new IdentityError('SESSION_EXPIRED', 'Session invalid', 401);
    const actor: OrganizationActor = {
      session,
      userId: principal.sub,
      proof: {
        digest: digest(token),
        expiresAt: principal.exp * 1000,
        clientId: principal.client_id,
        revision: Number(principal.client_revision ?? 0),
        requireMfa: ![
          'members',
          'invitations',
          'audit',
          'teams',
          'roles',
          'access-list',
          'ownership-list',
          'ownership-detail',
          'team-search',
          'team-access-review',
          'project-access',
          'project-access-review',
          'project-role-list',
          'project-permission-list',
          'service-account-list',
          'project-binding-list',
          'invite-accept',
        ].includes(String(input.operation?.action)),
      },
    };
    const orgId = asStr(input.organizationId, 'organization id');
    const op = input.operation;
    if (!op || typeof op !== 'object' || Array.isArray(op))
      throw new IdentityError('INVALID_INPUT', 'Invalid organization operation');
    if (
      isOrganizationTeamAction(op.action) ||
      isOrganizationServiceAccountAction(op.action) ||
      isProjectBindingAction(op.action)
    ) {
      const allowedProjects = input.allowedProjects;
      if (
        !Array.isArray(allowedProjects) ||
        allowedProjects.length > 100 ||
        allowedProjects.some(
          (project) => typeof project !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(project),
        ) ||
        new Set(allowedProjects).size !== allowedProjects.length
      )
        throw new IdentityError('INVALID_INPUT', 'Invalid project ceiling');
      return this.store.transaction(this.realm, async (tx) => {
        const org = await this.organizationAdministrator(
          tx,
          session,
          actor.userId,
          orgId,
          actor.proof,
          false,
        );
        if (isProjectBindingAction(op.action)) {
          if (org.ownerId !== actor.userId)
            throw new IdentityError('FORBIDDEN', 'Organization owner required', 403);
          const current = await this.runtimeAdmin.client(client.clientId, tx);
          if (
            current.runtimeRevision !== client.runtimeRevision ||
            !current.administerOrganizations ||
            !current.introspectAccessFor?.includes(principal.client_id)
          )
            throw new IdentityError('FORBIDDEN', 'Project binding delegation changed', 403);
          return projectBindingOperation({
            tx,
            realm: this.realm,
            organizationId: org.id,
            actor: actor.userId,
            allowedProjects,
            op,
            now: this.now(),
          });
        }
        const activeBindings = await activeProjectBindings(tx, this.realm, [org.id]);
        const activeProjects = allowedProjects.filter((project) =>
          activeBindings.some(
            (binding) => binding.id === project && binding.environments.includes('shared'),
          ),
        );
        const bindingRevisions = Object.fromEntries(
          activeBindings.map((binding) => [binding.id, binding.revision]),
        );
        if (isOrganizationServiceAccountAction(op.action)) {
          if (!['org-owner', 'org-admin'].includes(org.members[actor.userId]!))
            throw new IdentityError('FORBIDDEN', 'Organization administrator required', 403);
          const current = await this.runtimeAdmin.client(client.clientId, tx);
          if (
            current.runtimeRevision !== client.runtimeRevision ||
            !current.administerOrganizations ||
            !current.introspectAccessFor?.includes(principal.client_id)
          )
            throw new IdentityError(
              'FORBIDDEN',
              'Platform service account delegation changed',
              403,
            );
          const ceiling = op.ceiling as
            { role?: unknown; projects?: Record<string, unknown> } | undefined;
          if (
            !ceiling ||
            !ceiling.projects ||
            typeof ceiling.projects !== 'object' ||
            Array.isArray(ceiling.projects)
          )
            throw new IdentityError('INVALID_INPUT', 'Invalid service account ceiling');
          const liveCeiling = {
            role: ceiling.role,
            projects: Object.fromEntries(
              activeProjects.map((project) => {
                const scopes = ceiling.projects![project];
                const live = activeBindings.find((binding) => binding.id === project)!;
                return [
                  project,
                  Array.isArray(scopes)
                    ? scopes.filter(
                        (scope) => typeof scope === 'string' && live.environments.includes(scope),
                      )
                    : [],
                ];
              }),
            ),
          };
          return organizationServiceAccountOperation({
            tx,
            realm: this.realm,
            organizationId: org.id,
            actor: actor.userId,
            client: {
              id: current.clientId,
              revision: current.runtimeRevision,
              audience: principal.client_id,
            },
            allowedProjects: activeProjects,
            op: { ...op, ceiling: liveCeiling },
            now: this.now(),
          });
        }
        return organizationTeamOperation({
          tx,
          realm: this.realm,
          org,
          actor: actor.userId,
          allowedProjects: activeProjects,
          bindingRevisions,
          op,
          now: this.now(),
        });
      });
    }
    const exact = (...keys: string[]) => {
      if (Object.keys(op).some((key) => !keys.includes(key)))
        throw new IdentityError('INVALID_INPUT', 'Unexpected organization operation field');
    };
    const cursor = () => (op.after === undefined ? undefined : asStr(op.after, 'cursor'));
    switch (op.action) {
      case 'organization-create':
        exact('action', 'name');
        return this.store.transaction(this.realm, async (tx) => {
          await this.assertOrganizationActor(tx, session, actor.userId, actor.proof);
          const configured = await this.runtimeAdmin.client(client.clientId, tx);
          const slot = configured.organizationProvisioners?.find(
            (binding) => binding.organizationId === orgId && binding.subject === actor.userId,
          );
          if (!slot)
            throw new IdentityError('FORBIDDEN', 'Organization provisioning not delegated', 403);
          if (await tx.get(this.realm, 'organizations', orgId))
            throw new IdentityError('CONFLICT', 'Organization already exists or is archived', 409);
          if ((await tx.list<Org>(this.realm, 'organizations')).length >= 200)
            throw new IdentityError('LIMIT', 'Organization capacity reached', 429);
          const row: Org = {
            id: orgId,
            name: asStr(op.name, 'organization name', 100).trim(),
            ownerId: actor.userId,
            members: { [actor.userId]: 'org-owner' },
            domains: (slot.domains ?? []).map((domain) => domain.toLowerCase()),
            revision: 1,
            createdAt: this.now(),
          };
          await tx.put(this.realm, 'organizations', row);
          await this.organizationAudit(tx, orgId, actor.userId, 'organization.create', orgId);
          return { id: row.id, name: row.name, revision: row.revision };
        });
      case 'organization-archive':
        exact('action', 'revision');
        return this.store.transaction(this.realm, async (tx) => {
          const org = await this.organizationAdministrator(
            tx,
            session,
            actor.userId,
            orgId,
            actor.proof,
          );
          const configured = await this.runtimeAdmin.client(client.clientId, tx);
          if (
            org.ownerId !== actor.userId ||
            !configured.organizationArchiveIds?.includes(orgId) ||
            !Array.isArray(input.allowedProjects) ||
            input.allowedProjects.length !== 0
          )
            throw new IdentityError(
              'FORBIDDEN',
              'Detached organization archive not delegated',
              403,
            );
          if (
            typeof op.revision !== 'number' ||
            !Number.isSafeInteger(op.revision) ||
            op.revision !== (org.revision ?? 0)
          )
            throw new IdentityError('CONFLICT', 'Organization changed', 409);
          if (
            Object.keys(org.members).length !== 1 ||
            Object.keys(org.suspendedMembers ?? {}).length !== 0 ||
            (await tx.list<OrgInvitation>(this.realm, 'org-invitations')).some(
              (invite) => invite.orgId === orgId && invite.expiresAt > this.now(),
            ) ||
            (await organizationHasActiveTeams(tx, this.realm, orgId)) ||
            (await organizationHasActiveServiceAccounts(tx, this.realm, orgId, this.now())) ||
            (await activeProjectBindings(tx, this.realm, [orgId])).length > 0
          )
            throw new IdentityError(
              'CONFLICT',
              'Remove active members, invitations, teams, service accounts and project bindings first',
              409,
            );
          const revision = op.revision + 1;
          await tx.put(this.realm, 'organizations', {
            ...org,
            members: {},
            suspendedMembers: {},
            archived: true,
            revision,
          });
          await this.organizationAudit(tx, org.id, actor.userId, 'organization.archive', org.id);
          return { id: org.id, archived: true, revision };
        });
      case 'invite-accept':
        exact('action', 'code');
        return this.acceptOrganizationInvitation(
          actor,
          asStr(op.code, 'invitation code', 200),
          orgId,
        );
      case 'organization-rename':
        exact('action', 'name', 'revision');
        return this.store.transaction(this.realm, async (tx) => {
          const org = await this.organizationAdministrator(
            tx,
            session,
            actor.userId,
            orgId,
            actor.proof,
          );
          if (org.ownerId !== actor.userId)
            throw new IdentityError('FORBIDDEN', 'Organization owner required', 403);
          if (
            typeof op.revision !== 'number' ||
            !Number.isSafeInteger(op.revision) ||
            op.revision !== (org.revision ?? 0)
          )
            throw new IdentityError('CONFLICT', 'Organization changed', 409);
          const name = asStr(op.name, 'organization name', 100).trim();
          const revision = op.revision + 1;
          await tx.put(this.realm, 'organizations', { ...org, name, revision });
          await this.organizationAudit(tx, org.id, actor.userId, 'organization.rename', org.id);
          return { id: org.id, name, revision };
        });
      case 'members':
        exact('action', 'after', 'search');
        return this.organizationMembers(
          actor,
          orgId,
          cursor(),
          op.search === undefined ? undefined : asStr(op.search, 'member search', 100),
        );
      case 'invitations':
        exact('action', 'after');
        return this.organizationInvitations(actor, orgId, cursor());
      case 'invite':
        exact('action', 'email');
        return this.organizationInvite(actor, orgId, asStr(op.email, 'email', 254));
      case 'invite-revoke':
        exact('action', 'invitationId');
        return this.organizationRevokeInvite(actor, orgId, asStr(op.invitationId, 'invitation id'));
      case 'member-remove':
      case 'member-suspend':
      case 'member-reactivate':
      case 'member-role':
        exact('action', 'userId', 'revision', 'role');
        return this.organizationChangeMember(actor, orgId, op);
      case 'audit': {
        exact('action', 'before');
        let before: { at: number; id: string } | undefined;
        if (op.before !== undefined) {
          try {
            if (
              typeof op.before !== 'string' ||
              op.before.length > 256 ||
              !/^[A-Za-z0-9_-]+$/.test(op.before)
            )
              throw Error('Invalid cursor');
            const decoded = JSON.parse(Buffer.from(op.before, 'base64url').toString('utf8'));
            if (
              !decoded ||
              Object.keys(decoded).length !== 2 ||
              !Number.isSafeInteger(decoded.at) ||
              decoded.at < 0 ||
              typeof decoded.id !== 'string' ||
              !/^[a-f0-9-]{36}$/.test(decoded.id)
            )
              throw Error('Invalid cursor');
            before = { at: decoded.at, id: decoded.id };
          } catch {
            throw new IdentityError('INVALID_INPUT', 'Invalid audit cursor');
          }
        }
        return this.store.transaction(this.realm, async (tx) => {
          await this.organizationAdministrator(tx, session, actor.userId, orgId, actor.proof);
          const events = (
            await tx.list<{
              id: string;
              organizationId: string;
              actor: string;
              action: string;
              target: string;
              at: number;
              requestId?: string;
            }>(this.realm, 'organization-admin-audit')
          )
            .filter(
              (event) =>
                event.organizationId === orgId &&
                (!before ||
                  event.at < before.at ||
                  (event.at === before.at && event.id > before.id)),
            )
            .sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
            .slice(0, 101);
          const items = events.slice(0, 100);
          const last = items.at(-1);
          return {
            items,
            next:
              events.length > 100 && last
                ? Buffer.from(JSON.stringify({ at: last.at, id: last.id })).toString('base64url')
                : null,
          };
        });
      }
      default:
        throw new IdentityError('INVALID_INPUT', 'Unknown organization operation');
    }
  }
  async acceptInvitation(session: string, code: string) {
    const { user, session: current } = await this.sessionUser(session);
    return this.acceptOrganizationInvitation({ session: current, userId: user.id }, code);
  }
  private async acceptOrganizationInvitation(
    actor: OrganizationActor,
    code: string,
    expectedOrg?: string,
  ) {
    if (
      !this.config.spec.organizations?.enabled ||
      !this.config.spec.organizations.invitations?.enabled
    )
      throw new IdentityError('FORBIDDEN', 'Invitations disabled', 403);
    const userId = actor.userId;
    const id = digest(asStr(code, 'invitation code', 200));
    return this.store.transaction(this.realm, async (tx) => {
      const current = await tx.get<Session>(this.realm, 'sessions', actor.session.id);
      if (
        !current ||
        current.userId !== userId ||
        current.revoked ||
        current.expiresAt <= this.now() ||
        current.idleUntil <= this.now()
      )
        throw new IdentityError('SESSION_EXPIRED', 'Session invalid', 401);
      if (
        actor.proof &&
        (actor.proof.expiresAt <= this.now() ||
          (await tx.get(this.realm, 'access-revocations', actor.proof.digest)) ||
          (await this.runtimeAdmin.client(actor.proof.clientId, tx)).runtimeRevision !==
            actor.proof.revision)
      )
        throw new IdentityError('SESSION_EXPIRED', 'Access token invalid', 401);
      const account = await tx.get<RealmUser>(this.realm, 'users', userId);
      const invite = await tx.get<OrgInvitation>(this.realm, 'org-invitations', id);
      if (
        !account?.enabled ||
        account.emailVerified !== true ||
        !invite ||
        invite.expiresAt <= this.now() ||
        invite.email !== account.email.toLowerCase() ||
        (expectedOrg !== undefined && invite.orgId !== expectedOrg)
      )
        throw new IdentityError('INVALID_INVITE', 'Invitation invalid', 401);
      const org = await tx.get<Org>(this.realm, 'organizations', invite.orgId);
      if (
        !org ||
        org.archived ||
        Object.hasOwn(org.members, userId) ||
        Object.hasOwn(org.suspendedMembers ?? {}, userId) ||
        Object.keys(org.members).length + Object.keys(org.suspendedMembers ?? {}).length >= 500
      )
        throw new IdentityError(
          'INVALID_INVITE',
          'Organization unavailable or already joined',
          401,
        );
      const updated: Org = {
        ...org,
        revision: (org.revision ?? 0) + 1,
        members: {
          ...org.members,
          [userId]: expectedOrg
            ? 'org-member'
            : (this.config.spec.organizations?.defaultRole ?? 'org-member'),
        },
      };
      await tx.put(this.realm, 'organizations', updated);
      await tx.delete(this.realm, 'org-invitations', id);
      await this.organizationAudit(tx, org.id, userId, 'invitation.accept', userId);
      return { organizationId: org.id, role: updated.members[userId] };
    });
  }

  /** RFC 7009 style revocation. Confidential clients are authenticated before reading any token state. */
  async revokeToken(input: { clientId: string; clientSecret?: string; token: string }) {
    this.checkActive();
    const client = await this.runtimeAdmin.client(asStr(input.clientId, 'clientId'));
    if (client.accessType !== 'confidential')
      throw new IdentityError('CLIENT_AUTH_REQUIRED', 'Confidential client required', 401);
    await this.checkClient(client, input.clientSecret);
    const token = asStr(input.token, 'token', 16384),
      id = digest(token);
    await this.store.transaction(this.realm, async (tx) => {
      const refresh = await tx.get<Refresh>(this.realm, 'refresh-tokens', id);
      if (refresh && refresh.clientId === client.clientId) {
        await tx.put(this.realm, 'refresh-families', { id: refresh.family, revoked: true });
        return;
      }
      // JWT signing is validated before persisting revocation; no arbitrary token can exhaust storage.
      if (token.split('.').length === 3) {
        try {
          const payload = await this.verifyAccessToken(token, { audiences: [client.clientId] });
          if (payload.client_id === client.clientId)
            await tx.put(this.realm, 'access-revocations', { id, expiresAt: payload.exp * 1000 });
        } catch {
          /* RFC 7009: unknown or invalid token is still success */
        }
      }
    });
    return { revoked: true };
  }
  /** Explicit issuer session logout, bound to an authenticated confidential client and its token. */
  async revokeClientSession(input: { clientId: string; clientSecret?: string; token: string }) {
    this.checkActive();
    const client = await this.runtimeAdmin.client(asStr(input.clientId, 'clientId'));
    if (client.accessType !== 'confidential')
      throw new IdentityError('CLIENT_AUTH_REQUIRED', 'Confidential client required', 401);
    await this.checkClient(client, input.clientSecret);
    const token = asStr(input.token, 'token', 16384);
    let principal: AuthPrincipal | undefined;
    if (token.split('.').length === 3) {
      try {
        principal = await this.verifyAccessToken(token, { audiences: [client.clientId] });
      } catch {
        // Unknown tokens cannot select an issuer session.
      }
    }
    await this.store.transaction(this.realm, async (tx) => {
      const refresh = await tx.get<Refresh>(this.realm, 'refresh-tokens', digest(token));
      const owned = refresh?.clientId === client.clientId ? refresh : undefined;
      const access = principal?.client_id === client.clientId ? principal : undefined;
      const sid = owned?.sessionId ?? access?.sid;
      const userId = owned?.userId ?? access?.sub;
      if (typeof sid !== 'string' || !sid || typeof userId !== 'string' || !userId) return;
      const session = await tx.get<Session>(this.realm, 'sessions', sid);
      if (!session || session.userId !== userId) return;
      await tx.put(this.realm, 'sessions', { ...session, revoked: true });
      if (owned) await tx.put(this.realm, 'refresh-families', { id: owned.family, revoked: true });
    });
    return { revoked: true };
  }
  /** RFC 7662-like active/token claims for authenticated confidential clients only. */
  async introspectToken(input: {
    clientId: string;
    clientSecret?: string;
    token: string;
  }): Promise<Record<string, unknown>> {
    this.checkActive();
    const client = await this.runtimeAdmin.client(asStr(input.clientId, 'clientId'));
    if (client.accessType !== 'confidential')
      throw new IdentityError('CLIENT_AUTH_REQUIRED', 'Confidential client required', 401);
    await this.checkClient(client, input.clientSecret);
    const token = asStr(input.token, 'token', 16384);
    if (token.startsWith('sop_')) {
      if (!client.administerOrganizations) return { active: false };
      return this.store.transaction(this.realm, async (tx) => {
        const current = await this.runtimeAdmin.client(client.clientId, tx);
        if (!current.administerOrganizations || current.runtimeRevision !== client.runtimeRevision)
          return { active: false };
        const result = await verifyOrganizationServiceAccount(
          tx,
          this.realm,
          token,
          {
            id: current.clientId,
            revision: current.runtimeRevision,
            audiences: current.introspectAccessFor ?? [],
          },
          this.now(),
        );
        if (!result) return { active: false };
        const account = result.account;
        const bindings = (
          await activeProjectBindings(tx, this.realm, [account.organizationId])
        ).filter((binding) => account.projects.includes(binding.id));
        if (!bindings.length) return { active: false };
        return {
          active: true,
          platform_project_bindings: bindings,
          iss: this.issuer,
          aud: [result.audience],
          sub: 'platform-machine:' + account.id,
          exp: Math.floor(account.expiresAt / 1000),
          token_type: 'Bearer',
          client_id: current.clientId,
          platform_service_account: {
            id: account.id,
            organizationId: account.organizationId,
            role: account.role,
            projects: account.projects,
            environments: account.environments,
          },
        };
      });
    }
    const row = await this.store.get<Refresh>(this.realm, 'refresh-tokens', digest(token));
    if (row) {
      const family = await this.store.get<{ revoked: boolean }>(
        this.realm,
        'refresh-families',
        row.family,
      );
      const session = row.sessionId
        ? await this.store.get<Session>(this.realm, 'sessions', row.sessionId)
        : undefined;
      return row.clientId === client.clientId &&
        (row.clientRevision ?? 0) === client.runtimeRevision &&
        !row.used &&
        !family?.revoked &&
        row.expiresAt > this.now() &&
        session &&
        session.id.startsWith(this.sessionPrefix) &&
        !session.revoked &&
        session.idleUntil > this.now() &&
        session.expiresAt > this.now()
        ? {
            active: true,
            client_id: row.clientId,
            sub: row.userId,
            scope: row.scope,
            exp: Math.floor(row.expiresAt / 1000),
            token_type: 'refresh_token',
          }
        : { active: false };
    }
    try {
      const targets = client.introspectAccessFor ?? [];
      const payload = await this.verifyAccessToken(token, {
        audiences: [client.clientId, ...targets],
      });
      const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
      const delegated =
        targets.includes(payload.client_id) &&
        aud.length === 1 &&
        aud[0] === payload.client_id &&
        typeof payload.sid === 'string' &&
        (await this.runtimeAdmin.client(payload.client_id)).clientAudienceOnly === true;
      // Never use the organization claim embedded in an old access token for this view.
      // Only the explicitly delegated platform introspector receives current membership metadata.
      const memberships = delegated
        ? await this.store.transaction(this.realm, async (tx) => {
            const session = await tx.get<Session>(this.realm, 'sessions', String(payload.sid));
            const user = await tx.get<RealmUser>(this.realm, 'users', payload.sub);
            const at = this.now();
            if (
              !session ||
              session.revoked ||
              session.userId !== payload.sub ||
              session.idleUntil <= at ||
              session.expiresAt <= at ||
              payload.exp * 1000 <= at ||
              !user?.enabled ||
              (await tx.get(this.realm, 'access-revocations', digest(token)))
            )
              throw new IdentityError('SESSION_EXPIRED', 'Session invalid', 401);
            if (!this.config.spec.organizations?.enabled) return { memberships: [], bindings: [] };
            const rows = (await tx.list<Org>(this.realm, 'organizations')).filter(
              (org) => !org.archived && Object.hasOwn(org.members, user.id),
            );
            // Omit the entire membership claim if it cannot be returned safely within the bound.
            if (rows.length > 50) return undefined;
            return {
              memberships: rows.map((org) => ({
                id: org.id,
                name: org.name,
                role: org.members[user.id]!,
              })),
              bindings: client.administerOrganizations
                ? await activeProjectBindings(
                    tx,
                    this.realm,
                    rows.map((org) => org.id),
                  )
                : [],
            };
          })
        : undefined;
      return payload.client_id === client.clientId || delegated
        ? {
            active: true,
            client_id: payload.client_id,
            sub: payload.sub,
            scope: payload.scope,
            exp: payload.exp,
            iss: payload.iss,
            aud: payload.aud,
            token_type: delegated || client.clientAudienceOnly ? 'Bearer' : 'access_token',
            ...(memberships !== undefined && { organization_memberships: memberships.memberships }),
            ...(memberships !== undefined &&
              client.administerOrganizations && {
                platform_project_bindings: memberships.bindings,
              }),
          }
        : { active: false };
    } catch {
      return { active: false };
    }
  }
}
export { createIdentityHttpHandler } from './http.js';

/** Canonical SaaS IAM authority. SDK compatibility files only re-export these classes. */
export { AccessService } from './saas-access.js';
export type { Role, AbacRule } from './saas-access.js';
export { IdentityService } from './saas-api-keys.js';
export type { StoredApiKey, ServiceAccount } from './saas-api-keys.js';
export { Accounts } from './saas-accounts.js';
export type { AccountPasswordPolicy } from './saas-accounts.js';
export * from './totp.js';
export { SaasIdentityError } from './saas-foundation.js';
export type { SaasActorContext, SaasStore, SaasAuditPort } from './saas-foundation.js';
export { ImpersonationService } from './saas-impersonation.js';
export { KingsmanMembership } from './saas-membership.js';

export * from './authorization-code-client.js';
export * from './managed-credential.js';

export { writeInvitation } from './saas-invitations.js';
