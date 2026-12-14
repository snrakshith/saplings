import { createHash, timingSafeEqual } from 'node:crypto';
import { once } from 'node:events';
import { createSapling, defineSaplingConfig, InMemoryStore, StoreRateState } from '@saplings/sdk';
import { createProjectApi, projectRoute } from './project-api.mjs';
import { createHttpInstrumentation, createObservability } from '@saplings/observability';
import { createProjectInbox } from './inbox.mjs';

if (process.env.NODE_ENV === 'production') throw new Error('Development fixture only');
const ownerToken = process.env.PROJECT_DEMO_OWNER_TOKEN;
const viewerToken = process.env.PROJECT_DEMO_VIEWER_TOKEN;
if (
  !ownerToken ||
  !viewerToken ||
  ownerToken.length < 32 ||
  viewerToken.length < 32 ||
  ownerToken === viewerToken
)
  throw new Error('Set two distinct random demo credentials');
const digest = (value) => createHash('sha256').update(value).digest();
const owner = {
  tenantId: 'demo-a',
  actorId: 'owner',
  permissions: [
    'projects:read',
    'projects:write',
    'audit:read',
    'billing:read',
    'billing:write',
    'plans:write',
    'notifications:read',
    'notifications:write',
  ],
};
const viewer = {
  tenantId: 'demo-b',
  actorId: 'viewer',
  permissions: ['projects:read', 'notifications:read'],
};
const credentials = [
  [digest(ownerToken), owner],
  [digest(viewerToken), viewer],
];
const store = new InMemoryStore();
const inbox = createProjectInbox(store);
const sdk = createSapling(
  defineSaplingConfig({
    app: { id: 'project-management-demo', environment: 'development' },
    providers: { store, notifications: inbox.notifications },
  }),
);
const plan = await sdk.billing.createPlan(owner, {
  name: 'Development trial',
  priceMinor: 0,
  currency: 'USD',
  features: ['projects'],
});
const server = createProjectApi({
  sdk,
  developmentSignIn: true,
  authenticate: async (token) =>
    credentials.find(([expected]) => timingSafeEqual(expected, digest(token)))?.[1],
  planForTenant: async (tenantId) => (tenantId === owner.tenantId ? plan.id : undefined),
  inboxForActor: inbox.inboxForActor,
  rateState: new StoreRateState(store),
  instrument: createHttpInstrumentation({
    telemetry: createObservability({ serviceName: 'project-api' }),
    route: projectRoute,
    metricPrefix: 'project.http',
    excludeRoutes: ['/health', '/ready'],
  }),
});
const port = Number(process.env.PROJECT_DEMO_PORT ?? '3000');
if (!Number.isInteger(port) || port < 0 || port > 65535)
  throw new Error('Invalid development port');
server.listen(port, '127.0.0.1');
await once(server, 'listening');
export { server };
