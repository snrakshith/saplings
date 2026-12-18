import { test } from 'vitest';
import assert from 'node:assert/strict';
import { IdentityPlatform, MemoryIdentityStore } from '../packages/sdk/dist/kingsman/index.js';
const config = {
  apiVersion: 'identity.sapling.dev/v1alpha1',
  kind: 'RealmConfig',
  metadata: { name: 'test-realm', environment: 'test' },
  spec: {
    frontend: { issuer: 'https://identity.example.invalid/realms/test-realm' },
    keys: { providers: [{ name: 'rsa', type: 'rsa-generated', algorithm: 'RS256', active: true }] },
    tokens: {
      defaultSignatureAlgorithm: 'RS256',
      accessToken: { ttl: '5m' },
      refreshToken: { ttl: '1h', rotate: true, reuseDetection: 'revoke-family' },
    },
    sessions: { sso: { idle: '30m', max: '1h' } },
    security: { passwordPolicy: { hashAlgorithm: 'argon2id', minLength: 10 } },
    organizations: { enabled: true },
    clients: [
      {
        clientId: 'bootstrap',
        accessType: 'public',
        pkce: 'S256',
        grants: { authorizationCode: true },
        redirectUris: ['https://app.example.invalid/callback'],
      },
    ],
  },
};
const now = 1700000000000;
test('managed clients persist, reject stale revision, replay exact receipt and cannot change bootstrap', async () => {
  const store = new MemoryIdentityStore(),
    a = new IdentityPlatform(config, { store, now: () => now }),
    b = new IdentityPlatform(config, { store, now: () => now });
  const op = {
    action: 'client-create',
    clientId: 'portal',
    revision: 0,
    redirectUris: ['https://app.example.invalid/callback'],
  };
  const receipt = await a.runtimeAdmin.mutate('operator', 'one', op);
  assert.deepEqual(await b.runtimeAdmin.mutate('operator', 'one', op), receipt);
  await assert.rejects(b.runtimeAdmin.mutate('other', 'one', op), /already used/);
  const client = await b.runtimeAdmin.client('portal');
  assert.equal(client.runtimeRevision, 1);
  await assert.rejects(
    a.runtimeAdmin.mutate('operator', 'two', {
      action: 'client-revoke',
      clientId: 'bootstrap',
      revision: 0,
    }),
    /host managed/,
  );
  const results = await Promise.allSettled([
    a.runtimeAdmin.mutate('operator', 'three', { ...op, action: 'client-update', revision: 1 }),
    b.runtimeAdmin.mutate('operator', 'four', {
      action: 'client-revoke',
      clientId: 'portal',
      revision: 1,
    }),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const snapshot = await b.runtimeAdmin.snapshot();
  assert.equal(snapshot.clients.find((c) => c.clientId === 'portal').revision, 2);
  assert.equal((await store.list('test-realm', 'runtime-admin-audit')).length, 2);
});
test('ordinary membership mutation is revision fenced and atomically revokes sessions and invites', async () => {
  const store = new MemoryIdentityStore(),
    p = new IdentityPlatform(config, { store, now: () => now }),
    realm = p.realm;
  await store.put(realm, 'users', {
    id: 'user',
    email: 'u@example.invalid',
    enabled: true,
    roles: [],
    groups: [],
  });
  await store.put(realm, 'organizations', {
    id: 'org',
    name: 'Org',
    ownerId: 'owner',
    members: { owner: 'org-owner' },
  });
  await store.put(realm, 'sessions', { id: 's', userId: 'user', revoked: false });
  await store.put(realm, 'authorization-codes', { id: 'old-code', userId: 'user' });
  await store.put(realm, 'refresh-tokens', {
    id: 'old-refresh',
    userId: 'user',
    family: 'old-family',
  });
  await store.put(realm, 'org-invitations', { id: 'i', orgId: 'org', email: 'u@example.invalid' });
  await p.runtimeAdmin.mutate('operator', 'add', {
    action: 'member-add',
    organizationId: 'org',
    userId: 'user',
    revision: 0,
  });
  assert.equal((await store.get(realm, 'sessions', 's')).revoked, true);
  assert.equal(await store.get(realm, 'org-invitations', 'i'), undefined);
  assert.equal(await store.get(realm, 'authorization-codes', 'old-code'), undefined);
  assert.equal((await store.get(realm, 'refresh-families', 'old-family')).revoked, true);
  await assert.rejects(
    p.runtimeAdmin.mutate('operator', 'stale', {
      action: 'member-remove',
      organizationId: 'org',
      userId: 'user',
      revision: 0,
    }),
    /changed/,
  );
  await p.runtimeAdmin.mutate('operator', 'remove', {
    action: 'member-remove',
    organizationId: 'org',
    userId: 'user',
    revision: 1,
  });
  assert.deepEqual((await store.get(realm, 'organizations', 'org')).members, {
    owner: 'org-owner',
  });
});

test('client revision invalidates already issued authorization codes, access and refresh tokens', async () => {
  const { createHash, createHmac, generateKeyPairSync, hkdfSync } = await import('node:crypto');
  const signingKey = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const store = new MemoryIdentityStore(),
    platformConfig = structuredClone(config);
  platformConfig.spec.organizations.invitations = {
    enabled: true,
    ttl: '1h',
    allowedEmailDomainsFromOrg: true,
  };
  platformConfig.spec.clients.push(
    {
      ...config.spec.clients[0],
      clientId: 'console-browser',
      clientAudienceOnly: true,
      grants: { authorizationCode: true, refreshToken: true },
    },
    {
      clientId: 'console-introspection',
      accessType: 'confidential',
      authenticator: 'client-secret',
      secret: 'console-secret-ref',
      introspectAccessFor: ['console-browser'],
      administerOrganizations: true,
      organizationProvisioners: [
        { organizationId: 'new-org', subject: 'user', domains: ['Example.invalid'] },
      ],
      organizationArchiveIds: ['new-org'],
    },
    {
      clientId: 'unrelated-introspection',
      accessType: 'confidential',
      authenticator: 'client-secret',
      secret: 'unrelated-secret-ref',
    },
  );
  const p = new IdentityPlatform(platformConfig, {
      store,
      signingKey,
      now: () => now,
      resolveSecret: async (ref) => ref,
    }),
    realm = p.realm;
  const sessionKey = Buffer.from(
    hkdfSync(
      'sha256',
      signingKey.privateKey.export({ type: 'pkcs8', format: 'der' }),
      realm,
      'saplings/kingsman/session-id/v2',
      32,
    ),
  );
  const version = createHmac('sha256', sessionKey)
    .update('session-key-version')
    .digest('hex')
    .slice(0, 16);
  const session = 'session-token',
    sid = 'v2-' + version + '-' + createHmac('sha256', sessionKey).update(session).digest('hex'),
    verifier = 'v'.repeat(43),
    challenge = createHash('sha256').update(verifier).digest('base64url'),
    redirectUri = 'https://app.example.invalid/callback';
  await store.put(realm, 'users', {
    id: 'user',
    username: 'user',
    email: 'u@example.invalid',
    emailVerified: true,
    enabled: true,
    roles: [],
    groups: [],
    createdAt: now,
  });
  await store.put(realm, 'sessions', {
    id: sid,
    userId: 'user',
    createdAt: now,
    mfaAt: now,
    idleUntil: now + 60000,
    expiresAt: now + 600000,
  });
  await store.put(realm, 'organizations', {
    id: 'member-org',
    name: 'My organization',
    ownerId: 'owner',
    members: { user: 'org-member', owner: 'org-owner' },
  });
  await store.put(realm, 'organizations', {
    id: 'foreign-org',
    name: 'Foreign organization',
    ownerId: 'owner',
    members: { owner: 'org-owner' },
  });
  assert.deepEqual(await p.listMyOrganizations(session), {
    items: [{ id: 'member-org', name: 'My organization', role: 'org-member', revision: 0 }],
    next: null,
  });
  assert.deepEqual(await p.listMyOrganizations(session, 'member-org'), { items: [], next: null });
  const otherSession = 'other-session-token';
  const otherId =
    'v2-' + version + '-' + createHmac('sha256', sessionKey).update(otherSession).digest('hex');
  const foreignId =
    'v2-' + version + '-' + createHmac('sha256', sessionKey).update('foreign-token').digest('hex');
  for (const [id, userId] of [
    [otherId, 'user'],
    [foreignId, 'other'],
  ]) {
    await store.put(realm, 'sessions', {
      id,
      userId,
      createdAt: now,
      idleUntil: now + 60000,
      expiresAt: now + 600000,
    });
  }
  // Organization administration is scoped to a live native session and owner/admin membership.
  await assert.rejects(p.listOrganizationMembers(session, 'member-org'), /administration denied/);
  const ownOrg = await p.createOrganization(session, 'Owned organization');
  const ownOrgRow = await store.get(realm, 'organizations', ownOrg.id);
  await store.put(realm, 'organizations', { ...ownOrgRow, domains: ['example.invalid'] });
  const members = await p.listOrganizationMembers(session, ownOrg.id);
  assert.deepEqual(
    members.items.map((item) => item.id),
    ['user'],
  );
  await assert.rejects(p.listOrganizationMembers(session, 'foreign-org'), /administration denied/);
  const invitation = await p.inviteOrganization(session, ownOrg.id, 'other@example.invalid');
  const listed = await p.listOrganizationInvitations(session, ownOrg.id);
  assert.equal(listed.items[0].id, invitation.invitationId);
  assert.ok(!JSON.stringify(listed).includes(invitation.token));
  const resent = await p.inviteOrganization(session, ownOrg.id, 'other@example.invalid');
  assert.notEqual(resent.invitationId, invitation.invitationId);
  assert.deepEqual(
    (await p.listOrganizationInvitations(session, ownOrg.id)).items.map((item) => item.id),
    [resent.invitationId],
  );
  await assert.rejects(
    p.revokeOrganizationInvitation(session, 'foreign-org', resent.invitationId),
    /administration denied/,
  );
  await assert.rejects(
    p.revokeOrganizationInvitation(session, ownOrg.id, invitation.invitationId),
    /unavailable/,
  );
  const foreignSession = 'foreign-token';
  await store.put(realm, 'users', {
    id: 'other',
    username: 'other',
    email: 'other@example.invalid',
    emailVerified: false,
    enabled: true,
    roles: [],
    groups: [],
    createdAt: now,
  });
  await assert.rejects(p.acceptInvitation(foreignSession, resent.token), /Invitation invalid/);
  const other = await store.get(realm, 'users', 'other');
  await store.put(realm, 'users', { ...other, emailVerified: true });
  await assert.rejects(p.acceptInvitation(foreignSession, invitation.token), /Invitation invalid/);
  await p.revokeOrganizationInvitation(session, ownOrg.id, resent.invitationId);
  await assert.rejects(p.acceptInvitation(foreignSession, resent.token), /Invitation invalid/);
  const fresh = await p.inviteOrganization(session, ownOrg.id, 'other@example.invalid');
  await p.acceptInvitation(foreignSession, fresh.token);
  await assert.rejects(p.acceptInvitation(foreignSession, fresh.token), /Invitation invalid/);
  assert.deepEqual(
    (await p.listOrganizationMembers(session, ownOrg.id)).items.map((item) => item.id),
    ['other', 'user'],
  );
  const inventory = await p.listMySessions(session);
  assert.equal(inventory.items.length, 2);
  assert.ok(inventory.items.some((item) => item.id === sid && item.current));
  assert.ok(!inventory.items.some((item) => item.id === foreignId));
  await assert.rejects(p.revokeMySession(session, foreignId), /unavailable/);
  await assert.rejects(p.revokeMySession(session, sid), /current session/);
  assert.deepEqual(await p.revokeMySession(session, otherId), { revoked: true });
  assert.equal((await store.get(realm, 'sessions', otherId)).revoked, true);
  await assert.rejects(p.sessionUser(otherSession), /Session invalid/);
  assert.equal((await p.listMySessions(session)).items.length, 1);
  await assert.rejects(p.listMyOrganizations('invalid'), /Session invalid/);
  await p.runtimeAdmin.mutate('operator', 'create-client', {
    action: 'client-create',
    clientId: 'portal',
    revision: 0,
    redirectUris: [redirectUri],
  });
  const authorize = () =>
    p.authorizeCode({
      sessionId: session,
      clientId: 'portal',
      redirectUri,
      codeChallenge: challenge,
      state: 'fixture-state',
    });
  const exchange = (code) =>
    p.exchangeCode({ clientId: 'portal', redirectUri, codeVerifier: verifier, code });
  const issued = await exchange((await authorize()).code);
  assert.equal((await p.verifyAccessToken(issued.access_token)).client_id, 'portal');
  const platformCode = await p.authorizeCode({
    sessionId: session,
    clientId: 'console-browser',
    redirectUri,
    codeChallenge: challenge,
    state: 'platform-state',
  });
  const platformToken = await p.exchangeCode({
    clientId: 'console-browser',
    redirectUri,
    codeVerifier: verifier,
    code: platformCode.code,
  });
  const principal = await p.verifyAccessToken(platformToken.access_token, {
    audiences: ['console-browser'],
  });
  assert.deepEqual(principal.aud, ['console-browser']);
  const idClaims = JSON.parse(
    Buffer.from(platformToken.id_token.split('.')[1], 'base64url').toString(),
  );
  assert.equal(idClaims.auth_time, Math.floor(now / 1000));
  assert.ok(idClaims.amr.includes('mfa'));
  await assert.rejects(
    p.verifyAccessToken(platformToken.access_token, { audiences: ['school-platform'] }),
    /audience/i,
  );
  const inspect = (token) =>
    p.introspectToken({
      clientId: 'console-introspection',
      clientSecret: 'console-secret-ref',
      token,
    });
  const claims = await inspect(platformToken.access_token);
  assert.equal(claims.active, true);
  assert.equal(claims.token_type, 'Bearer');
  assert.deepEqual(claims.aud, ['console-browser']);
  const admin = (organizationId, operation, requestId) =>
    p.platformOrganizationOperation({
      clientId: 'console-introspection',
      clientSecret: 'console-secret-ref',
      token: platformToken.access_token,
      organizationId,
      operation,
      requestId,
    });
  const provision = await admin('new-org', {
    action: 'organization-create',
    name: 'New organization',
  });
  assert.equal(provision.id, 'new-org');
  assert.deepEqual((await admin('new-org', { action: 'members' })).invitationDomains, [
    'example.invalid',
  ]);
  await assert.rejects(
    admin('new-org', { action: 'invite', email: 'other@foreign.invalid' }),
    /domain not allowed/,
  );
  const domainInvite = await admin('new-org', { action: 'invite', email: 'other@example.invalid' });
  await admin('new-org', { action: 'invite-revoke', invitationId: domainInvite.invitationId });
  await assert.rejects(
    admin('foreign-new', { action: 'organization-create', name: 'Foreign' }),
    /not delegated/,
  );
  await assert.rejects(
    admin('new-org', { action: 'organization-create', name: 'Again' }),
    /already exists/,
  );
  const archive = await p.platformOrganizationOperation({
    clientId: 'console-introspection',
    clientSecret: 'console-secret-ref',
    token: platformToken.access_token,
    organizationId: 'new-org',
    allowedProjects: [],
    operation: { action: 'organization-archive', revision: provision.revision },
  });
  assert.equal(archive.archived, true);
  await assert.rejects(admin('new-org', { action: 'members' }), /administration denied/);
  await assert.rejects(
    admin('new-org', { action: 'organization-create', name: 'Again' }),
    /already exists/,
  );
  const initialDirectory = await admin(ownOrg.id, { action: 'members' });
  assert.deepEqual(
    (await admin(ownOrg.id, { action: 'members', search: 'other@example.invalid' })).items.map(
      (item) => item.id,
    ),
    ['other'],
  );
  assert.deepEqual((await admin(ownOrg.id, { action: 'members', search: 'no-match' })).items, []);
  const correlation = '01234567-89ab-4def-8123-456789abcdef';
  await assert.rejects(
    admin(ownOrg.id, { action: 'members' }, 'bad\nrequest'),
    /Invalid audit request ID/,
  );
  const rename = await admin(
    ownOrg.id,
    {
      action: 'organization-rename',
      name: 'Renamed organization',
      revision: initialDirectory.revision,
    },
    correlation,
  );
  assert.equal(
    (await admin(ownOrg.id, { action: 'audit' })).items.find(
      (event) => event.action === 'organization.rename',
    ).requestId,
    correlation,
  );
  assert.equal(rename.name, 'Renamed organization');
  assert.ok(
    (await inspect(platformToken.access_token)).organization_memberships.some(
      (entry) => entry.id === ownOrg.id && entry.name === rename.name,
    ),
  );
  const directory = await admin(ownOrg.id, { action: 'members' });
  assert.equal(directory.items.length, 2);
  await assert.rejects(admin('foreign-org', { action: 'members' }), /administration denied/);
  await assert.rejects(
    admin(ownOrg.id, { action: 'member-remove', userId: 'user', revision: directory.revision }),
    /Protected/,
  );
  const originalSession = await store.get(realm, 'sessions', sid);
  await store.put(realm, 'sessions', { ...originalSession, mfaAt: now - 301000 });
  await assert.rejects(
    admin(ownOrg.id, { action: 'member-suspend', userId: 'other', revision: directory.revision }),
    /Fresh native MFA/,
  );
  await store.put(realm, 'sessions', originalSession);
  await store.put(realm, 'authorization-codes', { id: 'offboard-code', userId: 'other' });
  await store.put(realm, 'authorization-codes', { id: 'unrelated-code', userId: 'user' });
  await store.put(realm, 'refresh-tokens', {
    id: 'offboard-refresh',
    userId: 'other',
    family: 'offboard-family',
  });
  await store.put(realm, 'org-invitations', {
    id: 'issued-by-member',
    orgId: ownOrg.id,
    email: 'pending@example.invalid',
    createdBy: 'other',
    expiresAt: now + 60000,
  });
  await store.put(realm, 'org-invitations', {
    id: 'other-org-invite',
    orgId: 'foreign-org',
    email: 'pending@example.invalid',
    createdBy: 'other',
    expiresAt: now + 60000,
  });
  const suspended = await admin(ownOrg.id, {
    action: 'member-suspend',
    userId: 'other',
    revision: directory.revision,
  });
  assert.equal(suspended.suspended, true);
  assert.equal(await store.get(realm, 'authorization-codes', 'offboard-code'), undefined);
  assert.ok(await store.get(realm, 'authorization-codes', 'unrelated-code'));
  assert.equal((await store.get(realm, 'refresh-families', 'offboard-family')).revoked, true);
  assert.equal(await store.get(realm, 'org-invitations', 'issued-by-member'), undefined);
  assert.ok(await store.get(realm, 'org-invitations', 'other-org-invite'));
  assert.equal(
    (await admin(ownOrg.id, { action: 'members' })).items.find((item) => item.id === 'other')
      .suspended,
    true,
  );
  assert.equal((await store.get(realm, 'users', 'other')).enabled, true);
  const reactivated = await admin(ownOrg.id, {
    action: 'member-reactivate',
    userId: 'other',
    revision: suspended.revision,
  });
  assert.equal(reactivated.suspended, false);
  const changed = await admin(ownOrg.id, {
    action: 'member-role',
    userId: 'other',
    role: 'org-admin',
    revision: reactivated.revision,
  });
  assert.equal(changed.role, 'org-admin');
  await assert.rejects(
    admin(ownOrg.id, { action: 'member-remove', userId: 'other', revision: directory.revision }),
    /changed/,
  );
  await admin(ownOrg.id, { action: 'member-remove', userId: 'other', revision: changed.revision });
  assert.equal((await admin(ownOrg.id, { action: 'members' })).items.length, 1);
  const ownInvite = await p.inviteOrganization(session, ownOrg.id, 'other@example.invalid');
  // Re-establish the test recipient's session, as a successful independent login would.
  const recipientSession = await store.get(realm, 'sessions', foreignId);
  await store.put(realm, 'sessions', { ...recipientSession, revoked: false });
  const recipientCode = await p.authorizeCode({
    sessionId: 'foreign-token',
    clientId: 'console-browser',
    redirectUri,
    codeChallenge: challenge,
    state: 'recipient-state',
  });
  const recipientToken = await p.exchangeCode({
    clientId: 'console-browser',
    redirectUri,
    codeVerifier: verifier,
    code: recipientCode.code,
  });
  const accept = (organizationId) =>
    p.platformOrganizationOperation({
      clientId: 'console-introspection',
      clientSecret: 'console-secret-ref',
      token: recipientToken.access_token,
      organizationId,
      operation: { action: 'invite-accept', code: ownInvite.token },
    });
  await assert.rejects(accept('foreign-org'), /Invitation invalid/);
  assert.equal((await accept(ownOrg.id)).role, 'org-member');
  await assert.rejects(accept(ownOrg.id), /Invitation invalid/);
  await p.revokeSession('foreign-token');
  assert.ok(
    (await admin(ownOrg.id, { action: 'audit' })).items.some(
      (event) => event.action === 'member-remove',
    ),
  );
  for (let i = 0; i < 105; i++) {
    await store.put(realm, 'organization-admin-audit', {
      id: '00000000-0000-4000-8000-' + String(i).padStart(12, '0'),
      organizationId: ownOrg.id,
      actor: 'user',
      action: 'fixture',
      target: ownOrg.id,
      at: now,
    });
  }
  await store.put(realm, 'organization-admin-audit', {
    id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
    organizationId: 'foreign-org',
    actor: 'other',
    action: 'foreign',
    target: 'foreign-org',
    at: now,
  });
  const auditFirst = await admin(ownOrg.id, { action: 'audit' });
  assert.equal(auditFirst.items.length, 100);
  assert.ok(auditFirst.next);
  const auditSecond = await admin(ownOrg.id, { action: 'audit', before: auditFirst.next });
  assert.ok(auditSecond.items.length > 0);
  assert.ok(
    auditSecond.items.every(
      (event) =>
        event.organizationId === ownOrg.id &&
        !auditFirst.items.some((first) => first.id === event.id),
    ),
  );
  await assert.rejects(
    admin(ownOrg.id, { action: 'audit', before: 'invalid' }),
    /Invalid audit cursor/,
  );
  assert.equal((await store.get(realm, 'sessions', foreignId)).revoked, true);
  assert.ok(claims.organization_memberships.some((entry) => entry.id === ownOrg.id));
  await store.put(realm, 'organizations', {
    ...(await store.get(realm, 'organizations', 'member-org')),
    members: { owner: 'org-owner' },
  });
  const afterRemoval = await inspect(platformToken.access_token);
  assert.equal(afterRemoval.active, true);
  assert.ok(!afterRemoval.organization_memberships.some((entry) => entry.id === 'member-org'));
  assert.equal((await inspect(platformToken.refresh_token)).active, false);
  assert.equal((await inspect(issued.access_token)).active, false);
  assert.equal(
    (
      await p.introspectToken({
        clientId: 'unrelated-introspection',
        clientSecret: 'unrelated-secret-ref',
        token: platformToken.access_token,
      })
    ).active,
    false,
  );
  const stale = (await authorize()).code;
  await p.runtimeAdmin.mutate('operator', 'update-client', {
    action: 'client-update',
    clientId: 'portal',
    revision: 1,
    redirectUris: [redirectUri],
  });
  await assert.rejects(exchange(stale), /authorization code/);
  await assert.rejects(p.verifyAccessToken(issued.access_token), /disabled|revision/);
  await assert.rejects(
    p.refresh({ clientId: 'portal', refreshToken: issued.refresh_token }),
    /refresh denied/i,
  );
  const next = await exchange((await authorize()).code);
  await p.runtimeAdmin.mutate('operator', 'revoke-client', {
    action: 'client-revoke',
    clientId: 'portal',
    revision: 2,
  });
  await assert.rejects(p.verifyAccessToken(next.access_token), /disabled/);
  await assert.rejects(authorize(), /disabled/);
});

test('trusted invited account provisioning requires independent email proof and consumes invite atomically', async () => {
  const { createHash, randomBytes } = await import('node:crypto');
  const cfg = structuredClone(config);
  cfg.spec.registration = { enabled: false };
  cfg.spec.organizations.invitations = { enabled: true, allowedEmailDomainsFromOrg: true };
  const store = new MemoryIdentityStore();
  const p = new IdentityPlatform(cfg, {
    store,
    now: () => now,
    passwordHasher: {
      algorithm: 'argon2id',
      hash: async () => 'fixture-hash',
      verify: async () => false,
    },
    verifyInvitedEmail: async ({ realm, organizationId, email, proof }) =>
      realm === 'test-realm' &&
      organizationId === 'org' &&
      email === 'new@example.invalid' &&
      proof === 'verified-fixture',
  });
  const code = randomBytes(32).toString('base64url');
  const id = createHash('sha256').update(code).digest('hex');
  await store.put(p.realm, 'organizations', {
    id: 'org',
    name: 'Org',
    domains: ['example.invalid'],
    ownerId: 'owner',
    members: { owner: 'org-owner' },
    revision: 1,
  });
  await store.put(p.realm, 'org-invitations', {
    id,
    orgId: 'org',
    email: 'new@example.invalid',
    expiresAt: now + 60000,
  });
  const input = {
    code,
    username: 'new-user',
    password: 'fixture-password',
    emailProof: 'verified-fixture',
  };
  await assert.rejects(
    p.provisionInvitedUser({ ...input, emailProof: 'wrong' }),
    /Invitation invalid/,
  );
  const results = await Promise.allSettled([
    p.provisionInvitedUser(input),
    p.provisionInvitedUser(input),
  ]);
  const successes = results.filter((r) => r.status === 'fulfilled');
  assert.equal(successes.length, 1);
  const result = successes[0].value;
  assert.equal(result.user.emailVerified, true);
  assert.deepEqual(result.user.roles, []);
  assert.equal(result.role, 'org-member');
  assert.equal(
    (await store.get(p.realm, 'organizations', 'org')).members[result.user.id],
    'org-member',
  );
  assert.equal(await store.get(p.realm, 'org-invitations', id), undefined);
  assert.equal((await store.list(p.realm, 'sessions')).length, 0);
});
