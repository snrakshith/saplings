import { createHash, randomBytes } from 'node:crypto';
import { IdentityError, type IdentityPlatform } from '@saplings/kingsman';
import { tenant } from '../config/sapling.js';
import { RequestError, type ServiceLogin } from '../services/auth.js';
const rolePermissions: Readonly<Record<string, readonly string[]>> = {
  member: [
    'starter:jobs',
    'storage:read',
    'storage:write',
    'storage:delete',
    'category-records:read',
    'category-records:write',
  ],
  author: [
    'storage:usage',
    'storage:delete:propose',
    'category-records:read',
    'machine-api:admin',
    'category-records:write',
    'console:jobs:read',
    'console:storage-inventory:read',
    'console:notification-templates:read',
    'capabilities:SAAS-082:render',
    'capabilities:SAAS-077:set',
    'console:notification-templates:write',
    'notification-templates:create',
    'notification-templates:update',
    'notification-templates:delete',
    'capabilities:SAAS-076:create',
    'capabilities:SAAS-076:update',
    'capabilities:SAAS-076:delete',
    'console:integration-inventory:write',
    'integration-settings:create',
    'integration-settings:update',
    'integration-settings:delete',
    'capabilities:SAAS-146:create',
    'capabilities:SAAS-146:update',
    'capabilities:SAAS-146:delete',
    'console:notification-deliveries:read',
    'console:webhook-receipts:read',
    'console:webhook-receipts:replay-request',
    'console:support-tickets:read',
    'console:coupons:read',
    'console:coupons:write',
    'capabilities:SAAS-045:create',
    'console:plans:write',
        'console:refunds:propose',
        'payments:reconcile',
    'capabilities:SAAS-034:create',
    'plans:write',
    'console:refunds:read',
    'console:security-findings:read',
    'console:security-findings:write',
    'console:integration-inventory:read',
    'capabilities:SAAS-178:list',
    'console:jobs:retry',
    'tickets:manage',
    'capabilities:SAAS-178:update',
    'console:jobs:submit',
    'capabilities:SAAS-117:start',
    'workflows:execute:starter.report',
    'console:inbox:read',
    'console:inbox:write',
    'capabilities:SAAS-075:list',
    'capabilities:SAAS-075:read',
    'capabilities:SAAS-075:send',
    'governance:retention',
    'governance:outbox',
    'console:outbox:read',
    'console:notifications:read',
    'console:subscriptions:read',
    'console:payments:read',
    'console:audit:read',
    'console:plans:read',
    'console:invoices:read',
    'console:billing-schedules:read',
    'console:billing-attempts:read',
    'console:health:read',
    'console:ai:read',
    'console:plugins:read',
    'console:plugins:write',
    'console:ai-reservations:read',
    'console:ai:generate',
    'console:governance:read',
    'console:domain-export',
    'data:export',
    'organizations:read',
    'workspaces:read',
    'projects:read',
    'teams:read',
    'console:reports:read',
    'console:reports:delivery:write',
    'console:reports:export',
    'console:retention-evidence:read',
    'console:retention-requests:read',
    'console:approvals:read',
    'console:approval-history:read',
    'billing:read',
    'billing:write',
    'governance:hold',
    'starter:jobs',
    'storage:read',
    'storage:write',
    'storage:delete',
    'payments:write',
    'config:read',
    'config:edit',
    'audit:read',
    'config:public',
    'miner:read',
    'miner:admin',
    'miner:privacy',
  ],
  reviewer: [
    'storage:usage',
    'storage:delete:approve',
    'storage:delete:execute',
    'console:notification-channels:approve',
    'category-records:review',
    'category-records:read',
    'console:jobs:read',
    'console:storage-inventory:read',
    'console:notification-templates:read',
    'capabilities:SAAS-082:render',
    'capabilities:SAAS-077:set',
    'console:notification-deliveries:read',
    'console:webhook-receipts:read',
    'console:webhook-receipts:replay-review',
    'console:support-tickets:read',
    'console:coupons:read',
    'console:refunds:read',
    'console:security-findings:read',
    'console:integration-inventory:read',
    'capabilities:SAAS-178:list',
    'console:inbox:read',
    'capabilities:SAAS-075:list',
    'console:outbox:read',
    'console:notifications:read',
    'console:subscriptions:read',
    'console:payments:read',
    'console:audit:read',
    'console:plans:read',
    'console:invoices:read',
    'console:billing-schedules:read',
    'console:billing-attempts:read',
    'console:health:read',
    'console:ai:read',
    'console:plugins:read',
    'console:ai-reservations:read',
    'console:ai:reconcile',
    'console:governance:read',
    'console:reports:read',
    'console:reports:export',
    'console:retention-evidence:read',
    'console:retention-requests:read',
    'console:approvals:read',
    'console:approval-history:read',
    'billing:read',
    'governance:release',
    'governance:retention:review',
    'storage:read',
    'console:approvals:decide',
        'payments:refund',
    'starter:jobs',
    'audit:read',
    'config:read',
    'config:review',
    'config:public',
    'miner:read',
  ],
};

function principal(userId: string, roles: string[]) {
  const permissions = [
    ...new Set(
      roles.flatMap((role) => (Object.hasOwn(rolePermissions, role) ? rolePermissions[role] : [])),
    ),
  ];
  return { tenantId: tenant.id, userId, roles, permissions };
}

async function verified<T>(read: () => Promise<T>) {
  try {
    return await read();
  } catch (error) {
    if (error instanceof IdentityError && error.status === 401) return;
    throw error;
  }
}

export function durableLogin(
  identity: IdentityPlatform,
  operatorClient: string,
  redirectUri: string,
): ServiceLogin {
  return {
    async currentPrincipal(userId) {
      const roles = await identity.currentUserRoles(userId);
      return roles ? principal(userId, roles) : undefined;
    },
    async session(token) {
      const session = await verified(() => identity.sessionUser(token));
      if (session) return principal(session.user.id, session.user.roles);
    },
    async bearer(token) {
      const claims = await verified(() =>
        identity.verifyAccessToken(token, { audiences: [operatorClient] }),
      );
      if (
        claims?.client_id === operatorClient &&
        claims.sid &&
        claims.roles.some((role) => role === 'author' || role === 'reviewer')
      )
        return principal(claims.sub, claims.roles);
    },
    async signIn({ login, password }) {
      if (
        typeof login !== 'string' ||
        !login.trim() ||
        login.length > 200 ||
        typeof password !== 'string' ||
        !password ||
        Buffer.byteLength(password) > 512
      )
        throw new RequestError('Invalid credentials.', 401);
      const result = await verified(() => identity.authenticatePassword({ login, password }));
      if (!result) throw new RequestError('Invalid credentials.', 401);
      return result.sessionId;
    },
    async revoke(token) {
      await identity.revokeSession(token);
    },
    async operatorToken(sessionId) {
      const session = await verified(() => identity.sessionUser(sessionId));
      if (!session) throw new RequestError('Sign in to continue.', 401);
      if (!session.user.roles.some((role) => role === 'author' || role === 'reviewer'))
        throw new RequestError('Operator permission required.', 403);
      const codeVerifier = randomBytes(32).toString('base64url');
      const { code } = await identity.authorizeCode({
        clientId: operatorClient,
        sessionId,
        redirectUri,
        codeChallenge: createHash('sha256').update(codeVerifier).digest('base64url'),
        state: randomBytes(24).toString('base64url'),
      });
      const result = await identity.exchangeCode({
        clientId: operatorClient,
        code,
        codeVerifier,
        redirectUri,
      });
      return { token: result.access_token, expiresIn: result.expires_in };
    },
  };
}
