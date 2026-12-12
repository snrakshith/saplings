import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { ConsoleStore } from '../../src/server/store.ts';
import { createConsoleApp } from '../../src/server/app.ts';
import { createSdkCustomerAccounts } from '../../src/server/customers/customer-accounts.ts';
import { createSdkFixture } from './sdk-providers.mjs';
import { createPlatformFixture } from './platform.mjs';

/** Ephemeral, loopback-only console with injected providers. No production startup imports this. */
export async function startConsoleFixture() {
  const store = new ConsoleStore(':memory:');
  const runtime = createSdkFixture();
  const platform = createPlatformFixture();
  const token = () => randomBytes(32).toString('base64url');
  const admin = token();
  const editor = token();
  const operator = token();
  const viewer = token();
  const customers = new Map([
    [token(), { tenantId: 'fixture-alpha', actorId: 'fixture-customer-alpha' }],
    [token(), { tenantId: 'fixture-beta', actorId: 'fixture-customer-beta' }],
  ]);
  const membershipReceipts = new Map();
  const membershipFaults = { delivery: false, revocation: false };
  const membershipEffects = {
    invitationKey: randomBytes(32),
    async deliver(input) {
      if (!membershipReceipts.has(input.operationId))
        membershipReceipts.set(input.operationId, { kind: 'invite', ...input });
      if (membershipFaults.delivery) throw Error('fixture lost delivery acknowledgement');
    },
    async revoke(input) {
      if (!membershipReceipts.has(input.operationId))
        membershipReceipts.set(input.operationId, { kind: 'revoke', ...input });
      if (membershipFaults.revocation) throw Error('fixture lost revocation acknowledgement');
    },
  };
  const grants = Object.entries({ editor, operator, viewer }).map(([role, value]) => ({
    id: 'fixture-' + role,
    role,
    projects: ['fixture-portal'],
    environments: ['shared', 'development'],
    tokenSha256: createHash('sha256').update(value).digest('hex'),
  }));
  store.addProject({ id: 'fixture-portal', name: 'Fixture portal' });
  store.addProject({ id: 'fixture-other', name: 'Fixture other' });
  const server = createConsoleApp({
    store,
    token: admin,
    operators: grants,
    tenantRuntime: platform.tenant.provider,
    infrastructureProvider: platform.deployment.provider,
    infisicalStatus: platform.infisical,
    evidence: async (run, commit, attempt) => ({
      ...(await platform.evidence(run, commit, attempt)),
      mode: 'mock',
      verifiedSource: 'fixture',
      artifactContentsVerified: false,
    }),
    authenticateCustomer: async (value) => customers.get(value),
    customerRuntime: async (session, value) => {
      const verified = customers.get(value);
      if (
        !verified ||
        verified.tenantId !== session.tenantId ||
        verified.actorId !== session.actorId
      )
        return;
      return {
        sdk: runtime.sdk,
        context: runtime.context(session.tenantId, session.actorId, [
          'customer:admin',
          'memberships:read',
          'memberships:write',
          'roles:assign',
          'customer:billing:read',
          'customer:billing:change',
          'storage:read',
          'integration-settings:read',
          'integration-settings:update',
        ]),
        membershipEffects,
      };
    },
    customerAccounts: createSdkCustomerAccounts((session) => ({
      sdk: runtime.sdk,
      context: runtime.context(session.tenantId, session.actorId, [
        'memberships:read',
        'capabilities:SAAS-035:list',
        'capabilities:SAAS-178:list',
      ]),
      billingCustomerId: session.actorId,
    })),
    serviceTargets: [],
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  return {
    mode: 'mock',
    store,
    runtime,
    platform,
    membershipReceipts,
    membershipFaults,
    origin,
    credentials: { admin, editor, operator, viewer, customers: [...customers.keys()] },
    async request(path, credential, body, headers = {}) {
      if (!/^\/(?:api|customer-api)\//.test(path) || path.includes('\\') || path.startsWith('//'))
        throw Error('Fixture request path must remain local');
      const url = new URL(path, origin);
      if (url.origin !== origin) throw Error('External fixture requests forbidden');
      return fetch(url, {
        method: body === undefined ? 'GET' : 'POST',
        redirect: 'error',
        headers: {
          ...headers,
          authorization: 'Bearer ' + credential,
          'content-type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      });
    },
    async close() {
      await new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      try {
        await runtime.close();
      } finally {
        try {
          await platform.close();
        } finally {
          store.close();
        }
      }
    },
  };
}
