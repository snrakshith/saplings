import { identityProvisioning } from './identity-provisioning.js';
import { createPrivateTlsEdge, privateTlsEdgeSettings } from './private-tls-edge.js';
import {
  createKubernetesDiagnostics,
  readinessRunner,
} from './infrastructure/infrastructure-batch8.js';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { DatabaseSync } from 'node:sqlite';
import { auditDelivery, httpsAuditSink } from './audit-delivery.js';
import { randomBytes } from 'node:crypto';
import {
  createDeploymentController,
  createKubernetesDeploymentProvider,
  createInfisicalStatusReader,
  deploymentKey,
  type KubernetesBinding,
} from '@saplings/infra';
import { createDriftMonitor, createKubectlRunner } from '@saplings/infra/node';
import { mkdirSync } from 'node:fs';
import { createReviewedScaffoldInstaller } from '@saplings/mcp';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { acquireWriterLock } from './writer-lock.js';
import {
  provisioningAlertMonitor,
  registerProvisioningMetrics,
  traceScmProvider,
} from './telemetry.js';
import { provisioningWorker } from './projects/provisioning/worker.js';
import { projectProvisioningHost } from './projects/provisioning/host.js';
import { createConsoleApp } from './app.js';
import { enterpriseAuthenticator } from './middleware/enterprise-auth.js';
import { customerAuthenticator } from './middleware/customer-auth.js';
import { githubEvidence } from './github-evidence.js';
import { ConsoleStore } from './store.js';
import { createMockTenantRuntime } from './runtime-tenant.js';
import { SQLiteStore } from '@saplings/adapters/database/sqlite';
import { createHostTenantRuntime } from './runtime-tenant-host.js';
import { runtimeInspectionHost } from './runtime-inspection.js';
import { hostInfrastructureOperations } from './infrastructure/infrastructure-operations.js';
import { hostInfrastructureGovernance } from './infrastructure/infrastructure-governance.js';
import { nativeDeploymentPreflight } from './infrastructure/native-deployment-preflight.js';
import { hostAwsInventory } from './infrastructure/host-providers.js';
import { nativeAwsInventory } from './infrastructure/native-aws-inventory.js';
import { browserAuthentication } from './browser-auth.js';
import { memoryBrowserState } from './browser-state.js';
import { configureTimeouts, hostingStartup, lifecycle } from './hosting-security.js';
import { createAdapterProbeFixture } from './adapters/adapter-probe-fixture.js';
import { nativeAdapterProbe } from './adapters/adapter-probe-native.js';
import { sharedHostingConfig } from './shared-hosting.js';
import { browserKeyring } from './browser-keyring.js';
import { createGoldenPathMockDriver } from './applications/application-golden-path-mock.js';

process.umask(0o077);
if ((process.env.SAPLINGS_CONSOLE_BACKEND ?? 'sqlite') !== 'sqlite')
  throw Error('PostgreSQL runtime cutover is not enabled; refusing mixed persistence.');
const bindConfig = sharedHostingConfig(process.env);
if (bindConfig.mode === 'shared')
  throw Error('Direct remote binding is not enabled; use trusted loopback ingress.');
const { hosting, sessionKey, previousKeys: predecessors } = hostingStartup(process.env);
const rawRing = process.env.SAPLINGS_CONSOLE_SESSION_KEYRING;
if (rawRing && (sessionKey || predecessors.length))
  throw Error('Choose session key or keyring, not both.');
const sessionRing = rawRing
  ? (() => {
      const r = JSON.parse(rawRing);
      if (
        !r.keys ||
        Object.values(r.keys).some((v) => typeof v !== 'string' || !/^[a-fA-F0-9]{64}$/.test(v))
      )
        throw Error('Invalid session keyring.');
      return browserKeyring({
        active: r.active,
        legacy: r.legacy,
        keys: Object.fromEntries(
          Object.entries(r.keys).map(([id, value]) => [id, Buffer.from(String(value), 'hex')]),
        ),
      });
    })()
  : undefined;
const telemetryEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
let telemetrySdk: NodeSDK | undefined;
if (telemetryEndpoint) {
  const url = new URL(telemetryEndpoint);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw Error('Invalid OpenTelemetry endpoint.');
  process.env.OTEL_SERVICE_NAME ??= 'saplings-console';
  process.env.OTEL_EXPORTER_OTLP_PROTOCOL ??= 'http/protobuf';
  telemetrySdk = new NodeSDK();
  telemetrySdk.start();
}
const token = process.env.SAPLINGS_CONSOLE_TOKEN ?? randomBytes(32).toString('base64url');
if (token.length < 32) throw new Error('SAPLINGS_CONSOLE_TOKEN must be at least 32 characters.');
const port = Number(process.env.SAPLINGS_CONSOLE_PORT ?? '4178');
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error('Invalid SAPLINGS_CONSOLE_PORT.');
const edgeSettings = privateTlsEdgeSettings(process.env, hosting, port);
const edge = edgeSettings ? createPrivateTlsEdge(edgeSettings, port) : undefined;
const starterPort = Number(
  process.env.SAPLINGS_STARTER_PORT ?? process.env.SAPLINGS_SAMPLE_PORT ?? '3000',
);
if (!Number.isInteger(starterPort) || starterPort < 1 || starterPort > 65535)
  throw new Error('Invalid SAPLINGS_STARTER_PORT.');
const database = resolve(process.env.SAPLINGS_CONSOLE_DB ?? '.data/console.sqlite');
mkdirSync(dirname(database), { recursive: true, mode: 0o700 });
const evidenceKeys = process.env.SAPLINGS_CONSOLE_SCORECARD_KEYS;
const adapterFixtures = process.env.SAPLINGS_CONSOLE_ADAPTER_FIXTURES;
const nativeAdapterBindings = process.env.SAPLINGS_CONSOLE_ADAPTER_NATIVE_BINDINGS;
if (adapterFixtures && nativeAdapterBindings)
  throw Error('Choose live or fixture adapter bindings, not both');
const store = new ConsoleStore(
  database,
  evidenceKeys ? JSON.parse(evidenceKeys) : undefined,
  nativeAdapterBindings
    ? nativeAdapterProbe(JSON.parse(nativeAdapterBindings))
    : adapterFixtures
      ? createAdapterProbeFixture(JSON.parse(adapterFixtures))
      : undefined,
);
const auditEndpoint = process.env.SAPLINGS_CONSOLE_AUDIT_ENDPOINT;
const auditToken = process.env.SAPLINGS_CONSOLE_AUDIT_TOKEN;
const auditDestination = process.env.SAPLINGS_CONSOLE_AUDIT_DESTINATION;
if (
  [auditEndpoint, auditToken, auditDestination].some(Boolean) &&
  ![auditEndpoint, auditToken, auditDestination].every(Boolean)
)
  throw Error('Configure the audit endpoint, token and stable destination together.');
const auditDb = auditEndpoint ? new DatabaseSync(database) : undefined;
const delivery =
  auditDb && auditEndpoint && auditToken && auditDestination
    ? auditDelivery(auditDb, httpsAuditSink(auditEndpoint, auditToken), auditDestination)
    : undefined;
let auditRun: Promise<number> | undefined;
const auditTimer = delivery
  ? setInterval(() => {
      if (auditRun) return;
      auditRun = delivery.flush();
      void auditRun
        .catch(() => console.error('External audit delivery delayed; local evidence retained.'))
        .finally(() => {
          auditRun = undefined;
        });
    }, 5000)
  : undefined;
const webRoot = fileURLToPath(new URL('../web/', import.meta.url));

const starterTarget = {
  origin: process.env.SAPLINGS_SERVICE_ORIGIN ?? 'http://127.0.0.1:' + starterPort,
  projectId: process.env.SAPLINGS_SERVICE_PROJECT ?? 'saplings-starter',
  tenantId: process.env.SAPLINGS_SERVICE_TENANT ?? 'local',
};
const serviceTargets: unknown = process.env.SAPLINGS_SERVICE_TARGETS
  ? JSON.parse(process.env.SAPLINGS_SERVICE_TARGETS)
  : [starterTarget];
if (!Array.isArray(serviceTargets)) throw new Error('SAPLINGS_SERVICE_TARGETS must be an array.');
const operators: unknown = process.env.SAPLINGS_CONSOLE_OPERATORS
  ? JSON.parse(process.env.SAPLINGS_CONSOLE_OPERATORS)
  : [];
