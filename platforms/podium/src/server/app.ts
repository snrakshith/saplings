import { requestContext, noStore, instrumentRequest } from '@saplings/middleware';
import { environments } from '../environments.js';
import type { ScmProvider } from './projects/provisioning/github.js';
import type { Qualification } from './projects/provisioning/live.js';
import type { BackgroundAuthorization } from './projects/provisioning/worker-authorization.js';
import { projectProvisioningRoutes } from './routes/project-provisioning.js';
import { configuredOwners } from './projects/provisioning/preview.js';
import { identityProvisioningRoutes } from './routes/identity-provisioning.js';
import type { IdentityProvisioning } from './identity-provisioning.js';
import { batch9Routes } from './routes/batch-9.js';
import type { createKubernetesDiagnostics } from './infrastructure/infrastructure-batch8.js';
import { RateLimiterMemory } from 'rate-limiter-flexible';
import { trackRequest } from './hosting-security.js';
import { consoleTracing, traceTenantProvider } from './telemetry.js';
import { resolve } from 'node:path';
import express from 'express';
import type { DeploymentProvider, createInfisicalStatusReader } from '@saplings/infra';

import type { githubEvidence } from './github-evidence.js';
import { InputError, object } from './input.js';
import { createConsoleToolRunner, type createReviewedScaffoldInstaller } from '@saplings/mcp';
import { accessPreview } from './governance/access-preview.js';
import { searchConsoleDirectory } from './catalog/directory-search.js';
import type { browserAuthentication } from './browser-auth.js';
import { starterDiscovery } from './discovery/starter.js';
import { authorizeConsole, currentOperator, localRequestsOnly } from './middleware/access.js';
import type { enterpriseAuthenticator } from './middleware/enterprise-auth.js';
import { environmentAllowed, scopeForProject } from './middleware/operator-policy.js';
import { auditRequests } from './middleware/audit.js';
import { consoleRateLimit } from './middleware/rate-limit.js';
import { apiNotFound, handleError } from './middleware/errors.js';
import { softwareReleaseRoutes } from './routes/software-releases.js';
import { catalogComponentRoutes } from './routes/catalog-components.js';
import { developerTeamRoutes } from './routes/developer-teams.js';
import { applicationLifecycleRoutes } from './routes/application-lifecycle.js';
import { batch11Routes } from './routes/batch-11.js';
import { securityEvidenceRoutes } from './routes/security-evidence.js';
import { scorecardRoutes } from './routes/scorecards.js';
import { adapterGovernanceRoutes } from './routes/adapter-governance.js';
import type { ApplicationDriver } from './applications/application-lifecycle.js';
import { projectRoutes } from './routes/projects.js';
import { deliveryPlatformRoutes } from './routes/delivery-platform.js';
import { sqliteDraftRepository } from './draft-repository.js';
import { infrastructureOperationsRoutes } from './routes/infrastructure-operations.js';
import type { InfrastructureOperations } from './infrastructure/infrastructure-operations.js';
import { infrastructureGovernanceRoutes } from './routes/infrastructure-governance.js';
import type { GovernanceHost } from './infrastructure/infrastructure-governance.js';
import { infrastructureRoutes, type InfrastructureWriter } from './routes/infrastructure.js';
import { serviceRoutes, type ServiceTarget } from './routes/services.js';
import { setupRoutes } from './routes/setup.js';
import { harborRuntimeRoutes } from './routes/harbor-runtime.js';
import { runtimeInspectionRoutes } from './routes/runtime-inspection.js';
import type { HarborRuntimeProvider } from './harbor-runtime.js';
import { runtimeTenantRoutes } from './routes/runtime-tenant.js';
import type { TenantRuntimeProvider } from './runtime-tenant.js';
import { tenantRoutes } from './routes/tenants.js';
import { customerRoutes, type CustomerAuthenticator } from './routes/customer.js';
import type { CustomerAccountProvider } from './customers/customer-accounts.js';
import type { ConsoleStore } from './store.js';
import { emergencyAccessRoutes } from './routes/emergency-access.js';
import { operatorGrantRoutes } from './routes/operator-grants.js';
import {
  browserBoundary,
  trustedIngress,
  hostingConfig,
  requestLogs,
  type HostingConfig,
  lifecycle,
} from './hosting-security.js';

