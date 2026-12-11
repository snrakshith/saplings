import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import type { AuthenticationAdapter } from '@saplings/sdk';

const sessionName = 'saplings-starter-session';
const visitorName = 'saplings-miner-visitor';

export class RequestError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export function body(req: Pick<Request, 'is' | 'get' | 'body'>): Record<string, unknown> {
  if (!req.is('application/json')) throw new RequestError('Send JSON.', 415);
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body))
    throw new RequestError('Expected a JSON object.');
  if (req.get('origin') && URL.parse(req.get('origin')!)?.host !== req.get('host'))
    throw new RequestError('Cross-origin write denied.', 403);
  return req.body as Record<string, unknown>;
}

function cookies(req: import('node:http').IncomingMessage) {
  return new Map(
    (req.headers.cookie ?? '')
      .split(';')
      .map((part) => part.trim().split('=', 2) as [string, string]),
  );
}

export type ServiceLogin = {
  currentPrincipal?: (userId: string) => ReturnType<AuthenticationAdapter['verifyAccessToken']>;
  session: AuthenticationAdapter['verifyAccessToken'];
  bearer: AuthenticationAdapter['verifyAccessToken'];
  signIn(input: Record<string, unknown>): Promise<string>;
  revoke?(session: string): Promise<void>;
  operatorToken?(session: string): Promise<{ token: string; expiresIn: number }>;
};

export function createServiceAuth(
  login: ServiceLogin,
  secret: string,
  secure: boolean,
  tenantActive: (tenantId: string) => Promise<boolean> = async () => true,
) {
  if (secret.length < 32) throw new Error('A 32-character visitor secret is required.');
  const sign = (value: string) => createHmac('sha256', secret).update(value).digest();
  const sessionCookie = secure ? '__Host-' + sessionName : sessionName;
  const cookieSettings = {
    httpOnly: true,
    sameSite: 'strict' as const,
    secure,
    path: secure ? '/' : '/api',
  };

  async function identity(req: Request, required: boolean) {
    const header = req.get('authorization');
    if (header && !/^Bearer \S+$/.test(header)) throw new RequestError('Invalid credentials.', 401);
    const token = cookies(req).get(sessionCookie);
    const principal = header
      ? await login.bearer(header.slice(7))
      : token && (await login.session(token));
    if (!principal && (required || header)) throw new RequestError('Sign in to continue.', 401);
    if (principal && !(await tenantActive(principal.tenantId)))
      throw new RequestError('Tenant is not active.', 403);
    return principal || undefined;
  }
  function visitor(req: Request) {
    const [id, proof] = (cookies(req).get(visitorName) ?? '').split('.');
    if (!/^[a-f0-9]{32}$/.test(id) || !/^[a-f0-9]{64}$/.test(proof ?? '')) return;
    if (timingSafeEqual(sign(id), Buffer.from(proof, 'hex'))) return 'a:' + id;
  }
  function consent(req: Request, res: Response, enabled: boolean) {
    if (!enabled) return res.clearCookie(visitorName, cookieSettings);
    if (!visitor(req)) {
      const id = randomBytes(16).toString('hex');
      res.cookie(visitorName, id + '.' + sign(id).toString('hex'), {
        ...cookieSettings,
        maxAge: 90 * 86400000,
      });
    }
  }
  async function signIn(req: Request, res: Response, input: Record<string, unknown>) {
    const token = await login.signIn(input);
    const principal = await login.session(token);
    if (!principal || !(await tenantActive(principal.tenantId))) {
      await login.revoke?.(token);
      throw new RequestError('Tenant session is unavailable.', 403);
    }
    const previous = cookies(req).get(sessionCookie);
    if (previous) await login.revoke?.(previous);
    res.cookie(sessionCookie, token, cookieSettings);
  }
  async function signOut(req: Request, res: Response) {
    const previous = cookies(req).get(sessionCookie);
    if (previous) await login.revoke?.(previous);
    res.clearCookie(sessionCookie, cookieSettings);
    res.clearCookie(visitorName, cookieSettings);
  }
  async function operatorToken(req: Request) {
    const session = cookies(req).get(sessionCookie);
    if (!session || !login.operatorToken) throw new RequestError('Operator sign-in required.', 401);
    const principal = await login.session(session);
    if (!principal || !(await tenantActive(principal.tenantId)))
      throw new RequestError('Tenant session is unavailable.', 403);
    return login.operatorToken(session);
  }
  return {
    identity,
    visitor,
    consent,
    signIn,
    signOut,
    operatorToken,
    browserSession: (req: import('node:http').IncomingMessage) => cookies(req).get(sessionCookie),
  };
}

export function createLocalLogin(tenantId: string) {
  const credentials = [
    {
      label: 'author',
      permissions: [
        'console:onboarding:read',
        'console:onboarding:write',
        'flags:read',
        'flags:write',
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
        'storage:read',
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
        'workspaces:write',
        'projects:read',
        'projects:write',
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
        'config:read',
        'config:edit',
        'audit:read',
        'config:review',
        'config:public',
        'miner:read',
        'miner:admin',
        'miner:privacy',
      ],
    },
    {
      label: 'reviewer',
      permissions: [
        'console:onboarding:read',
        'flags:read',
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
        'storage:read',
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
        'console:approvals:decide',
        'payments:refund',
        'audit:read',
        'config:read',
        'config:review',
        'config:public',
        'miner:read',
      ],
    },
    { label: 'member', permissions: ['category-records:read', 'category-records:write'] },
  ].map((actor) => ({ ...actor, token: randomBytes(32).toString('base64url') }));
  const authentication: AuthenticationAdapter = {
    async verifyAccessToken(token) {
      const actor = credentials.find((entry) => entry.token === token);
      if (actor)
        return { tenantId, userId: actor.label, roles: [], permissions: actor.permissions };
    },
  };
  const login: ServiceLogin = {
    async currentPrincipal(userId) {
      const actor = credentials.find((entry) => entry.label === userId);
      return actor ? { tenantId, userId, roles: [], permissions: actor.permissions } : undefined;
    },
    session: authentication.verifyAccessToken,
    bearer: authentication.verifyAccessToken,
    async signIn({ token }) {
      if (typeof token !== 'string' || !(await authentication.verifyAccessToken(token)))
        throw new RequestError('Invalid credentials.', 401);
      return token;
    },
  };
  return { login, credentials };
}