const enterprise = process.env.SAPLINGS_CONSOLE_ENTERPRISE
  ? enterpriseAuthenticator({
      ...JSON.parse(process.env.SAPLINGS_CONSOLE_ENTERPRISE),
      clientSecret: process.env.SAPLINGS_CONSOLE_ENTERPRISE_CLIENT_SECRET,
    })
  : undefined;
const browserSettings = process.env.SAPLINGS_CONSOLE_BROWSER_AUTH;
const origin = hosting?.origin ?? 'http://127.0.0.1:' + port;
const health = lifecycle();
if (browserSettings && !enterprise)
  throw Error('Browser login requires enterprise token introspection.');
if (
  browserSettings &&
  JSON.parse(browserSettings).issuer !== JSON.parse(process.env.SAPLINGS_CONSOLE_ENTERPRISE!).issuer
)
  throw Error('Browser issuer must match the introspection issuer.');
const browserState =
  sessionRing || sessionKey
    ? store.browserState(
        sessionRing ?? Buffer.from(sessionKey!, 'hex'),
        browserSettings
          ? origin +
              '|' +
              JSON.parse(browserSettings).issuer +
              '|' +
              JSON.parse(browserSettings).clientId
          : origin,
        predecessors.map((k) => Buffer.from(k, 'hex')),
      )
    : memoryBrowserState();
let maintenanceHealthy = true;
const maintain = () => {
  try {
    browserState.cleanup?.(Date.now(), 100);
    browserState.rotate?.(100);
    store.projectProvisioning.purgeExpiredReviews();
    projectBackground?.purge();
    void provisioningAlerts.check();
    maintenanceHealthy = true;
  } catch {
    maintenanceHealthy = false;
    console.error(JSON.stringify({ event: 'console.session-maintenance', status: 'failed' }));
  }
};
const browser =
  browserSettings && enterprise
    ? browserAuthentication(
        {
          ...JSON.parse(browserSettings),
          redirectUri: origin + '/auth/callback',
        },
        enterprise,
        fetch,
        Date.now,
        browserState,
        hosting?.origin,
        (event, actor, status) =>
          store.appendConsoleAudit({
            actor: actor ?? 'anonymous',
            action: 'auth.' + event,
            method: 'POST',
            project: null,
            tenant: null,
            environment: null,
            requestId: randomBytes(16).toString('hex'),
            status,
          }),
        store.rateLimit('console-auth'),
        store.personalSettings,
      )
    : undefined;
const customerSettings = process.env.SAPLINGS_CUSTOMER_AUTH
  ? JSON.parse(process.env.SAPLINGS_CUSTOMER_AUTH)
  : undefined;
if (customerSettings && process.env.SAPLINGS_CONSOLE_ENTERPRISE) {
  const operatorSettings = JSON.parse(process.env.SAPLINGS_CONSOLE_ENTERPRISE);
  if (customerSettings.audience === operatorSettings.audience)
    throw Error('Customer and console audiences must be distinct.');
}
const authenticateCustomer = customerSettings
  ? customerAuthenticator({
      ...customerSettings,
      clientSecret: process.env.SAPLINGS_CUSTOMER_CLIENT_SECRET,
    })
  : undefined;
const evidenceRepository = process.env.SAPLINGS_CONSOLE_GITHUB_REPOSITORY;
const evidenceToken = process.env.SAPLINGS_CONSOLE_GITHUB_TOKEN;
if (Boolean(evidenceRepository) !== Boolean(evidenceToken))
  throw Error('Configure both GitHub evidence settings.');
const evidence =
  evidenceRepository && evidenceToken
    ? githubEvidence(evidenceRepository, evidenceToken)
    : undefined;
// Opt-in trusted local host bindings. No provider is enabled by default.
const infrastructureConfig = process.env.SAPLINGS_CONSOLE_INFRASTRUCTURE
  ? JSON.parse(process.env.SAPLINGS_CONSOLE_INFRASTRUCTURE)
  : undefined;
const writer =
  infrastructureConfig && process.platform === 'linux' ? acquireWriterLock(database) : undefined;
const infrastructureRunner = infrastructureConfig
  ? createKubectlRunner({
      binary: infrastructureConfig.binary,
      writerLockFd: writer?.fd,
      kubeconfig: infrastructureConfig.kubeconfig,
    })
  : undefined;