export function createConsoleApp({
  store,
  auditRepository = store,
  catalogDecisionStore,
  sharedIngressBudget = () => store.ingress(ingressMaximum),
  token,
  webRoot,
  starterPort,
  serviceTargets,
  operators,
  enterprise,
  browser,
  emergencyApprovers,
  evidence,
  authenticateCustomer,
  customerRuntime,
  customerAccounts,
  infrastructureProvider,
  infrastructureDiagnostics,
  infrastructureOperations,
  infrastructureGovernanceHost,
  awsInventory,
  infisicalStatus,
  scaffoldInstaller,
  projectProvisioningOwners = [],
  projectProvisioningMock = false,
  projectProvisioningProvider,
  projectProvisioningQualification = {},
  projectProvisioningBackground,
  applicationDriver,
  applicationTargets,
  tenantRuntime,
  identityProvisioning,
  harborRuntime,
  runtimeInspection,
  postgresDeliveryHealth,
  deliveryReconciliation,
  deliveryObservation,
  deliveryDiagnostics,
  deliveryOtaRollout,
  writer,
  ingressMaximum = 600,
  hosting,
  health = lifecycle(),
  dependenciesReady = () => true,
  log,
}: {
  store: ConsoleStore;
  catalogDecisionStore?: import('@saplings/sdk').Store;
  auditRepository?: import('./audit-repository.js').AuditRepository;
  sharedIngressBudget?: () =>
    { allowed: boolean; retryAfter: number } | Promise<{ allowed: boolean; retryAfter: number }>;
  ingressMaximum?: number;
  hosting?: HostingConfig;
  health?: ReturnType<typeof lifecycle>;
  dependenciesReady?: () => boolean;
  log?: (line: string) => void;
  token: string;
  webRoot?: string;
  starterPort?: number;
  serviceTargets?: ServiceTarget[];
  operators?: unknown;
  enterprise?: ReturnType<typeof enterpriseAuthenticator>;
  browser?: ReturnType<typeof browserAuthentication>;
  emergencyApprovers?: readonly string[];
  evidence?: ReturnType<typeof githubEvidence>;
  authenticateCustomer?: CustomerAuthenticator;
  customerRuntime?: import('./customers/customer-runtime.js').CustomerRuntimeResolver;
  customerAccounts?: CustomerAccountProvider;
  infrastructureProvider?: DeploymentProvider;
  infrastructureDiagnostics?: ReturnType<typeof createKubernetesDiagnostics>;
  infrastructureOperations?: InfrastructureOperations;
  infrastructureGovernanceHost?: GovernanceHost;
  awsInventory?: ReturnType<typeof import('./infrastructure/host-providers.js').hostAwsInventory>;
  infisicalStatus?: ReturnType<typeof createInfisicalStatusReader>;
  scaffoldInstaller?: ReturnType<typeof createReviewedScaffoldInstaller>;
  projectProvisioningOwners?: readonly string[];
  projectProvisioningMock?: boolean;
  projectProvisioningProvider?: ScmProvider;
  projectProvisioningQualification?: Qualification;
  projectProvisioningBackground?: BackgroundAuthorization;
  writer?: InfrastructureWriter;
  tenantRuntime?: TenantRuntimeProvider;
  identityProvisioning?: IdentityProvisioning;
  harborRuntime?: HarborRuntimeProvider;
  runtimeInspection?: ReturnType<typeof import('./runtime-inspection.js').runtimeInspectionHost>;
  postgresDeliveryHealth?: import('./altair/postgres-health-view.js').PostgresHealthReader;
  deliveryReconciliation?: import('./delivery/reconciliation-router.js').ReconciliationRouter;
  deliveryObservation?: import('./delivery/provider-observation.js').DeliveryObservationReader;
  deliveryDiagnostics?: import('./delivery/provider-diagnostics.js').DeliveryDiagnosticsReader;
  deliveryOtaRollout?: import('./flow/ota-rollout-port.js').OtaRolloutPort;
  applicationDriver?: ApplicationDriver;
  applicationTargets?: readonly import('@saplings/infra').DeploymentTarget[];
}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', false);
  // Protect sensitive responses even when ingress, rate limiting or auth rejects early.
  app.use(requestContext());
  app.use(['/api', '/auth', '/customer-api'], noStore());
  app.use(
    instrumentRequest((req, res, next) => {
      consoleTracing(req as express.Request, res as express.Response, next);
    }),
  );
  if (log) app.use(requestLogs(log));
  if (hosting) {
    const config = hostingConfig(hosting.origin, hosting.proxies);
    app.locals.consoleOrigin = config.origin;
    app.set('trust proxy', (ip: string, hop: number) => hop === 0 && config.proxies.includes(ip));
    app.use(trustedIngress(config));
  } else app.use(localRequestsOnly);
  app.use(browserBoundary());
  app.get('/health/live', (_req, res) =>
    res.set('Cache-Control', 'no-store').json({ status: 'ok' }),
  );
  app.get('/health/ready', (_req, res) => {
    let ready = false;
    try {
      ready = !health.draining() && store.ready() && dependenciesReady();
    } catch {
      /* fail closed */
    }
    res
      .set('Cache-Control', 'no-store')
      .status(ready ? 200 : 503)
      .json({ status: ready ? 'ready' : 'unavailable' });
  });
  app.use((_req, res, next) => {
    if (!health.admit(_req, res)) {
      res.status(503).json({ error: 'Console is draining.' });
      return;
    }
    next();
  });
  const localIngress = new RateLimiterMemory({ points: 600, duration: 60 });
  app.use(async (req, res, next) =>
    trackRequest(req, async () => {
      try {
        await localIngress.consume(req.ip!);
      } catch {
        res.set('Retry-After', '60').status(429).json({ error: 'Too many console requests.' });
        return;
      }
      if (!res.destroyed) next();
    }),
  );
  app.use(consoleRateLimit(600, store.rateLimit('console-ingress')));
  if (!Number.isSafeInteger(ingressMaximum) || ingressMaximum < 1 || ingressMaximum > 600)
    throw Error('Invalid shared ingress limit');
  app.use(async (req, res, next) =>
    trackRequest(req, async () => {
      const budget = await sharedIngressBudget();
      if (!budget.allowed) {
        res
          .set('Retry-After', String(budget.retryAfter))
          .status(429)
          .json({ error: 'Too many console requests.' });
        return;
      }
      if (!res.destroyed) next();
    }),
  );

  if (browser) app.use(browser.router);
  else app.get('/auth/status', (_req, res) => res.json({ enabled: false, session: false }));
  app.use(
    '/customer-api',
    customerRoutes(authenticateCustomer, store.customer, customerRuntime, customerAccounts),
  );

  // A failed provisioned lookup must not fall back to an unrelated fixed repository.
  store.catalogComponents.configureProvisionedEvidenceHost((project, component, commit) =>
    store.projectProvisioning.live.refreshCatalogEvidence(
      project,
      component,
      commit,
      projectProvisioningProvider,
    ),
  );
  const api = express.Router();
  api.use(
    authorizeConsole(token, operators, enterprise, browser, (header) =>
      store.managedGrants.authenticate(header),
    ),
  );
  api.use(auditRequests(auditRepository));
  api.get('/session', (_req, res) => {
    const { id, role, environments, projectEnvironments } = currentOperator(res);
    res.json({
      id,
      role,
      ...(environments && { environments }),
      ...(projectEnvironments && { projectEnvironments }),
    });
  });
  api.get('/platform-organizations', async (req, res) => {
    const actor = currentOperator(res);
    if (req.get('authorization') || !actor.id.startsWith('sso:'))
      throw new InputError('Verified browser identity required.', 403);
    const organizations = actor.platformOrganizations;
    const enabled =
      enterprise?.organizationAdminEnabled === true && actor.organizationEnforced === true;
    const identity = enabled ? await browser?.identityAuthorization(req) : undefined;
    res.json({
      available: organizations !== undefined,
      ...(actor.projectEnvironments && { projectEnvironments: actor.projectEnvironments }),
      administrationEnabled:
        enterprise?.organizationAdminEnabled === true && actor.organizationEnforced === true,
      organizations: (organizations ?? []).map((org) => ({
        ...org,
        ...(identity &&
          org.role === 'org-owner' && {
            bindingCeilings: enterprise?.organizationProjectCeiling(identity.subject, org.id) ?? {},
          }),
        ...(enabled &&
          org.role === 'org-owner' &&
          enterprise?.organizationCanArchive(org.id) && { canArchive: true }),
      })),
      ...(identity && {
        creationSlots:
          enterprise
            ?.organizationCreationSlots(identity.subject)
            .filter((slot) => !organizations?.some((org) => org.id === slot.id)) ?? [],
      }),
    });
  });
  api.get('/ci-evidence', async (req, res) =>
    trackRequest(req, async () => {
      if (currentOperator(res).role !== 'admin')
        throw new InputError('Console admin required.', 403);
      if (!evidence) throw new InputError('GitHub evidence is not configured.', 503);
      res.json(await evidence(req.query.run, req.query.commit, req.query.attempt));
    }),
  );
  api.get('/ci-evidence-history', async (req, res) =>
    trackRequest(req, async () => {
      if (currentOperator(res).role !== 'admin')
        throw new InputError('Console admin required.', 403);
      if (!evidence) throw new InputError('GitHub evidence is not configured.', 503);
      res.json(await evidence.history(req.query.page));
    }),
  );
  api.get('/ci-branch-protection', async (req, res) =>
    trackRequest(req, async () => {
      if (currentOperator(res).role !== 'admin')
        throw new InputError('Console admin required.', 403);
      if (!evidence) throw new InputError('GitHub evidence is not configured.', 503);
      res.json(await evidence.protection(req.query.branch));
    }),
  );
  api.get('/aws-inventory', async (req, res) =>
    trackRequest(req, async () => {
      if (currentOperator(res).role !== 'admin')
        throw new InputError('Console admin required.', 403);
      if (!awsInventory) {
        res.json({ configured: false, scopes: [], items: [], next: null });
        return;
      }
      if (!Object.keys(req.query).length) {
        res.json({ configured: true, scopes: awsInventory.scopes() });
        return;
      }
      const { account, region, service, after, view } = req.query;
      if (view === 'graph') {
        if (
          typeof account !== 'string' ||
          typeof region !== 'string' ||
          Object.keys(req.query).some((k) => !['account', 'region', 'view'].includes(k))
        )
          throw new InputError('Invalid AWS graph query.');
        if (!awsInventory.scopes().some((s) => s.account === account && s.region === region))
          throw new InputError('AWS scope not configured.', 404);
        try {
          res.json({
            configured: true,
            checkedAt: new Date().toISOString(),
            ...(await awsInventory.graph({ account, region })),
          });
        } catch {
          throw new InputError('AWS dependency graph unavailable.', 502);
        }
        return;
      }
      if (
        typeof account !== 'string' ||
        typeof region !== 'string' ||
        typeof service !== 'string' ||
        !['vpc', 'subnet', 'ec2', 'eks', 'rds'].includes(service) ||
        (after !== undefined && typeof after !== 'string') ||
        Object.keys(req.query).some((k) => !['account', 'region', 'service', 'after'].includes(k))
      )
        throw new InputError('Invalid AWS inventory query.');
      if (!awsInventory.scopes().some((s) => s.account === account && s.region === region))
        throw new InputError('AWS scope not configured.', 404);
      try {
        res.json({
          configured: true,
          checkedAt: new Date().toISOString(),
          ...(await awsInventory.read(
            { account, region },
            service as import('./infrastructure/infrastructure-batch8.js').AwsService,
            50,
            after as string | undefined,
          )),
        });
      } catch {
        throw new InputError('AWS inventory unavailable or cursor invalid.', 502);
      }
    }),
  );
  api.get('/directory-search', async (req, res) =>
    trackRequest(req, async () => {
      res.json(
        await searchConsoleDirectory(
          store,
          currentOperator(res),
          req.query,
          res.locals.nativeResourceAllowed,
          res.locals.nativeDirectory,
        ),
      );
    }),
  );
  api.get('/access-preview', (req, res) => {
    res.json(accessPreview(currentOperator(res), req.query));
  });
  api.get('/console-audit', async (req, res) =>
    trackRequest(req, async () => {
      if (currentOperator(res).role !== 'admin')
        throw new InputError('Console admin required.', 403);
      const { actor, project, tenant, environment, action, requestId, status, before } = req.query;
      const filter = (value: unknown) => {
        if (value === undefined) return undefined;
        if (typeof value !== 'string' || !/^[a-zA-Z0-9_.:@-]{1,200}$/.test(value))
          throw new InputError('Invalid audit filter.');
        return value;
      };
      if (
        status !== undefined &&
        status !== 'intent' &&
        (typeof status !== 'string' || !/^[1-5][0-9]{2}$/.test(status))
      )
        throw new InputError('Invalid audit status.');
      const cursor = before === undefined ? undefined : Number(before);
      if (
        before !== undefined &&
        (typeof before !== 'string' || !Number.isSafeInteger(cursor) || Number(cursor) < 1)
      )
        throw new InputError('Invalid audit cursor.');
      res.json(
        await auditRepository.consoleAudit({
          actor: filter(actor),
          project: filter(project),
          tenant: filter(tenant),
          environment: filter(environment),
          action: filter(action),
          requestId: filter(requestId),
          status: status === undefined || status === 'intent' ? status : Number(status),
          before: cursor,
        }),
      );
    }),
  );
  api.use(express.json({ limit: '8mb', inflate: false }));
  api.post('/platform-organizations/create', async (req, res) =>
    trackRequest(req, async () => {
      const actor = currentOperator(res);
      if (
        req.get('authorization') ||
        !actor.organizationEnforced ||
        !enterprise?.organizationAdminEnabled ||
        !browser ||
        !(await browser.freshMfa(req))
      )
        throw new InputError('Verified browser identity with fresh MFA required.', 403);
      const identity = await browser.identityAuthorization(req);
      const body = object(req.body);
      if (
        !identity ||
        Object.keys(body).length !== 2 ||
        typeof body.organizationId !== 'string' ||
        typeof body.name !== 'string' ||
        !body.name.trim() ||
        body.name.length > 100 ||
        !enterprise
          .organizationCreationSlots(identity.subject)
          .some((slot) => slot.id === body.organizationId)
      )
        throw new InputError('Organization provisioning not authorized.', 403);
      const result = await enterprise.organizationOperation(
        identity.authorization,
        body.organizationId,
        {
          action: 'organization-create',
          name: body.name,
        },
        [],
        res.locals.auditRequestId,
      );
      res.status(result.status).json(result.data);
    }),
  );
  api.post('/platform-organizations/accept', async (req, res) =>
    trackRequest(req, async () => {
      const actor = currentOperator(res);
      if (
        req.get('authorization') ||
        !actor.organizationEnforced ||
        !enterprise?.organizationAdminEnabled ||
        !browser
      )
        throw new InputError('Verified browser identity required.', 403);
      const body = object(req.body);
      if (
        Object.keys(body).length !== 2 ||
        typeof body.organizationId !== 'string' ||
        !enterprise.organizationIsConfigured(body.organizationId) ||
        typeof body.code !== 'string' ||
        !/^[A-Za-z0-9_-]{43}$/.test(body.code)
      )
        throw new InputError('Invalid invitation or organization.');
      const identity = await browser.identityAuthorization(req);
      if (!identity) throw new InputError('Verified browser session required.', 401);
      const result = await enterprise.organizationOperation(
        identity.authorization,
        body.organizationId,
        { action: 'invite-accept', code: body.code },
        [],
        res.locals.auditRequestId,
      );
      res.status(result.status).json(result.data);
    }),
  );
  api.post('/platform-organizations/:orgId/admin', async (req, res) =>
    trackRequest(req, async () => {
      const actor = currentOperator(res);
      const orgId = req.params.orgId;
      const org = actor.platformOrganizations?.find((item) => item.id === orgId);
      if (
        req.get('authorization') ||
        !actor.organizationEnforced ||
        !org ||
        !enterprise?.organizationAdminEnabled ||
        !browser
      )
        throw new InputError('Verified organization administrator required.', 403);
      const operation = object(req.body);
      const action = String(operation.action);
      const admin = ['org-owner', 'org-admin'].includes(org.role);
      const delegated = [
        'teams',
        'team-rename',
        'access-list',
        'access-request',
        'access-revoke',
        'ownership-list',
        'project-permission-list',
        'project-permission-request',
        'project-permission-revoke',
      ].includes(action);
      if (!admin && !delegated) throw new InputError('Organization administrator required.', 403);
      if (
        action === 'organization-archive' &&
        (org.role !== 'org-owner' || !enterprise.organizationCanArchive(orgId))
      )
        throw new InputError(
          'Detach every host project binding and authorize archival first.',
          403,
        );
      if (
        ![
          'members',
          'invitations',
          'audit',
          'invite',
          'invite-revoke',
          'member-role',
          'member-remove',
          'member-suspend',
          'member-reactivate',
          'organization-rename',
          'organization-archive',
          'teams',
          'team-create',
          'team-access-review',
          'project-access-review',
          'ownership-list',
          'ownership-assign',
          'project-binding-list',
          'project-binding-set',
          'project-role-list',
          'project-role-set',
          'project-role-revoke',
          'project-permission-list',
          'project-permission-request',
          'project-permission-approve',
          'project-permission-deny',
          'project-permission-revoke',
          'service-account-list',
          'service-account-create',
          'service-account-rotate',
          'service-account-revoke',
          'team-rename',
          'team-projects',
          'team-archive',
          'team-member-set',
          'team-member-remove',
          'team-requestable',
          'access-list',
          'access-request',
          'access-approve',
          'access-deny',
          'access-revoke',
          'roles',
          'role-create',
          'role-update',
          'role-archive',
        ].includes(action)
      )
        throw new InputError('Unsupported organization operation.');
      if (
        ![
          'members',
          'invitations',
          'audit',
          'teams',
          'roles',
          'access-list',
          'ownership-list',
          'project-role-list',
          'service-account-list',
          'project-binding-list',
          'project-permission-list',
          'team-access-review',
          'project-access-review',
        ].includes(action) &&
        !(await browser.freshMfa(req))
      )
        throw new InputError('Fresh MFA required for organization administration.', 403);
      const identity = await browser.identityAuthorization(req);
      if (!identity) throw new InputError('Verified browser session required.', 401);
      if (
        [
          'ownership-assign',
          'project-role-list',
          'project-role-set',
          'project-permission-request',
          'project-access-review',
        ].includes(action)
      ) {
        if (
          typeof operation.projectId !== 'string' ||
          !org.projects.includes(operation.projectId) ||
          !environmentAllowed(scopeForProject(actor, operation.projectId), 'shared')
        )
          throw new InputError('Project ownership scope denied.', 403);
        await store.project(operation.projectId);
      }
      if (action === 'project-binding-list' || action === 'project-binding-set') {
        if (org.role !== 'org-owner') throw new InputError('Organization owner required.', 403);
        const ceilings = enterprise.organizationProjectCeiling(identity.subject, orgId);
        const permittedProjects = Object.keys(ceilings).filter((project) =>
          ceilings[project]!.includes('shared'),
        );
        if (action === 'project-binding-set') {
          if (
            Object.hasOwn(operation, 'ceiling') ||
            typeof operation.projectId !== 'string' ||
            !permittedProjects.includes(operation.projectId)
          )
            throw new InputError('Project binding outside host ceiling.', 403);
          await store.project(operation.projectId);
          operation.ceiling = ceilings[operation.projectId];
        }
        const result = await enterprise.organizationOperation(
          identity.authorization,
          orgId,
          operation,
          permittedProjects,
          res.locals.auditRequestId,
        );
        res.status(result.status).json(result.data);
        return;
      }
      const allowedProjects = org.projects.filter((project) =>
        environmentAllowed(scopeForProject(actor, project), 'shared'),
      );
      if (action === 'service-account-create') {
        if (
          !Array.isArray(operation.projects) ||
          operation.projects.some(
            (project) => typeof project !== 'string' || !allowedProjects.includes(project),
          )
        )
          throw new InputError('Service account project scope denied.', 403);
        for (const project of operation.projects) await store.project(project as string);
      }
      if (action.startsWith('service-account-')) {
        if (Object.hasOwn(operation, 'ceiling'))
          throw new InputError('Unexpected service account field.');
        operation.ceiling = {
          role: actor.role,
          projects: Object.fromEntries(
            allowedProjects.map((project) => [
              project,
              [...environments, 'shared', 'default'].filter((environment) =>
                environmentAllowed(scopeForProject(actor, project), environment),
              ),
            ]),
          ),
        };
      }
      const result = await enterprise.organizationOperation(
        identity.authorization,
        orgId,
        operation,
        allowedProjects,
        res.locals.auditRequestId,
      );
      res.status(result.status).json(result.data);
    }),
  );
  api.use((req, _res, next) => {
    const parts = req.path
      .split('/')
      .filter(Boolean)
      .map((part) => {
        try {
          return decodeURIComponent(part);
        } catch {
          throw new InputError('Invalid project path.');
        }
      });
    if (
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
      parts[0] === 'projects' &&
      parts[1] &&
      !(parts[2] === 'governance' && parts[3] === 'transition' && parts.length === 4)
    )
      store.batch11.assertActive(parts[1]);
    next();
  });
  api.get('/scaffold-installation', (_req, res) => {
    if (currentOperator(res).role !== 'admin') throw new InputError('Console admin required.', 403);
    res.json({ enabled: Boolean(scaffoldInstaller) });
  });
  api.post('/scaffold-installation/review', async (req, res) =>
    trackRequest(req, async () => {
      if (currentOperator(res).role !== 'admin')
        throw new InputError('Console admin required.', 403);
      if (!scaffoldInstaller) throw new InputError('Scaffold installation is disabled.', 503);
      const input = object(req.body);
      if (Object.keys(input).length !== 2) throw new InputError('Invalid review request.');
      try {
        res.json(await scaffoldInstaller.review(input.tool, input.arguments));
      } catch {
        throw new InputError('Canonical generation failed or arguments were invalid.');
      }
    }),
  );
  api.post('/scaffold-installation/apply', async (req, res) =>
    trackRequest(req, async () => {
      if (currentOperator(res).role !== 'admin')
        throw new InputError('Console admin required.', 403);
      if (!scaffoldInstaller) throw new InputError('Scaffold installation is disabled.', 503);
      const input = object(req.body);
      if (Object.keys(input).length !== 4) throw new InputError('Invalid installation request.');
      try {
        res
          .status(201)
          .json(
            await scaffoldInstaller.apply(
              input.tool,
              input.arguments,
              input.digest,
              input.confirmation,
            ),
          );
      } catch {
        throw new InputError(
          'Installation rejected or incomplete. Review the host directory before retrying.',
          409,
        );
      }
    }),
  );
  let runDeveloperTool: ReturnType<typeof createConsoleToolRunner> | undefined;
  api.post('/developer-tools', async (req, res) =>
    trackRequest(req, async () => {
      const input = object(req.body);
      if (Object.keys(input).length !== 2 || typeof input.tool !== 'string')
        throw new InputError('Select a supported developer tool.');
      try {
        runDeveloperTool ??= createConsoleToolRunner();
        res.json(await runDeveloperTool(input.tool, input.arguments));
      } catch {
        throw new InputError('Developer tool unavailable or arguments invalid.', 400);
      }
    }),
  );
  api.post('/projects/:projectId/guide-feedback', (req, res) => {
    const actor = currentOperator(res);
    const projectId = req.params.projectId;
    if (actor.role !== 'admin' && !actor.projects.includes(projectId))
      throw new InputError('Console operator permission required.', 403);
    store.project(projectId);
    res.status(201).json(store.guideFeedback.submit(projectId, actor.id, req.body));
  });
  api.get('/projects/:projectId/guide-feedback', (req, res) => {
    if (currentOperator(res).role !== 'admin') throw new InputError('Console admin required.', 403);
    store.project(req.params.projectId);
    res.json(store.guideFeedback.list(req.params.projectId));
  });
  const discover = starterPort === undefined ? undefined : starterDiscovery(store, starterPort);
  const drafts = sqliteDraftRepository(store);
  api.use(
    operatorGrantRoutes(store.managedGrants),
    emergencyAccessRoutes(store.managedGrants, browser, emergencyApprovers),
    projectRoutes(drafts, discover),
    deliveryPlatformRoutes(
      drafts,
      store.websites,
      store.runtimeOperations,
      postgresDeliveryHealth,
      deliveryReconciliation,
      deliveryObservation,
      deliveryDiagnostics,
      deliveryOtaRollout,
    ),
    projectProvisioningRoutes(
      store.projectProvisioning,
      configuredOwners(projectProvisioningOwners),
      projectProvisioningMock,
      projectProvisioningProvider,
      projectProvisioningQualification,
      projectProvisioningBackground,
    ),
    softwareReleaseRoutes(store, store.softwareReleases),
    catalogComponentRoutes(
      {
        project: drafts.project,
        catalogComponents: store.catalogComponents,
        developerTeams: store.developerTeams,
        appendConsoleAudit: (event) => auditRepository.appendConsoleAudit(event),
      },
      catalogDecisionStore,
    ),
    developerTeamRoutes(
      {
        project: drafts.project,
        developerTeams: store.developerTeams,
        managedGrants: store.managedGrants,
      },
      () => [
        { id: 'local-admin', role: 'admin', projects: [] },
        ...(Array.isArray(operators)
          ? operators.map(
              (g: { id: string; role: string; projects: string[]; environments?: string[] }) => ({
                id: g.id,
                role: g.role,
                projects: g.projects,
                environments: g.environments,
              }),
            )
          : []),
        ...(enterprise?.reviewGrants?.() ?? []),
      ],
    ),
    batch9Routes(store.batch9Templates),
    batch11Routes(store, applicationTargets),
    applicationLifecycleRoutes(store, applicationDriver, applicationTargets),
    scorecardRoutes(store),
    securityEvidenceRoutes(store, evidence),
    adapterGovernanceRoutes(store),
    infrastructureOperationsRoutes(store, infrastructureOperations),
    infrastructureGovernanceRoutes(store, infrastructureGovernanceHost),
    infrastructureRoutes(
      store,
      infrastructureProvider,
      writer,
      infisicalStatus,
      infrastructureGovernanceHost,
      infrastructureDiagnostics,
    ),
    tenantRoutes(drafts),
    runtimeTenantRoutes(store, tenantRuntime && traceTenantProvider(tenantRuntime)),
    identityProvisioningRoutes(store, identityProvisioning),
    harborRuntimeRoutes(store, harborRuntime),
    runtimeInspectionRoutes(store, runtimeInspection),
    setupRoutes(drafts, store),
    serviceRoutes(serviceTargets, drafts),
  );
  api.use(apiNotFound);
  app.use('/api', api);

  if (webRoot) {
    app.use(express.static(resolve(webRoot), { dotfiles: 'deny' }));
  }
  app.use(handleError);
  return app;
}