const infrastructureProvider = infrastructureRunner
  ? store.infrastructure.withDispatchJournal(
      createKubernetesDeploymentProvider(
        infrastructureConfig.readinessTimeoutSeconds === undefined
          ? infrastructureRunner
          : readinessRunner(infrastructureRunner, infrastructureConfig.readinessTimeoutSeconds),
        infrastructureConfig.bindings,
      ),
    )
  : undefined;
const infrastructureDiagnostics = infrastructureRunner
  ? createKubernetesDiagnostics(
      createKubectlRunner({
        binary: infrastructureConfig.binary,
        kubeconfig: infrastructureConfig.kubeconfig,
        timeoutMs: 5000,
      }),
      infrastructureConfig.bindings,
    )
  : undefined;
const syncConfig = process.env.SAPLINGS_CONSOLE_INFISICAL_STATUS
  ? JSON.parse(process.env.SAPLINGS_CONSOLE_INFISICAL_STATUS)
  : undefined;
const infisicalStatus = syncConfig
  ? createInfisicalStatusReader(
      createKubectlRunner({
        binary: syncConfig.binary,
        kubeconfig: syncConfig.kubeconfig,
        timeoutMs: 5000,
      }),
      syncConfig.bindings,
    )
  : undefined;
const driftInterval = infrastructureConfig?.driftIntervalMs;
const driftMonitor =
  infrastructureProvider && driftInterval !== undefined
    ? (() => {
        const targets = (infrastructureConfig.bindings as KubernetesBinding[]).map(
          ({ target }) => target,
        );
        const allowed = new Set(targets.map(deploymentKey));
        const controller = createDeploymentController(
          store.infrastructure,
          infrastructureProvider,
          (actor, action, target) =>
            actor.id === 'infrastructure-drift-monitor' &&
            action === 'inspect' &&
            allowed.has(deploymentKey(target)),
        );
        return createDriftMonitor({
          controller,
          actor: { id: 'infrastructure-drift-monitor' },
          targets,
          intervalMs: driftInterval,
          record: (observation, observedAt) => store.drift.record(observation, observedAt),
          onError: () => console.error('Infrastructure drift evidence could not be recorded.'),
        });
      })()
    : undefined;
const scaffoldRoot = process.env.SAPLINGS_CONSOLE_SCAFFOLD_ROOT;
const scaffoldInstaller = scaffoldRoot ? createReviewedScaffoldInstaller(scaffoldRoot) : undefined;
const governanceConfig = process.env.SAPLINGS_CONSOLE_INFRASTRUCTURE_GOVERNANCE;
const governanceToken = process.env.SAPLINGS_CONSOLE_INFRASTRUCTURE_GOVERNANCE_TOKEN;
if (Boolean(governanceConfig) !== Boolean(governanceToken))
  throw Error('Configure governance settings and token together.');
const nativePreflightConfig = process.env.SAPLINGS_CONSOLE_NATIVE_PREFLIGHT;
if (nativePreflightConfig && (!infrastructureConfig || !governanceConfig))
  throw Error('Native preflight requires governed Kubernetes targets');
const nativePreflight = nativePreflightConfig
  ? nativeDeploymentPreflight(
      createKubectlRunner({
        binary: infrastructureConfig.binary,
        kubeconfig: infrastructureConfig.kubeconfig,
        timeoutMs: 5000,
      }),
      infrastructureConfig.bindings,
      JSON.parse(nativePreflightConfig),
    )
  : undefined;
const infrastructureGovernanceHost =
  governanceConfig && governanceToken
    ? hostInfrastructureGovernance(
        JSON.parse(governanceConfig),
        governanceToken,
        fetch,
        nativePreflight,
      )
    : undefined;
const awsConfig = process.env.SAPLINGS_CONSOLE_AWS_INVENTORY;
const awsToken = process.env.SAPLINGS_CONSOLE_AWS_INVENTORY_TOKEN;
if (Boolean(awsConfig) !== Boolean(awsToken))
  throw Error('Configure AWS inventory settings and token together.');
const nativeAwsConfig = process.env.SAPLINGS_CONSOLE_AWS_NATIVE_INVENTORY;
if (nativeAwsConfig && awsConfig) throw Error('Choose one AWS inventory provider');
const awsInventory = nativeAwsConfig
  ? nativeAwsInventory(JSON.parse(nativeAwsConfig))
  : awsConfig && awsToken
    ? hostAwsInventory(JSON.parse(awsConfig), awsToken)
    : undefined;
const opsConfig = process.env.SAPLINGS_CONSOLE_INFRASTRUCTURE_OPERATIONS;
const opsToken = process.env.SAPLINGS_CONSOLE_INFRASTRUCTURE_OPERATIONS_TOKEN;
if (Boolean(opsConfig) !== Boolean(opsToken))
  throw Error('Configure infrastructure operations settings and token together.');
const infrastructureOperations =
  opsConfig && opsToken ? hostInfrastructureOperations(JSON.parse(opsConfig), opsToken) : undefined;
const liveRuntimeConfig = process.env.SAPLINGS_CONSOLE_TENANT_RUNTIME_TARGETS;
const mockRuntime = process.env.SAPLINGS_CONSOLE_MOCK_TENANTS === '1';
if (liveRuntimeConfig && mockRuntime) throw Error('Select either live or mock tenant runtime.');
const tenantFixtureStore = mockRuntime
  ? new SQLiteStore(database + '.tenant-fixture.sqlite')
  : undefined;
const tenantFixture = tenantFixtureStore ? createMockTenantRuntime(tenantFixtureStore) : undefined;
const liveRuntime = liveRuntimeConfig
  ? createHostTenantRuntime(JSON.parse(liveRuntimeConfig), (name) => process.env[name])
  : undefined;
const identityProvisioningConfig = process.env.SAPLINGS_CONSOLE_IDENTITY_PROVISIONING;
// No concurrent legacy provisioning path: host must use only one lifecycle authority.
if (identityProvisioningConfig && (liveRuntimeConfig || mockRuntime))
  throw Error('Select either identity provisioning or legacy tenant runtime.');
const identityStore = identityProvisioningConfig
  ? new SQLiteStore(database + '.identity-provisioning.sqlite')
  : undefined;
const identityService = identityStore
  ? identityProvisioning(
      identityStore,
      JSON.parse(identityProvisioningConfig!),
      (name) => process.env[name],
    )
  : undefined;
// Deployment-owned, trusted local module, never a path supplied through HTTP.
const customerRuntimeModule = process.env.SAPLINGS_CUSTOMER_RUNTIME_MODULE;
let customerRuntime: import('./customers/customer-runtime.js').CustomerRuntimeResolver | undefined;
if (customerRuntimeModule) {
  if (!customerRuntimeModule.startsWith('file:///'))
    throw new Error('SAPLINGS_CUSTOMER_RUNTIME_MODULE must be an absolute file URL.');
  const module = await import(customerRuntimeModule);
  if (typeof module.resolveCustomerRuntime !== 'function')
    throw new Error('Customer runtime module must export resolveCustomerRuntime.');
  customerRuntime = module.resolveCustomerRuntime;
}
const projectProvisioning = projectProvisioningHost(process.env);
const unregisterProvisioningMetrics = registerProvisioningMetrics(
  store.projectProvisioning.live,
  store.projectProvisioning.mockPipeline,
);
const provisioningAlerts = provisioningAlertMonitor(
  store.projectProvisioning.live,
  store.projectProvisioning.mockPipeline,
);
// Only isolated mock jobs are scheduled by default. Live jobs retain fresh admin authorization per stage.
const projectWorker = projectProvisioning.mock
  ? provisioningWorker(
      store.projectProvisioning.mockPipeline,
      traceScmProvider(store.projectProvisioning.mockScm, 'mock'),
      projectProvisioning.owners,
      {},
      (op) => op.mode === 'mock',
    )
  : undefined;
const backgroundRequested = process.env.SAPLINGS_CONSOLE_PROJECT_BACKGROUND_LIVE === '1';
if (backgroundRequested && (!projectProvisioning.provider || !process.env.SAPLINGS_CONSOLE_TOKEN))
  throw Error(
    'Background live provisioning requires approved provider and stable host admin credential.',
  );
const projectBackground = backgroundRequested
  ? store.projectProvisioning.background(token)
  : undefined;
const liveWorker =
  projectBackground && projectProvisioning.provider
    ? provisioningWorker(
        store.projectProvisioning.live,
        traceScmProvider(projectProvisioning.provider, 'live'),
        projectProvisioning.owners,
        projectProvisioning.qualification,
        (op) => projectBackground.permits(op),
        1000,
        (op) => projectBackground.permits(op),
      )
    : undefined;
const catalogDecisionStore = new SQLiteStore(database + '.catalog-decisions.sqlite');
const postgresHealthModule=process.env.SAPLINGS_DELIVERY_POSTGRES_HEALTH_MODULE;
let postgresDeliveryHealth: import('./altair/postgres-health-view.js').PostgresHealthReader|undefined;
if(postgresHealthModule){
  const {isAbsolute}=await import('node:path');
  const {pathToFileURL}=await import('node:url');
  if(!isAbsolute(postgresHealthModule))throw Error('Absolute trusted PostgreSQL health module required.');
  const host=await import(pathToFileURL(postgresHealthModule).href);
  if(typeof host.createPostgresDeliveryHealth!=='function')throw Error('PostgreSQL health host must export createPostgresDeliveryHealth.');
  postgresDeliveryHealth=await host.createPostgresDeliveryHealth();
  if(typeof postgresDeliveryHealth!=='function')throw Error('Invalid PostgreSQL health host.');
}
const reconciliationModule=process.env.SAPLINGS_DELIVERY_RECONCILIATION_MODULE;
let deliveryReconciliation:import('./delivery/reconciliation-router.js').ReconciliationRouter|undefined;
if(reconciliationModule){
  const {isAbsolute}=await import('node:path'),{pathToFileURL}=await import('node:url');
  if(!isAbsolute(reconciliationModule))throw Error('Absolute trusted reconciliation module required.');
  const host=await import(pathToFileURL(reconciliationModule).href);
  if(typeof host.createDeliveryReconciliationProfiles!=='function')throw Error('Invalid reconciliation host.');
  const {createReconciliationRouter}=await import('./delivery/reconciliation-router.js');
  deliveryReconciliation=createReconciliationRouter(await host.createDeliveryReconciliationProfiles());
}
const telemetrySettings=process.env.SAPLINGS_DELIVERY_TELEMETRY;
const telemetryToken=process.env.SAPLINGS_DELIVERY_TELEMETRY_TOKEN;
if(Boolean(telemetrySettings)!==Boolean(telemetryToken))throw Error('Configure delivery telemetry settings and token together.');
const deliveryTelemetry=telemetrySettings&&telemetryToken
  ? (await import('./delivery/telemetry-host.js')).createDeliveryTelemetryHost(JSON.parse(telemetrySettings),telemetryToken)
  : undefined;
const nativeObservationModule=process.env.SAPLINGS_DELIVERY_NATIVE_OBSERVATION_MODULE;
if(nativeObservationModule&&deliveryTelemetry)throw Error('Choose one delivery observation provider.');
let nativeDeliveryObservation:import('./delivery/provider-observation.js').DeliveryObservationReader|undefined;
if(nativeObservationModule){
 const {isAbsolute}=await import('node:path'),{pathToFileURL}=await import('node:url');
 if(!isAbsolute(nativeObservationModule))throw Error('Absolute trusted native observation module required.');
 const host=await import(pathToFileURL(nativeObservationModule).href);
 if(typeof host.createNativeObservationProfiles!=='function')throw Error('Invalid native observation host.');
 const {createNativeDeliveryObservation}=await import('./delivery/native-observation.js');
 nativeDeliveryObservation=createNativeDeliveryObservation(store.runtimeOperations,await host.createNativeObservationProfiles());
}
const server = createConsoleApp({
  deliveryObservation:nativeDeliveryObservation??deliveryTelemetry?.observation,
  deliveryDiagnostics:deliveryTelemetry?.diagnostics,
  postgresDeliveryHealth,
  deliveryReconciliation,
  store,
  catalogDecisionStore,
  token,
  webRoot,
  starterPort,
  serviceTargets,
  operators,
  enterprise,
  browser,
  emergencyApprovers: process.env.SAPLINGS_CONSOLE_EMERGENCY_APPROVERS
    ? JSON.parse(process.env.SAPLINGS_CONSOLE_EMERGENCY_APPROVERS)
    : undefined,
  evidence,
  authenticateCustomer,
  customerRuntime,
  infrastructureProvider,
  infrastructureDiagnostics,
  infrastructureOperations,
  infrastructureGovernanceHost,
  awsInventory,
  applicationTargets: infrastructureConfig
    ? (infrastructureConfig.bindings as KubernetesBinding[]).map(({ target }) => target)
    : [],
  infisicalStatus,
  scaffoldInstaller,
  projectProvisioningOwners: projectProvisioning.owners,
  projectProvisioningMock: projectProvisioning.mock,
  projectProvisioningProvider: projectProvisioning.provider,
  projectProvisioningQualification: projectProvisioning.qualification,
  projectProvisioningBackground: projectBackground,
  tenantRuntime: tenantFixture?.provider ?? liveRuntime,
  identityProvisioning: identityService,
  applicationDriver:
    process.env.SAPLINGS_CONSOLE_MOCK_APPLICATIONS === '1'
      ? createGoldenPathMockDriver()
      : undefined,
  harborRuntime: process.env.SAPLINGS_CONSOLE_MOCK_HARBOR === '1' ? store.harborRuntime : undefined,
  runtimeInspection: process.env.SAPLINGS_CONSOLE_RUNTIME_INSPECTION_TARGETS
    ? runtimeInspectionHost(
        JSON.parse(process.env.SAPLINGS_CONSOLE_RUNTIME_INSPECTION_TARGETS),
        (name) => process.env[name],
      )
    : undefined,
  writer,
  hosting,
  health,
  dependenciesReady: () =>
    maintenanceHealthy &&
    (browserState.ready?.() ?? false) &&
    (!edge || edge.listening) &&
    (projectWorker?.ready() ?? true) &&
    (liveWorker?.ready() ?? true),
  log: (line) => console.log(line),
}).listen(port, '127.0.0.1', () => {
  if (edge && edgeSettings) {
    edge.once('error', () => {
      console.error('Private TLS edge startup or listener failed.');
      process.exit(1);
    });
    edge.listen(edgeSettings.port, '0.0.0.0', () =>
      console.log('Saplings private HTTPS edge ready.'),
    );
  }
  console.log(`Saplings Developer Console http://127.0.0.1:${port}`);
  if (!process.env.SAPLINGS_CONSOLE_TOKEN) console.log(`Console access token ${token}`);
});
configureTimeouts(server);
projectWorker?.start();
liveWorker?.start();
maintain();
const maintenanceTimer = setInterval(maintain, 60000);
maintenanceTimer.unref();
driftMonitor?.start();
let shutdownDeadline: ReturnType<typeof setTimeout> | undefined;
function beginShutdown() {
  health.beginDrain();
  void projectWorker?.stop();
  void liveWorker?.stop();
  if (edge?.listening) {
    edge.close();
    edge.closeIdleConnections();
  }
  if (auditTimer) clearInterval(auditTimer);
  clearInterval(maintenanceTimer);
  shutdownDeadline ??= setTimeout(() => {
    console.error(
      'Console shutdown exceeded the deadline; process terminating without closing in-use resources.',
    );
    process.exit(1);
  }, 45000);
}
server.once('close', () => {
  beginShutdown();
  void (async () => {
    if (!(await health.waitForIdle(30000))) throw Error('Console request drain timed out.');
    await projectWorker?.stop();
    await liveWorker?.stop();
    await provisioningAlerts.drain();
    await driftMonitor?.stop();
    await tenantFixture?.close();
    await auditRun?.catch(() => undefined);
    auditDb?.close();
    unregisterProvisioningMetrics();
    await telemetrySdk?.shutdown().catch(() => console.error('Console telemetry shutdown failed.'));
    await tenantFixtureStore?.close();
    await identityStore?.close();
    await catalogDecisionStore.close();
    edge?.closeAllConnections();
    store.close();
    // Keep the writer descriptor until process exit.
    clearTimeout(shutdownDeadline);
  })().catch(() => {
    console.error('Console shutdown failed; process terminating.');
    process.exit(1);
  });
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    beginShutdown();
    server.close();
    server.closeIdleConnections();
  });
}
