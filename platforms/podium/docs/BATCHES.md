# Console engineering batches — consolidated acceptance and handoff archive

This file replaces the 19 numbered batch directories. It preserves all 30 documents and three historical integration patches, ordered by batch. Statements about implementation, test results, and pending work are historical source records, not new verification or canonical tracker changes. Use the [frozen batch assignments](../../../docs/CONSOLE_IDP_ENGINEERING_BATCHES.md), [canonical task checklist](../../../docs/CONSOLE_IDP_ENGINEERING_CHECKLIST.md) and [reconciliation backlog](../../../docs/CONSOLE_IDP_BATCH_PENDING_BACKLOG.md) for the original 668-task IDP scope. The separate 180-task delivery scope is tracked in the [Podium / Flow / Altair roadmap](FLOW-ALTAIR-ROADMAP.md).

Executable template governance modules now live in `console/template-governance/`; production evidence tools and tests live in `console/ops/production-evidence/`. Patches are archived verbatim in fenced diff blocks; historical instructions referring to old patch paths require extracting the relevant block into a temporary patch file, reviewing it against the current branch and checking applicability before use. Do not blindly apply historical patches.

## Contents

- **Batch 8**
  - [acceptance.md](#batch-8-acceptance)
  - [integration.patch](#batch-8-integration-patch)
- **Batch 9**
  - [acceptance.md](#batch-9-acceptance)
  - [integration.patch](#batch-9-integration-patch)
- **Batch 10**
  - [ACCEPTANCE.md](#batch-10-acceptance)
  - [INTEGRATION.md](#batch-10-integration)
  - [integration.patch](#batch-10-integration-patch)
- **Batch 11**
  - [ACCEPTANCE.md](#batch-11-acceptance)
- **Batch 12**
  - [ACCEPTANCE.md](#batch-12-acceptance)
  - [QUICKSTART.md](#batch-12-quickstart)
- **Batch 14**
  - [acceptance.md](#batch-14-acceptance)
- **Batch 15**
  - [ACCEPTANCE.md](#batch-15-acceptance)
  - [COMPONENT_REGISTRATION_SOP.md](#batch-15-component-registration-sop)
  - [RUNTIME_PROVIDER.md](#batch-15-runtime-provider)
- **Batch 16**
  - [ACCEPTANCE.md](#batch-16-acceptance)
  - [TENANT_LIFECYCLE_SOP.md](#batch-16-tenant-lifecycle-sop)
- **Batch 17**
  - [ACCEPTANCE.md](#batch-17-acceptance)
  - [AUTHENTICATION_SOP.md](#batch-17-authentication-sop)
- **Batch 18**
  - [acceptance.md](#batch-18-acceptance)
- **Batch 20**
  - [ACCEPTANCE.md](#batch-20-acceptance)
  - [DISASTER_RECOVERY.md](#batch-20-disaster-recovery)
  - [READINESS.md](#batch-20-readiness)
- **Batch 22**
  - [ACCEPTANCE.md](#batch-22-acceptance)
- **Batch 26**
  - [ACCEPTANCE.md](#batch-26-acceptance)
  - [CONFIGURATION_RELEASE_SOP.md](#batch-26-configuration-release-sop)
- **Batch 34**
  - [acceptance.md](#batch-34-acceptance)
- **Batch 35**
  - [ACCEPTANCE.md](#batch-35-acceptance)
- **Batch 36**
  - [acceptance.md](#batch-36-acceptance)
  - [SAAS_OPERATIONS_RUNBOOK.md](#batch-36-saas-operations-runbook)
- **Batch 37**
  - [ACCEPTANCE.md](#batch-37-acceptance)
  - [README.md](#batch-37-readme)
- **Batch 44**
  - [ACCEPTANCE.md](#batch-44-acceptance)
- **Batch 45**
  - [ACCEPTANCE.md](#batch-45-acceptance)

## Batch 8

<a id="batch-8-acceptance"></a>

### acceptance.md

Original path: `console/batches/batch-8/acceptance.md`.

#### Batch 8 — acceptance evidence

Base: cbb0c7529a7b742ae163f05f61adb945a3750051. No canonical tracker changes.

##### Executed
15/15 independent cases passed in an isolated JavaScript runtime. The new module's executable statements and pinned SDK workload/lifecycle/mock source were run with TypeScript annotations removed. The committed Vitest file contains the same test bodies. Node/Vitest, workspace typecheck, HTTP, SQLite integration and live providers were NOT run: direct repository cloning and dependency resolution are unavailable in this environment. These are behavioral results, not production acceptance.

- PASS — IDP-09-017 five AWS services
- PASS — IDP-09-018 bounded service pagination
- PASS — IDP-09-019 account region and response isolation
- PASS — IDP-09-020 dependency relationships and cycle detection
- PASS — IDP-09-021 health requires current generation and replicas
- PASS — IDP-09-022 only configured namespaces
- PASS — IDP-09-023 rollout deadline and uncertain state
- PASS — IDP-09-024 independently approved rollback verifies restored digest and match
- PASS — IDP-09-025 remediation preview is current and read only
- PASS — IDP-09-026 keyset history bounded and scoped
- PASS — IDP-09-027 partial timeout before-apply and drift faults
- PASS — IDP-09-028 retry same operation does not duplicate mutation
- PASS — IDP-09-029 interrupted deployment observed recovery without new write
- PASS — IDP-09-044 development-only actor cannot deploy production
- PASS — IDP-09-046 concurrent worker CAS and active fencing guard

##### Coordinator integration
- From repository root: inspect and apply/rebase `console/batches/batch-8/integration.patch`. It adds read-only history, health, namespaces, remediation and rollback views to the existing authorized GET target path, extends existing SQLite history, and allows optional Kubernetes diagnostics injection. It is intentionally NOT applied to shared files.
- Supply `createKubernetesDiagnostics` using the existing trusted runner and bindings when constructing Console; use `readinessRunner` at provider construction, keeping the existing process deadline and writer lock. No context is accepted from browser requests.
- AWS reader accepts trusted service-specific provider callbacks and an explicit account/region allowlist. Wire it to a server-owned project/environment binding before exposing it through HTTP. The AWS fixture is synthetic; no live adapter or AWS route is claimed. Build graph from authorized inventory only; no cross-account joins.
- Remediation preview gives resource-level reapply candidates and reason, not an exact field-by-field observed diff (SDK provides only boolean match). Rollback uses provider match contract, not independent live cluster evidence. Live Kubernetes idempotency ledger and distributed fencing are not implemented; the existing SDK CAS and host lock must be retained.
- Run after workspace build: `pnpm exec vitest run tests/console-infrastructure-batch8.test.mjs tests/console-infrastructure.test.mjs tests/infra-lifecycle.test.mjs`; also Console typecheck. Validate patch applicability, real SQLite history, HTTP grants, actual timeout, live/provider fencing as appropriate.
- Do not mark tasks closed until the coordinator verifies the applicable missing integration acceptance. No CI or workflows were modified.

##### PR #99 follow-up — Batch 08 implementation and fresh evidence

Implementation checkpoint `ac485f2ce70e44e836a7c2eaa6a6411c29021d4f`. The historical integration patch is superseded by the active route wiring in PR #99. The AWS graph is admin-only, limited to one configured account and region, maximum 10 calls/500 resources plus up to 100 host-declared workload bindings. Incomplete service pages are reported; workload declarations are not discovered live. Signed cursors reject tampering; endpoint/token changes invalidate previous cursors (signatures do not encrypt provider tokens). Example optional host configuration: `"workloads":[{"scope":{"account":"111111111111","region":"ap-south-1"},"target":{"project":"portal","environment":"development","namespace":"portal-app","name":"api"},"clusterId":"eks-01"}]`. Real AWS broker implementation remains separate.

Kubernetes read-only diagnostics use a five-second process deadline per command. Rollback API requires healthy observed current generation, expected immutable image and consistent provider match/revision; declared-field diff returns only paths and classifications, max 100 differences per resource, not raw observed values. Readiness and failed conditions are fail-closed. The active Kubernetes provider now uses a SQLite dispatch journal with durable claimed/completed/unknown state and current applying revision/workload/binding validation. Claimed/unknown never redispatch; completed replay still requires controller observation. This is single-host at-most-once dispatch, not distributed exactly-once or a substitute for the writer lock. Include journal in coordinated backups; no automatic prune of unresolved claims.

| Task | Current evidence | Remaining acceptance |
|---|---|---|
| IDP-09-017 | Existing five-service fixture reviewed | Rerun historical fixture |
| IDP-09-018 | Signed endpoint/credential-bound service cursors; graph collector 4/4 | Signed reader/HTTP and key rotation acceptance |
| IDP-09-019 | Exact scope allowlist; collector rejects cross-account/region/service rows | HTTP and real provider authorization |
| IDP-09-020 | Bounded graph API/UI; explicit host workload/EKS mapping, no inferred live discovery | Host adapter graph and browser test; live inventory |
| IDP-09-021 | Positive current generation, observed immutable image and failed-condition checks | Actual provider health/HTTP tests |
| IDP-09-022 | Existing exact namespace registry and five-second read-only command deadline | Multi-binding integration and real namespace acceptance |
| IDP-09-023 | Canonical rollout deadline override, absent deadline insertion, duplicate flag rejection; provider failures remain uncertain | Actual subprocess deadline and readiness fault acceptance |
| IDP-09-024 | Provider match plus independent healthy immutable image observation and revision recheck; no diagnostics means not verified in HTTP | Actual rollback lineage (GAP-06), Kubernetes and HTTP acceptance |
| IDP-09-025 | Declared-field redacted diff wired; 4/4 isolated tests passed; stale observation rejected | Integrated diagnostics and reviewed remediation; actual reapply remains separately governed |
| IDP-09-026 | Existing bounded scoped history and append-only revision storage; atomic artifact link already present | Exact-head HTTP/history regression |
| IDP-09-027 | Existing ambiguous-after-apply, timeout, before-apply and drift fixture | Real partial-resource failure injection and exact-head regression |
| IDP-09-028 | Durable SQLite at-most-once journal wired into configured Kubernetes provider; 3/3 isolated tests | Startup/controller integration, backup/restore and multi-host durable provider contract |
| IDP-09-029 | Existing recovery-only observed-state reconciliation and interrupted fixture; journal prevents redispatch | Exact-head HTTP and crash/restart worker fencing |
| IDP-09-044 | Existing scoped authorization and historical denial test | Exact-head full route denial matrix |
| IDP-09-046 | Existing CAS/host writer fencing, real two-connection journal test | Integrated concurrent worker and actual writer process tests |

Fresh exact-source isolated Node 22.16.0 results: 11/11 passed, 0 failed, 0 skipped, including real SQLite two-connection dispatch tests. Reconstructed source and tests locally and verified all six Git blob hashes before executing:
- AWS graph collector: `192ca1c4ca60327468c80c7e955201d635ef692b`; native test: `65f65ce018dfc71b53ddd3ed510940de58aac454` (4/4).
- Declared field diff: `18c4e682375a62f883fbadbef800d0b42029939f`; native test: `d3353c1a57961cb9ed9e443e2f9b58c1661271c9` (4/4).
- Dispatch journal: `a4bcd124ae5d8a6af0adbb64ff91599933d2a041`; native test: `4c4339321e4a67aeb1e83ed4f9f59e2425b8d938` (3/3).
Command: `node --experimental-strip-types --test console/test/batch-8-inventory-graph.test.mjs console/test/batch-8-deployment-diff.test.mjs console/test/batch-8-dispatch.test.mjs`.
The historical 15 isolated fixture cases remain historical, not rerun. Updated Vitest cases, HTTP/browser integration, full workspace build/typecheck, real AWS/Kubernetes and host worker fencing are not executed. Node available, pnpm absent, git ls-remote failed DNS. No CI or canonical task statuses changed.

Batch 08 canonical disposition: 0 closed / 15 Open; all 15 reviewed against existing source and historical evidence, 11 fresh isolated cases (not 11 task closures). No full acceptance claimed.


##### PR #100 rollback lineage, failure injection and dispatch contract

- IDP-09-024: PR #100 e9bef78, da070b1: rollback/remediation proposals derive exact previous deployed artifact from append-only approved/applying/deployed history and atomically link new proposal; source publication/digest and binding rechecked. HTTP governed rollback verification checks exact historical ancestry, live health/image and current revision; eight isolated lineage assertions passed with history/digest doubles. Full SQLite/HTTP/Kubernetes acceptance pending.
- IDP-09-027: PR #100 e9bef78: injected kubectl simulator executes actual Kubernetes adapter, persists one resource then throws; verifies uncertain state, no duplicate apply and reconcile only after independent completion of all declared resources. Regression submitted, not run; integrated and real-cluster fault acceptance pending.
- IDP-09-028: PR #100 e9bef78, da070b1: additive PostgreSQL dispatch journal with current target/workload/binding/operation check, atomic claim, completed replay and fail-closed claimed/unknown state across hosts; two-pool disposable PG contract runner wired, not executed. Active Console still uses SQLite; distributed startup/cutover, provider worker fencing and live acceptance remain outside this bounded dispatch contract.

All 15 Batch 08 rows are Verification pending for bounded implementation scope; none newly Closed. Run after workspace build: `pnpm exec vitest run tests/console-infrastructure-recovery-lineage.test.mjs tests/infra-partial-resource-failure.test.mjs tests/console-infrastructure-batch8.test.mjs`. For the actual two-pool dispatch contract, run the existing disposable PostgreSQL test entrypoint with mode `dispatch`. Real Kubernetes and active Console multi-host acceptance remain pending; do not enable shared hosting based on this adapter.


<a id="batch-8-integration-patch"></a>

### integration.patch

Original path: `console/batches/batch-8/integration.patch`.

```diff
diff --git a/console/src/server/routes/infrastructure.ts b/console/src/server/routes/infrastructure.ts
--- a/console/src/server/routes/infrastructure.ts
+++ b/console/src/server/routes/infrastructure.ts
@@ -7,44 +7,72 @@
   type DeploymentTarget,
   type createInfisicalStatusReader,
 } from '@saplings/infra';
-import { InputError, object } from '../input.js';
-import { currentOperator } from '../middleware/access.js';
-import { environmentAllowed } from '../middleware/operator-policy.js';
-import type { ConsoleStore } from '../store.js';
-
-export interface InfrastructureWriter {
-  id: string;
-  fence(target: DeploymentTarget, operationId: string, workerId?: string): Promise<boolean>;
-}
-export function infrastructureRoutes(
-  store: ConsoleStore,
-  provider?: DeploymentProvider,
-  writer?: InfrastructureWriter,
-  infisicalStatus?: ReturnType<typeof createInfisicalStatusReader>,
-) {
-  const router = Router();
-  const base = '/projects/:project/infrastructure/:environment/:namespace/:name';
-
-  function targetFrom(params: Record<string, unknown>): DeploymentTarget {
-    const target = {
-      project: params.project,
-      environment: params.environment,
-      namespace: params.namespace,
-      name: params.name,
-    } as DeploymentTarget;
-    try {
-      deploymentKey(target);
-    } catch {
-      throw new InputError('Invalid infrastructure target.');
-    }
-    store.project(target.project);
-    return target;
-  }
-
-  router.get(base, async (req, res) => {
-    const target = targetFrom(req.params);
-    const grant = currentOperator(res);
-    if (!environmentAllowed(grant, target.environment)) throw new InputError('Forbidden.', 403);
+import { deploymentHistory, remediationPreview, rollbackVerification, type createKubernetesDiagnostics } from '../infrastructure-batch8.js';
+import { InputError, object } from '../input.js';
+import { currentOperator } from '../middleware/access.js';
+import { environmentAllowed } from '../middleware/operator-policy.js';
+import type { ConsoleStore } from '../store.js';
+
+export interface InfrastructureWriter {
+  id: string;
+  fence(target: DeploymentTarget, operationId: string, workerId?: string): Promise<boolean>;
+}
+export function infrastructureRoutes(
+  store: ConsoleStore,
+  provider?: DeploymentProvider,
+  writer?: InfrastructureWriter,
+  infisicalStatus?: ReturnType<typeof createInfisicalStatusReader>,
+  diagnostics?: ReturnType<typeof createKubernetesDiagnostics>,
+) {
+  const router = Router();
+  const base = '/projects/:project/infrastructure/:environment/:namespace/:name';
+
+  function targetFrom(params: Record<string, unknown>): DeploymentTarget {
+    const target = {
+      project: params.project,
+      environment: params.environment,
+      namespace: params.namespace,
+      name: params.name,
+    } as DeploymentTarget;
+    try {
+      deploymentKey(target);
+    } catch {
+      throw new InputError('Invalid infrastructure target.');
+    }
+    store.project(target.project);
+    return target;
+  }
+
+  router.get(base, async (req, res) => {
+    const target = targetFrom(req.params);
+    const grant = currentOperator(res);
+    if (!environmentAllowed(grant, target.environment)) throw new InputError('Forbidden.', 403);
+    if (req.query.view !== undefined) {
+      try {
+        if (req.query.view === 'history') {
+          if (req.query.cursor !== undefined && typeof req.query.cursor !== 'string') throw Error('Invalid cursor');
+          res.json(deploymentHistory(store.infrastructure.history, target,
+            req.query.limit === undefined ? 50 : Number(req.query.limit), req.query.cursor));
+          return;
+        }
+        if (req.query.view === 'health' || req.query.view === 'namespaces') {
+          if (!diagnostics) throw Error('Diagnostics not configured');
+          res.json(await diagnostics[req.query.view](target));
+          return;
+        }
+        if (!provider) throw Error('Provider unavailable');
+        const controller = createDeploymentController(store.infrastructure, provider, () => true);
+        if (req.query.view === 'remediation') {
+          res.json(await remediationPreview(controller, grant, target, Number(req.query.revision)));
+          return;
+        }
+        if (req.query.view === 'rollback') {
+          res.json(await rollbackVerification(controller, grant, target, String(req.query.expectedImage ?? '')));
+          return;
+        }
+      } catch { throw new InputError('Infrastructure diagnostics unavailable or invalid.', 409); }
+      throw new InputError('Unknown diagnostics view.', 404);
+    }
     const record = await store.infrastructure.get(deploymentKey(target));
     const secretSync = infisicalStatus ? await infisicalStatus(target) : { configured: false };
     const canFence = Boolean(
diff --git a/console/src/server/infrastructure-store.ts b/console/src/server/infrastructure-store.ts
--- a/console/src/server/infrastructure-store.ts
+++ b/console/src/server/infrastructure-store.ts
@@ -42,9 +42,15 @@
 `;
 
 /** Local console only; multi-host deployments use the SDK PostgreSQL adapter. */
-export function consoleInfrastructureStore(db: DatabaseSync): DeploymentStore {
-  db.exec(infrastructureSchema);
-  return {
+export function consoleInfrastructureStore(db: DatabaseSync): DeploymentStore & { history(key: string, after: number, limit: number): DeploymentRecord[] } {
+  db.exec(infrastructureSchema);
+  return {
+    history(key, after, limit) {
+      if (!Number.isSafeInteger(after) || after < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 101)
+        throw Error('Invalid history bounds');
+      return db.prepare('SELECT record FROM infrastructure_history WHERE target_key = ? AND revision > ? ORDER BY revision ASC LIMIT ?')
+        .all(key, after, limit).map(row => JSON.parse(String(row.record)) as DeploymentRecord);
+    },
     async get(key) {
       const row = db
         .prepare('SELECT record FROM infrastructure_deployments WHERE target_key = ?')
diff --git a/console/src/server/store.ts b/console/src/server/store.ts
--- a/console/src/server/store.ts
+++ b/console/src/server/store.ts
@@ -27,21 +27,20 @@
 import { CustomerService } from './customer-service.js';
 import { ManagedGrants } from './managed-grants.js';
 import { consoleDriftStore, consoleInfrastructureStore } from './infrastructure-store.js';
-import type { DeploymentStore } from '@saplings/infra';
-
-type TenantRow = TenantSummary & { revision: number; config: string };
-
-export class ConsoleStore {
-  private readonly db: DatabaseSync;
-  readonly customer: CustomerService;
-  readonly softwareReleases: SoftwareReleaseStore;
-  readonly catalogComponents: CatalogComponentStore;
-  readonly developerTeams: DeveloperTeams;
-  readonly applications: ApplicationLifecycle;
-  readonly scorecards: Scorecards;
-  readonly adapters: AdapterGovernance;
-  readonly managedGrants: ManagedGrants;
-  readonly infrastructure: DeploymentStore;
+
+type TenantRow = TenantSummary & { revision: number; config: string };
+
+export class ConsoleStore {
+  private readonly db: DatabaseSync;
+  readonly customer: CustomerService;
+  readonly softwareReleases: SoftwareReleaseStore;
+  readonly catalogComponents: CatalogComponentStore;
+  readonly developerTeams: DeveloperTeams;
+  readonly applications: ApplicationLifecycle;
+  readonly scorecards: Scorecards;
+  readonly adapters: AdapterGovernance;
+  readonly managedGrants: ManagedGrants;
+  readonly infrastructure: ReturnType<typeof consoleInfrastructureStore>;
   readonly drift: ReturnType<typeof consoleDriftStore>;
 
   constructor(file: string, evidenceKeys?: ConstructorParameters<typeof Scorecards>[1], adapterHost?: AdapterProbe) {
diff --git a/console/src/server/app.ts b/console/src/server/app.ts
--- a/console/src/server/app.ts
+++ b/console/src/server/app.ts
@@ -22,171 +22,174 @@
 import { adapterGovernanceRoutes } from './routes/adapter-governance.js';
 import type { ApplicationDriver } from './application-lifecycle.js';
 import { projectRoutes } from './routes/projects.js';
-import { infrastructureRoutes, type InfrastructureWriter } from './routes/infrastructure.js';
-import { serviceRoutes, type ServiceTarget } from './routes/services.js';
-import { setupRoutes } from './routes/setup.js';
-import { runtimeTenantRoutes } from './routes/runtime-tenant.js';
-import type { TenantRuntimeProvider } from './runtime-tenant.js';
-import { tenantRoutes } from './routes/tenants.js';
-import { customerRoutes, type CustomerAuthenticator } from './routes/customer.js';
-import type { ConsoleStore } from './store.js';
-import { operatorGrantRoutes } from './routes/operator-grants.js';
-
-export function createConsoleApp({
-  store,
-  token,
-  webRoot,
-  starterPort,
-  serviceTargets,
-  operators,
-  enterprise,
-  browser,
-  evidence,
-  authenticateCustomer,
-  infrastructureProvider,
-  infisicalStatus,
-  scaffoldInstaller,
-  applicationDriver,
-  tenantRuntime,
-  writer,
-}: {
-  store: ConsoleStore;
-  token: string;
-  webRoot?: string;
-  starterPort?: number;
-  serviceTargets?: ServiceTarget[];
-  operators?: unknown;
-  enterprise?: ReturnType<typeof enterpriseAuthenticator>;
-  browser?: ReturnType<typeof browserAuthentication>;
-  evidence?: ReturnType<typeof githubEvidence>;
-  authenticateCustomer?: CustomerAuthenticator;
-  infrastructureProvider?: DeploymentProvider;
-  infisicalStatus?: ReturnType<typeof createInfisicalStatusReader>;
-  scaffoldInstaller?: ReturnType<typeof createReviewedScaffoldInstaller>;
-  writer?: InfrastructureWriter;
-  tenantRuntime?: TenantRuntimeProvider;
-  applicationDriver?: ApplicationDriver;
-}) {
-  const app = express();
-  app.disable('x-powered-by');
-  app.set('etag', false);
-  app.use(localRequestsOnly);
-  const localIngress = new RateLimiterMemory({ points: 600, duration: 60 });
-  app.use(async (req, res, next) => {
-    try {
-      await localIngress.consume(req.ip!);
-    } catch {
-      res.set('Retry-After', '60').status(429).json({ error: 'Too many console requests.' });
-      return;
-    }
-    next();
-  });
-  app.use(consoleRateLimit());
-
-  if (browser) app.use(browser.router);
-  else app.get('/auth/status', (_req, res) => res.json({ enabled: false, session: false }));
-  app.use('/customer-api', customerRoutes(authenticateCustomer, store.customer));
-
-  const api = express.Router();
-  api.use(
-    authorizeConsole(token, operators, enterprise, browser, (header) =>
-      store.managedGrants.authenticate(header),
-    ),
-  );
-  api.use(auditRequests(store));
-  api.get('/session', (_req, res) => {
-    const { id, role, environments } = currentOperator(res);
-    res.json({ id, role, ...(environments && { environments }) });
-  });
-  api.get('/ci-evidence', async (req, res) => {
-    if (currentOperator(res).role !== 'admin') throw new InputError('Console admin required.', 403);
-    if (!evidence) throw new InputError('GitHub evidence is not configured.', 503);
-    res.json(await evidence(req.query.run, req.query.commit));
-  });
-  api.get('/access-preview', (req, res) => {
-    res.json(accessPreview(currentOperator(res), req.query));
-  });
-  api.get('/console-audit', (req, res) => {
-    if (currentOperator(res).role !== 'admin') throw new InputError('Console admin required.', 403);
-    const { actor, project, before } = req.query;
-    const filter = (value: unknown) => {
-      if (value === undefined) return undefined;
-      if (typeof value !== 'string' || !/^[a-zA-Z0-9_.:@-]{1,200}$/.test(value))
-        throw new InputError('Invalid audit filter.');
-      return value;
-    };
-    const cursor = before === undefined ? undefined : Number(before);
-    if (
-      before !== undefined &&
-      (typeof before !== 'string' || !Number.isSafeInteger(cursor) || Number(cursor) < 1)
-    )
-      throw new InputError('Invalid audit cursor.');
-    res.json(
-      store.consoleAudit({ actor: filter(actor), project: filter(project), before: cursor }),
-    );
-  });
-  api.use(express.json({ limit: '8mb', inflate: false }));
-  api.get('/scaffold-installation', (_req, res) => {
-    if (currentOperator(res).role !== 'admin') throw new InputError('Console admin required.', 403);
-    res.json({ enabled: Boolean(scaffoldInstaller) });
-  });
-  api.post('/scaffold-installation/review', async (req, res) => {
-    if (currentOperator(res).role !== 'admin') throw new InputError('Console admin required.', 403);
-    if (!scaffoldInstaller) throw new InputError('Scaffold installation is disabled.', 503);
-    const input = object(req.body);
-    if (Object.keys(input).length !== 2) throw new InputError('Invalid review request.');
-    try {
-      res.json(await scaffoldInstaller.review(input.tool, input.arguments));
-    } catch {
-      throw new InputError('Canonical generation failed or arguments were invalid.');
-    }
-  });
-  api.post('/scaffold-installation/apply', async (req, res) => {
-    if (currentOperator(res).role !== 'admin') throw new InputError('Console admin required.', 403);
-    if (!scaffoldInstaller) throw new InputError('Scaffold installation is disabled.', 503);
-    const input = object(req.body);
-    if (Object.keys(input).length !== 4) throw new InputError('Invalid installation request.');
-    try {
-      res
-        .status(201)
-        .json(
-          await scaffoldInstaller.apply(
-            input.tool,
-            input.arguments,
-            input.digest,
-            input.confirmation,
-          ),
-        );
-    } catch {
-      throw new InputError(
-        'Installation rejected or incomplete. Review the host directory before retrying.',
-        409,
-      );
-    }
-  });
-  let runDeveloperTool: ReturnType<typeof createConsoleToolRunner> | undefined;
-  api.post('/developer-tools', async (req, res) => {
-    const input = object(req.body);
-    if (Object.keys(input).length !== 2 || typeof input.tool !== 'string')
-      throw new InputError('Select a supported developer tool.');
-    try {
-      runDeveloperTool ??= createConsoleToolRunner();
-      res.json(await runDeveloperTool(input.tool, input.arguments));
-    } catch {
-      throw new InputError('Developer tool unavailable or arguments invalid.', 400);
-    }
-  });
-  const discover = starterPort === undefined ? undefined : starterDiscovery(store, starterPort);
-  api.use(
-    operatorGrantRoutes(store.managedGrants),
-    projectRoutes(store, discover),
-    softwareReleaseRoutes(store),
-    catalogComponentRoutes(store),
-    developerTeamRoutes(store),
-    applicationLifecycleRoutes(store, applicationDriver),
-    scorecardRoutes(store),
-    adapterGovernanceRoutes(store),
-    infrastructureRoutes(store, infrastructureProvider, writer, infisicalStatus),
+import type { createKubernetesDiagnostics } from './infrastructure-batch8.js';
+import { infrastructureRoutes, type InfrastructureWriter } from './routes/infrastructure.js';
+import { serviceRoutes, type ServiceTarget } from './routes/services.js';
+import { setupRoutes } from './routes/setup.js';
+import { runtimeTenantRoutes } from './routes/runtime-tenant.js';
+import type { TenantRuntimeProvider } from './runtime-tenant.js';
+import { tenantRoutes } from './routes/tenants.js';
+import { customerRoutes, type CustomerAuthenticator } from './routes/customer.js';
+import type { ConsoleStore } from './store.js';
+import { operatorGrantRoutes } from './routes/operator-grants.js';
+
+export function createConsoleApp({
+  store,
+  token,
+  webRoot,
+  starterPort,
+  serviceTargets,
+  operators,
+  enterprise,
+  browser,
+  evidence,
+  authenticateCustomer,
+  infrastructureProvider,
+  infrastructureDiagnostics,
+  infisicalStatus,
+  scaffoldInstaller,
+  applicationDriver,
+  tenantRuntime,
+  writer,
+}: {
+  store: ConsoleStore;
+  token: string;
+  webRoot?: string;
+  starterPort?: number;
+  serviceTargets?: ServiceTarget[];
+  operators?: unknown;
+  enterprise?: ReturnType<typeof enterpriseAuthenticator>;
+  browser?: ReturnType<typeof browserAuthentication>;
+  evidence?: ReturnType<typeof githubEvidence>;
+  authenticateCustomer?: CustomerAuthenticator;
+  infrastructureProvider?: DeploymentProvider;
+  infrastructureDiagnostics?: ReturnType<typeof createKubernetesDiagnostics>;
+  infisicalStatus?: ReturnType<typeof createInfisicalStatusReader>;
+  scaffoldInstaller?: ReturnType<typeof createReviewedScaffoldInstaller>;
+  writer?: InfrastructureWriter;
+  tenantRuntime?: TenantRuntimeProvider;
+  applicationDriver?: ApplicationDriver;
+}) {
+  const app = express();
+  app.disable('x-powered-by');
+  app.set('etag', false);
+  app.use(localRequestsOnly);
+  const localIngress = new RateLimiterMemory({ points: 600, duration: 60 });
+  app.use(async (req, res, next) => {
+    try {
+      await localIngress.consume(req.ip!);
+    } catch {
+      res.set('Retry-After', '60').status(429).json({ error: 'Too many console requests.' });
+      return;
+    }
+    next();
+  });
+  app.use(consoleRateLimit());
+
+  if (browser) app.use(browser.router);
+  else app.get('/auth/status', (_req, res) => res.json({ enabled: false, session: false }));
+  app.use('/customer-api', customerRoutes(authenticateCustomer, store.customer));
+
+  const api = express.Router();
+  api.use(
+    authorizeConsole(token, operators, enterprise, browser, (header) =>
+      store.managedGrants.authenticate(header),
+    ),
+  );
+  api.use(auditRequests(store));
+  api.get('/session', (_req, res) => {
+    const { id, role, environments } = currentOperator(res);
+    res.json({ id, role, ...(environments && { environments }) });
+  });
+  api.get('/ci-evidence', async (req, res) => {
+    if (currentOperator(res).role !== 'admin') throw new InputError('Console admin required.', 403);
+    if (!evidence) throw new InputError('GitHub evidence is not configured.', 503);
+    res.json(await evidence(req.query.run, req.query.commit));
+  });
+  api.get('/access-preview', (req, res) => {
+    res.json(accessPreview(currentOperator(res), req.query));
+  });
+  api.get('/console-audit', (req, res) => {
+    if (currentOperator(res).role !== 'admin') throw new InputError('Console admin required.', 403);
+    const { actor, project, before } = req.query;
+    const filter = (value: unknown) => {
+      if (value === undefined) return undefined;
+      if (typeof value !== 'string' || !/^[a-zA-Z0-9_.:@-]{1,200}$/.test(value))
+        throw new InputError('Invalid audit filter.');
+      return value;
+    };
+    const cursor = before === undefined ? undefined : Number(before);
+    if (
+      before !== undefined &&
+      (typeof before !== 'string' || !Number.isSafeInteger(cursor) || Number(cursor) < 1)
+    )
+      throw new InputError('Invalid audit cursor.');
+    res.json(
+      store.consoleAudit({ actor: filter(actor), project: filter(project), before: cursor }),
+    );
+  });
+  api.use(express.json({ limit: '8mb', inflate: false }));
+  api.get('/scaffold-installation', (_req, res) => {
+    if (currentOperator(res).role !== 'admin') throw new InputError('Console admin required.', 403);
+    res.json({ enabled: Boolean(scaffoldInstaller) });
+  });
+  api.post('/scaffold-installation/review', async (req, res) => {
+    if (currentOperator(res).role !== 'admin') throw new InputError('Console admin required.', 403);
+    if (!scaffoldInstaller) throw new InputError('Scaffold installation is disabled.', 503);
+    const input = object(req.body);
+    if (Object.keys(input).length !== 2) throw new InputError('Invalid review request.');
+    try {
+      res.json(await scaffoldInstaller.review(input.tool, input.arguments));
+    } catch {
+      throw new InputError('Canonical generation failed or arguments were invalid.');
+    }
+  });
+  api.post('/scaffold-installation/apply', async (req, res) => {
+    if (currentOperator(res).role !== 'admin') throw new InputError('Console admin required.', 403);
+    if (!scaffoldInstaller) throw new InputError('Scaffold installation is disabled.', 503);
+    const input = object(req.body);
+    if (Object.keys(input).length !== 4) throw new InputError('Invalid installation request.');
+    try {
+      res
+        .status(201)
+        .json(
+          await scaffoldInstaller.apply(
+            input.tool,
+            input.arguments,
+            input.digest,
+            input.confirmation,
+          ),
+        );
+    } catch {
+      throw new InputError(
+        'Installation rejected or incomplete. Review the host directory before retrying.',
+        409,
+      );
+    }
+  });
+  let runDeveloperTool: ReturnType<typeof createConsoleToolRunner> | undefined;
+  api.post('/developer-tools', async (req, res) => {
+    const input = object(req.body);
+    if (Object.keys(input).length !== 2 || typeof input.tool !== 'string')
+      throw new InputError('Select a supported developer tool.');
+    try {
+      runDeveloperTool ??= createConsoleToolRunner();
+      res.json(await runDeveloperTool(input.tool, input.arguments));
+    } catch {
+      throw new InputError('Developer tool unavailable or arguments invalid.', 400);
+    }
+  });
+  const discover = starterPort === undefined ? undefined : starterDiscovery(store, starterPort);
+  api.use(
+    operatorGrantRoutes(store.managedGrants),
+    projectRoutes(store, discover),
+    softwareReleaseRoutes(store),
+    catalogComponentRoutes(store),
+    developerTeamRoutes(store),
+    applicationLifecycleRoutes(store, applicationDriver),
+    scorecardRoutes(store),
+    adapterGovernanceRoutes(store),
+    infrastructureRoutes(store, infrastructureProvider, writer, infisicalStatus, infrastructureDiagnostics),
     tenantRoutes(store),
     runtimeTenantRoutes(store, tenantRuntime),
     setupRoutes(store),
```

## Batch 9

<a id="batch-9-acceptance"></a>

### acceptance.md

Original path: `console/batch-9/acceptance.md`.

#### Batch 9 — isolated coordinator handoff

Base: cbb0c7529a7b742ae163f05f61adb945a3750051. Scope: IDP-06-018, 019–025, 031–033, 035–038 only. Shared entry points are not edited in this branch; apply `console/batch-9/integration.patch` from the repository root after inspecting conflicts with other batches. The patch includes the existing scaffold preview, catalog workspace, authorization/store/router and MCP server registration. Generated plans remain data; no shell commands execute.

##### Evidence and disposition

| ID | Implementation | Independent evidence | Closure |
|---|---|---|---|
| 018 | Existing canonical source archive reused; exact displayed plan, digest-checked browser download | Archive regression added, not executed | pending |
| 019 | SQLite immutable version snapshots, optimistic revision | domain case passed | partial |
| 020 | Admin-only draft approval | domain case passed | partial |
| 021 | Approved → deprecated → retired | domain case passed | partial |
| 022 | Actual package manifest requirements against snapshot; exact/workspace/missing/review-required | domain case passed | partial |
| 023 | Existing canonical reference bundles/foundation selection | domain case passed | partial |
| 024 | Schema-driven form, strict server validation | domain case passed | partial |
| 025 | Bounded plain-text docs | domain case passed | partial |
| 031 | Guidance and file/package differences | domain case passed | partial |
| 032 | Search and tag intersection | domain case passed | partial |
| 033 | Durable aggregate version preview/download counters, no arguments | domain case passed | partial |
| 035 | Host-only confirmation of exact mutation arguments, one-use gate primitive | domain + Node guard tests passed | partial |
| 036 | Count/concurrency/deadline budgets, cooperative cancellation | domain + Node guard tests passed | partial |
| 037 | Untrusted template output cannot authorize an executing tool | domain + Node guard tests passed | partial |
| 038 | Actual transitive Saplings dependency graph incl. cycles/missing nodes | domain case passed | partial |

14 domain cases ran directly in the isolated JavaScript execution environment using the same function definitions serialized into core.mjs and the same test cases serialized into batch-9.test.mjs. 14 passed, 0 failed. Four Node v22.16.0 tests ran locally against the copied new MCP guard (git blob 650c068e1515b22eec345021eee4ba786def513b): 4 passed, 0 failed. Local GitHub DNS was unavailable; full repository checkout, pnpm build, SQLite route integration, browser tests, MCP transport cancellation and archive test against built package were not run. No tracker closure is claimed.

##### Coordinator checks

- Inspect and apply integration patch; reconcile shared anchors with other batches rather than overwriting them.
- Run `node --test console/fixtures/batch-9.test.mjs` and `node --experimental-strip-types --test console/fixtures/batch-9-mcp.test.mjs`.
- Build the existing MCP package, then run `node --test console/fixtures/batch-9-archive.test.mjs` and the existing Console typecheck/build; exercise all 15 flows via HTTP/browser and verify persistence across restart.
- Validate actual MCP SDK callback cancellation signal and provide a trusted host confirmation callback for local executing tools; the default denies. A provider ignoring abort cannot be forcibly stopped by this guard. Existing providers' signal propagation and actual transport cancellation remain unverified.
- Compatibility is intentionally conservative, not a general semver solver. Registered versions preserve exact reviewed source, not arbitrary re-parameterization of historical versions. Usage counts successful server-side preview/download responses, not confirmed browser saves.
- Verify the Console build/deployment retains `console/template-governance/core.mjs` alongside the server output. No manifest/workflow or canonical tracker changes.

##### PR #99 follow-up — Batch 09 review identity and cancellation

Implementation checkpoint: `64d63866f19e8c69f80fa503eb84c208e180d769`.

- New catalog builds capture a Git checkout commit only if the source tree is clean; missing/dirty checkout is explicitly unknown. The snapshot SHA-256 pins the actual input catalog. This is build metadata, not a signed provenance attestation. New versions store immutable runtime requirements, package compatibility and dependency graph with the review digest. Approval requires current revision and exact review digest, and known source commit. The existing single-local-admin registry authority is intentionally preserved; two-person approval is not claimed. Older versions remain readable/downloadable under the existing authorization rules but are excluded from the new reviewed-candidate filter; there is no fabricated retroactive provenance. A dirty/exported source build cannot approve new versions; rebuild from a clean checkout. No automatic legacy re-registration.
- New `GET /api/batch-9/versions?purpose=golden-path` filters approved, provenance-bound and exact-review-approved versions. UI exposes this filter. The existing application wizard still binds published software releases, not template registry versions; connecting the two is a remaining acceptance/integration gate. No existing software release or installation path removed.
- `POST /api/batch-9/source` now requires `expectedDigest` for the supplied plan; the client verifies exact displayed plan and manifest hash. This is a safe data archive, not a host installation authorization. New draft registration requires `expectedReviewSha256` in addition to `expectedDigest`, and approval requires `details.reviewSha256`. Existing callers must use the new request fields. Lifecycle successor checks are transactionally fenced. Missing Node/pnpm declarations are shown as not declared, not inferred support. Package compatibility remains conservative and does not solve arbitrary semver or prove runtime compatibility.
- MCP cancellation races asynchronous host work against abort, rejects late confirmation/changed arguments and retains concurrency until the underlying operation actually settles. A host ignoring abort may still finish a side effect; synchronous CPU-bound operations cannot be preempted by this in-process guard. No mutation gets authority from retrieved documents. Budgets remain per server instance; transport-level acceptance is pending.

| Task | Current implementation / isolated evidence | Remaining acceptance |
|---|---|---|
| IDP-06-018 | Exact displayed plan canonicalized; source digest required, browser validates archive hash and manifest plan hash; registered and unregistered downloads retained | Built archive tests and HTTP/browser download, extraction, tampered manifest handling |
| IDP-06-019 | New registry snapshots pin profile, clean-checkout source commit when known, actual catalog digest, plan digest and review evidence; legacy snapshots retained | Live SQLite restart/migration/immutable snapshot checks; trusted build provenance validation |
| IDP-06-020 | Explicit digest-bound admin approval; current revision CAS, reviewed-only candidate query; rejects unknown checkout provenance and legacy evidence | Full HTTP tests and actual golden-path wizard consumption of candidate versions; independent reviewer policy if required by deployment |
| IDP-06-021 | Deprecation guidance and successor visible; successor must be reviewed-approved; transactional lineage and no deprecation of a version still referenced by deprecated versions | SQLite concurrent transition and browser warnings; migration path acceptance |
| IDP-06-022 | Actual manifest Node/pnpm/packageManager declarations and saved exact/workspace/missing/review-required matrix | Build generated profiles on supported runtime matrix; semver resolution and dependency locks |
| IDP-06-023 | Required scaffold packages exposed alongside optional reference bundles; category foundation choice preserved | Category required packages shown after preview; browser capability and compatibility acceptance |
| IDP-06-024 | Strict canonical names, known foundation/reference values and safe allowlisted validation errors | HTTP and accessibility form tests |
| IDP-06-025 | Existing bounded plain-text README/migration/docs previews retained; injection inert | Browser and setup instructions check across all profiles |
| IDP-06-031 | Existing file/package migration diff and explicit successor guidance; invalid/unreviewed replacement blocked for new deprecation | HTTP and real generated old-to-new upgrade rehearsal |
| IDP-06-032 | Existing search/tags plus required package capability tags; malformed query rejected | Browser search/filter scenarios and catalog scale |
| IDP-06-033 | Existing aggregate template/version/action counters only; preview counted after successful view construction | Persistence/restart and no source/secret audit check |
| IDP-06-035 | Host-only confirmation for executing tools, exact tool/argument digest, reject argument changes and late confirmation | Actual MCP stdio/CLI transport acceptance and host callback integration |
| IDP-06-036 | Prompt deadline/cancel response even for noncooperative async work, concurrency retained until actual settlement, bounded budgets | Real transport cancellation; process isolation for blocking or noncooperative hosts |
| IDP-06-037 | Existing hostile docs inert, default-deny host gate, late confirmation cannot dispatch | Actual MCP transport/prompt injection regression |
| IDP-06-038 | Existing manifest-only transitive Saplings graph; pinned graph in saved review evidence | Actual generated profile manifests, large graph and browser evidence; external dependency graph out of current scope |

Fresh exact-source tests on Node v22.16.0: **26/26 passed**, zero failed or skipped (14 existing domain, 4 existing MCP guard and 8 new review/cancellation cases). Reconstructed the following six files locally and verified each against the exact Git blob before running; no workspace mocks or dependency substitution in these suites:
- `console/template-governance/core.mjs`: `e9a1c369e71529d91ef725bfbfb6a7c6da4c8f8a`.
- `console/fixtures/batch-9.test.mjs`: `a65cac5c737e7afb7fd9fbea37dec3eca84e91b0`.
- `packages/mcp/src/batch-9-guard.ts`: `2b5f9c1c083ba96df6adb4a0c6847ec503b57ad0`.
- `console/fixtures/batch-9-mcp.test.mjs`: `995452baa3f932d180a4b240f4507f3a126b8645`.
- `console/template-governance/review-evidence.mjs`: `d88604be86604382c5ba5fd768439fba4e8bc906`.
- `console/test/batch-9-reviewed-evidence.test.mjs`: `6055ad92595d708046615f67916191b423ec8d41`.

Command from repository root: `node --experimental-strip-types --test console/fixtures/batch-9.test.mjs console/fixtures/batch-9-mcp.test.mjs console/test/batch-9-reviewed-evidence.test.mjs`.

The six exact-source files are the tested boundary. Node 22.16.0 is available locally, but the repository declares a newer Node version, pnpm is unavailable, and git ls-remote fails GitHub DNS resolution. Workspace compilation, archive test against built MCP, SQLite route/lifecycle integration, HTTP, browser, and actual MCP transport cancellation remain unexecuted. No new canonical task closure or CI change claimed.

Batch 09 canonical disposition: 15 Open, 0 Closed (12 P0, 3 P2; 60 original estimated hours). All 15 task requirements reviewed, 26 isolated cases passed, not 26 task closures. Run workspace acceptance after dependencies/build: `pnpm run build:mcp`, `pnpm --filter @saplings/console run typecheck`, `pnpm exec vitest run tests/console-batch-9-integration.test.mjs packages/mcp/tests/regression.test.mjs`, and `node --test console/fixtures/batch-9-archive.test.mjs`. Use a clean source checkout so source commit approval path is actually exercised. The integration fixture explicitly checks rejection in builds with unknown provenance rather than pretending to verify successful approval.

##### PR #100 — compatibility, capability projection and process isolation

- IDP-06-022: PR #100 d16fa93: stable Node/pnpm and catalog package range checks in active template workspace; undeclared and unsupported syntax reported explicitly. 15 isolated logic assertions across compatibility and capability cases passed using the serialized function definitions. Full workspace/browser, generated profile build and general semver acceptance pending.
- IDP-06-023: PR #100 d16fa93: active template workspace projects required, optional and development packages from exact generated manifests for selected profile/foundation/references; existing selectors preserved. Isolated manifest classification assertion passed; browser and generated category acceptance pending.
- IDP-06-036: PR #100 a79c190: opt-in trusted host child-process runner wired to scan, quality and plugin tools; cancellation/deadline kills child and retains concurrency until close. Four exact-source isolated Node 22.16.0 tests passed after transpilation. Real MCP transport cancellation, per-request/session budget semantics and remote/descendant side-effect fencing remain.

Four exact-source isolated process tests passed in Node v22.16.0. Reconstructed source and fixture Git blob hashes: runner `3e11e4b306794c8d38b0d90b17212d3ddcecb967`, worker `224017a395754e0fde3068e3e6d39c97ed590097`, guard `2b5f9c1c083ba96df6adb4a0c6847ec503b57ad0`, test `59a0270c7d89ffb2d12a9f7b59c097e4403ee2d4`. Transpiled three TypeScript files with TypeScript transpileModule and ran `node --test console/fixtures/batch-9-isolated-host.test.mjs` in the reconstructed directory. No dependency-aware typecheck or real MCP transport test. The 15 compatibility/capability logic assertions ran in an isolated JS runtime against functions serialized into the new module, not the built Console. Process termination does not roll back external effects or kill arbitrary descendants. Existing in-process callbacks remain compatible and require cooperative cancellation.

Canonical disposition: 14 Verification pending, 1 Partial, 0 Closed.

##### PR #100 — MCP SDK v2 transport cancellation

PR #100 707a66c: corrected MCP SDK v2 context.mcpReq.signal propagation; per-call dispatch/deadline and server-instance operation/concurrency budget; POSIX process-group cancellation plus invocation ID/deadline for trusted isolated host adapters. In-memory transport and actual stdio regressions committed, not run. Local cancellation code submitted; remote provider side-effect idempotency/fencing and actual SDK transport acceptance remain provider/integration gates.

SDK v2 source: https://ts.sdk.modelcontextprotocol.io/v2/servers/logging-progress-cancellation (request signal on ctx.mcpReq). The old top-level context.signal access silently missed cancellation. Actual stdio regression checks worker PID exits before deadline and subsequent operation succeeds; in-memory transport test checks callback observes abort. Both tests committed but unexecuted because workspace install/build unavailable. Remote effects cannot be rolled back by killing a child; provider adapters must enforce invocation-specific deadlines and idempotency. Canonical current disposition: 15 Verification pending, 0 Partial, 0 Closed; previous disposition above is historical.


<a id="batch-9-integration-patch"></a>

### integration.patch

Original path: `console/batch-9/integration.patch`.

```diff
diff --git a/console/src/server/store.ts b/console/src/server/store.ts
--- a/console/src/server/store.ts
+++ b/console/src/server/store.ts
@@ -24,2 +24,3 @@
 import { Scorecards } from './scorecards.js';
-import { AdapterGovernance, type AdapterProbe } from './adapter-governance.js';
+import { AdapterGovernance, type AdapterProbe } from './adapter-governance.js';
+import { batch9Registry } from './routes/batch-9.js';
@@ -42,2 +43,3 @@
   readonly adapters: AdapterGovernance;
-  readonly managedGrants: ManagedGrants;
+  readonly managedGrants: ManagedGrants;
+  readonly batch9Templates: ReturnType<typeof batch9Registry>;
@@ -48,2 +50,3 @@
     this.db = new DatabaseSync(file);
-    this.db.exec(consoleSchema);
+    this.db.exec(consoleSchema);
+    this.batch9Templates = batch9Registry(this.db);
diff --git a/console/src/server/app.ts b/console/src/server/app.ts
--- a/console/src/server/app.ts
+++ b/console/src/server/app.ts
@@ -16,2 +16,3 @@
 import { apiNotFound, handleError } from './middleware/errors.js';
-import { softwareReleaseRoutes } from './routes/software-releases.js';
+import { softwareReleaseRoutes } from './routes/software-releases.js';
+import { batch9Routes } from './routes/batch-9.js';
@@ -127,2 +128,3 @@
   });
-  api.use(express.json({ limit: '8mb', inflate: false }));
+  api.use(express.json({ limit: '8mb', inflate: false }));
+  api.use(batch9Routes(store.batch9Templates));
diff --git a/console/src/server/middleware/operator-policy.ts b/console/src/server/middleware/operator-policy.ts
--- a/console/src/server/middleware/operator-policy.ts
+++ b/console/src/server/middleware/operator-policy.ts
@@ -80,2 +80,4 @@
   if (read && ['/projects', '/session', '/access-preview'].includes(path)) return true;
-  if (method === 'POST' && path === '/developer-tools') return true;
+  if (method === 'POST' && path === '/developer-tools') return true;
+  if (read && (['/batch-9/templates', '/batch-9/versions'].includes(path) || /^\/batch-9\/versions\/[a-z][a-z0-9-]{0,63}\/[0-9.]+(?:\/migration\/[0-9.]+)?$/.test(path))) return true;
+  if (method === 'POST' && (['/batch-9/preview', '/batch-9/source'].includes(path) || /^\/batch-9\/versions\/[a-z][a-z0-9-]{0,63}\/[0-9.]+\/source$/.test(path))) return true;
diff --git a/console/src/web/catalog/CatalogWorkspace.tsx b/console/src/web/catalog/CatalogWorkspace.tsx
--- a/console/src/web/catalog/CatalogWorkspace.tsx
+++ b/console/src/web/catalog/CatalogWorkspace.tsx
@@ -14,2 +14,3 @@
 import { CatalogComponents } from './CatalogComponents.js';
-import { ScaffoldPreview } from './ScaffoldPreview.js';
+import { ScaffoldPreview } from './ScaffoldPreview.js';
+import { Batch9Workspace } from './Batch9Workspace.js';
@@ -101,2 +102,3 @@
       {group.id === 'scaffolds' && (
-        <ScaffoldPreview api={api} canInstall={operator.role === 'admin'} />
+        <><ScaffoldPreview api={api} canInstall={operator.role === 'admin'} />
+        <Batch9Workspace api={api} admin={operator.role === 'admin'} /></>
diff --git a/console/src/web/catalog/ScaffoldPreview.tsx b/console/src/web/catalog/ScaffoldPreview.tsx
--- a/console/src/web/catalog/ScaffoldPreview.tsx
+++ b/console/src/web/catalog/ScaffoldPreview.tsx
@@ -3,2 +3,3 @@
 import { type consoleApi, download, message } from '../api.js';
-import { FormError } from '../forms/FormError.js';
+import { FormError } from '../forms/FormError.js';
+import { Batch9SourceDownload } from './Batch9Workspace.js';
@@ -274,3 +275,4 @@
           <Button type="button" onClick={() => download(profile + '.generation-plan.json', plan)}>
-            Download generation plan
-          </Button>
+            Download generation plan
+          </Button>
+          <Batch9SourceDownload api={api} plan={plan} />
diff --git a/packages/mcp/src/server.ts b/packages/mcp/src/server.ts
--- a/packages/mcp/src/server.ts
+++ b/packages/mcp/src/server.ts
@@ -10,2 +10,3 @@
 import type { PackageSnapshot } from './types.js';
-import { serverInfo } from './server-info.js';
+import { serverInfo } from './server-info.js';
+import { createBatch9McpGuard, type Batch9Confirmation } from './batch-9-guard.js';
@@ -13,2 +14,4 @@
 export interface McpOptions extends LocalOptions {
-  onToolEvent?: (event: ToolEvent) => void;
+  onToolEvent?: (event: ToolEvent) => void;
+  confirmMutation?: Batch9Confirmation;
+  operationBudget?: { maxOperations?: number; maxConcurrent?: number; timeoutMs?: number };
@@ -21,2 +24,3 @@
   const catalog = createCatalog(snapshot);
-  const server = new McpServer(serverInfo);
+  const server = new McpServer(serverInfo);
+  const guard = createBatch9McpGuard({ ...options.operationBudget, confirm: options.confirmMutation });
@@ -30,2 +34,2 @@
       },
-      async (input) => {
+      async (input, context) => {
@@ -33,2 +37,4 @@
         try {
-          const value = await tool.run(validateArguments(input, tool.inputSchema));
+          const args = validateArguments(input, tool.inputSchema);
+          const signal = (context as { signal?: AbortSignal } | undefined)?.signal;
+          const value = await guard.run(tool.name, args, () => tool.run(args), signal);
diff --git a/packages/mcp/src/index.ts b/packages/mcp/src/index.ts
--- a/packages/mcp/src/index.ts
+++ b/packages/mcp/src/index.ts
@@ -42,2 +42,3 @@
 export * from './reviewed-scaffold.js';
-export * from './source-archive.js';
+export * from './source-archive.js';
+export * from './batch-9-guard.js';
```

## Batch 10

<a id="batch-10-acceptance"></a>

### ACCEPTANCE.md

Original path: `console/batch-10/ACCEPTANCE.md`.

#### Batch 10 — isolated storage governance acceptance

Base: cbb0c7529a7b742ae163f05f61adb945a3750051. Scope: IDP-12-061–068, 070–073, 079–081 only.

##### Executed evidence
Eleven independent behavioral scenarios were executed in an isolated JavaScript runtime against the committed implementation after removing TypeScript annotations, with a deterministic transaction/provider fixture. All eleven passed. This is NOT a built SDK or browser test result.
- PASS — invalid key, type, size and unauthorized request
- PASS — concurrent tenant and domain quota, rollback and duplicate key
- PASS — sign timeout keeps quota; terminal failure releases once
- PASS — settlement, exact accounting, versioned download and metadata
- PASS — independent approval and hold at proposal, approval, execution
- PASS — provider legal hold, retention and changed or missing version
- PASS — successful deletion reconciles once and quota is restored
- PASS — timeout after deletion reconciles without redispatch; before deletion preserves usage
- PASS — provider head timeout rolls back reservation and deletion is not called
- PASS — domain cap rolls back tenant aggregate and object-count cap is independent
- PASS — hold acquired after durable delete claim prevents provider dispatch

Separately, Node 22.16.0 `node --test console/fixtures/storage-signed-provider-batch-10.test.mjs` was executed locally against the identical signed mock provider source: 3 passed, 0 failed. The signed fixture verifies HMAC, tenant/actor scope, expiry, method, size, content type, no-overwrite/reuse, versioned read and provider-native hold/retention/conditional delete. Local Git blob IDs: provider `0bd657e8d39d34ddfb500d2c57c02d7a6b2bc9a7`; test `5230c8cf3f4dbeca673764a1ad37d61ded215b8a`.

Reproduction after dependencies are available:
```sh
pnpm exec tsc -p packages/sdk/tsconfig.json
node --test console/fixtures/storage-governance-batch-10.test.mjs console/fixtures/storage-cursor-batch-10.test.mjs console/fixtures/storage-signed-provider-batch-10.test.mjs
```
If the SDK has no package-level build script, use the repository's normal SDK build or tsc -p packages/sdk/tsconfig.json. Local container could not resolve GitHub; no monorepo install/build, compiled SDK test, browser, PostgreSQL, or live provider verification was performed.

The cursor regression test also passed in Node 22.16.0 (1 passed, 0 failed). The exact committed `storage.ts` and cursor test were transferred and Git blob hashes verified (`032aeafdea4d46f3fcd5efbbc9c82ebfc9cd2614`, `3acf159025f29d67f1890324db3b4a89d3514d10`). TypeScript transpileModule produced no diagnostics; the test ran against that output with the SaplingError dependency stubbed and the test's injected access/audit stubs. This verifies the isolated cursor crypto behavior, not the full SDK config pipeline or a persistent production deployment.

Total: 15 isolated scenarios passed (11 governance, 3 signed provider, 1 cursor), 0 failed. Full repository build, dependency-aware typecheck, persistent-store concurrency, browser and live-provider acceptance remain unverified.

##### Per-task status (no canonical tracker edits)
| ID | Code evidence | Remaining acceptance |
|---|---|---|
| 061 | SDK storage cursorKey config, defensive copy and validation; restart test | Isolated transpiled cursor test passed; full SDK/config pipeline and stable host secret configuration pending |
| 062 | StorageUploadRequest component with key/type/size controls | Coordinator mount and browser acceptance |
| 063 | Reserve before provider authorization, exact scoped provider contract | Live signer with immutable/no-overwrite and content enforcement; integration |
| 064 | Object access, exact version and 60s link | Real provider and UI wiring |
| 065 | Validated allowlisted control-plane metadata with expected version/revision | Provider metadata synchronization, if required; integration |
| 066 | Tenant/domain byte and object counters, reservations and idempotent settlement | Backfill or reconcile pre-existing objects, enforce single write path |
| 067 | Atomic tenant + domain reservation and rollback | Durable database concurrency proof; all write paths must share ledger |
| 068 | Terminal provider evidence releases reservations, ambiguous failures retain capacity | Scheduled recovery and real provider terminal evidence |
| 070 | Exact version and reason proposal | Integration and live tests |
| 071 | Independent actor approval, tenant and native hold/retention checks | Integration and durable hold race acceptance |
| 072 | Durable claim, recheck and conditional provider operation | Real provider must implement atomic current-version fencing |
| 073 | Provider evidence plus absence; no automatic retry on ambiguous delete | Real provider receipt and reconciliation worker |
| 079 | Deterministic timeout, absent, drift and denial fixture | Built SDK test execution |
| 080 | Concurrent quota and rollback fixture test | Built SDK and persistent store concurrent test |
| 081 | Hold at proposal, approval and execution; no provider call | Built SDK and persistent store race test |

All 15 remain open for coordinator acceptance. The ledger manages only objects created via the governed flow, not pre-existing or direct uploads. Existing SDK direct storage methods remain unchanged. Do not expose the new route in a live environment until all write/delete paths are governed and provider contracts are implemented and verified. Metadata is control-plane metadata, not a rewrite of the object body or native provider metadata. Provider contract intentionally fails closed rather than falling back to unsafe unconditional deletion or ordinary presigned PUT. Tests are deterministic but use a transaction fixture, not the actual durable Store.

##### PR #99 follow-up — Batch 10 storage safety and policy enforcement

Implementation checkpoint `7f2ccf41c03a3bdc31f60dc5acf03a036a0ce12a`. The prior isolated integration patch is historical; current PR already mounts the active routes, UI, broker contract and worker. New implementation adds a dedicated configured cursor key when durable S3 storage is enabled, persisted quota policy identity checked under the tenant transaction, strict grant header allowlist, expiry/URL validation, safe ledger arithmetic, exact deletion review digest and reauthorization/approval expiry at dispatch. Pre-dispatch blocks settle failed only when the exact claim is still owned and the provider delete has not been invoked; usage remains charged. Once provider deletion is invoked, any error remains ambiguous and must be reconciled. Standard append-only audit collection used for new governed events; earlier custom audit records remain historical. SDK storage subpath already exports governed APIs; existing wildcard export retained.

| Task ID | Current source evidence / implementation | Remaining engineering and acceptance |
|---|---|---|
| IDP-12-061 | Durable Starter injects explicit 32-byte cursor key into existing SDK; isolated config test passed | Deploy same dedicated secret to replicas, full SDK cursor restart test and host secret rotation rehearsal |
| IDP-12-062 | Capability-gated upload request UI shows exact key/file/type/bytes and locks inputs during recovery | Browser regression and reviewed CSP/CORS transfer integration; no direct file transfer added |
| IDP-12-063 | Scoped, expiring broker authorization, exact content type and optional length/condition checks; credential-bearing headers refused | Actual create-only native signer, exact byte/type enforcement, expired/replayed grant and browser tests |
| IDP-12-064 | Exact version/head and short-lived link, HTTPS/no userinfo/no fragment, headerless download grant | Actual native object-level authorization and signed download acceptance |
| IDP-12-065 | Validated allowlisted control-plane metadata, safe integer CAS revision and overflow denial | HTTP/browser CAS and provider-native metadata synchronization only if required |
| IDP-12-066 | Committed/reserved bytes and count, safe-integer aggregate validation, quota visible in UI | Complete historical inventory migration, all writers ledger enrollment, reconciliation |
| IDP-12-067 | Persisted canonical quota digest, transaction-scoped policy fence, malformed/overflow ledger denial | Real multi-replica database concurrency and rollback, approved policy migration, native write enforcement |
| IDP-12-068 | Existing scheduled recovery and terminal evidence settlement; stale policy fails closed | Indexed recovery queue or bounded revisit acceptance at scale, native terminal evidence, restart and tenant lifecycle recovery |
| IDP-12-070 | Exact key/version/reason proposal, collision-checked operation ID, scoped review projection | HTTP/browser proposal and invalid request cases |
| IDP-12-071 | Reviewer sees exact key/version/reason/requester/expiry; HTTP requires digest; independent actor and hold/retention checks preserved | Persistent-store race and HTTP/browser acceptance; host/native protection proof |
| IDP-12-072 | Reauthorize and verify exact durable claim, approval and expiry immediately before dispatch; known pre-dispatch block settles failed without quota release | Real conditional provider deletion, version drift and crash/restart tests |
| IDP-12-073 | Unknown provider outcome remains executing/reconciling; only authoritative receipt and head settle usage; no redispatch | Live receipts, interrupted claims and worker reconciliation under faults |
| IDP-12-079 | Existing timeout/missing/version/denial fixtures retained; new policy, corrupted ledger, digest and expiry tests added | Execute expanded SDK and native provider fault matrix |
| IDP-12-080 | Existing transaction fixture and aggregate/domain rollback, policy fingerprint enforced | Execute new and historical tests with actual PostgreSQL store across independent replicas |
| IDP-12-081 | Legal hold at proposal/approval/execute and immediate dispatch recheck; known blocked claim restored without deleting | Persistent hold race, provider-native hold proof and actual dispatch count acceptance |

Fresh exact-source Node v22.16.0 isolated test: **5/5 passed**, 0 failed, 0 skipped. Both files reconstructed locally and checked with git hash-object before execution:
- `templates/starter/backend/src/deployment/providers/storage-policy.ts` blob `d95e961b1eeffa9f2d95a135def3b1f6adccd2d9`.
- `console/test/batch-10-storage-policy.test.mjs` blob `86d0277e52775cf48ccc26a94d703bc03176510e`.

Command: `node --experimental-strip-types --test console/test/batch-10-storage-policy.test.mjs`. The five cases cover cursor key configuration, deterministic quota fingerprint, stale policy rejection, reservation-bound signed headers, and headerless download grants. Historical 15 isolated cases are not fresh results. Expanded governance, composition and HTTP tests are committed but unexecuted; Node 22.16.0 is available, pnpm is unavailable and GitHub checkout DNS fails. No workspace build, persistent DB concurrency, browser transfer or live broker/native provider result is claimed.

Upgrade: configure `SAPLINGS_STORAGE_CURSOR_KEY` (separate random 32-byte lowercase hex) across durable storage replicas. A prior namespace binding without quotaDigest, or changed limits, fails closed; do not invent a digest or reset ledgers. A reviewed quiesced migration/backfill and coordinated rollout are pending. HTTP delete-approve now requires reviewDigest from delete-review; existing clients must be updated together. No real provider implementation or browser file transfer added. See [broker contract](../docs/CONSOLE_GOVERNED_STORAGE_BROKER.md).

Canonical Batch 10: 15 Open, 0 Closed; 4 P0, 11 P1, 60 original estimated hours. No status promotion.

##### PR #100 — quota migration and pending recovery indexes

- IDP-12-067: PR #100 13bb284, c02c8f9, 46ae2cb: host-only quota migration for existing digest-bound ledgers; persisted independent review, ledger and pending-work checks, CAS and audit. Composition tests committed, not executed. Historical backfill, maintenance-host wiring, all-writer/native enforcement and persistent-store acceptance remain.
- IDP-12-068: PR #100 7350811: transactional pending upload/delete projections, bounded prioritized recovery with deduplication and legacy revisit/backfill lanes. Composition regression committed, not executed. Native terminal evidence, persistent-store concurrency/restart and scale acceptance remain.

Migration is host-only, requires quiesced workers and reconciled native namespace, and cannot import historical objects or migrate missing legacy quota digests. Pending projections are maintained in authoritative tenant transactions; legacy scans continue for pre-index records. New tests are committed but not executed here. Native signer, version-specific download, historical inventory/all-writer parity, conditional deletion and terminal receipts remain outstanding. Canonical disposition: 8 Verification pending, 7 Partial, 0 Closed.

##### PR #100 — shared native SQLite broker and frozen inventory migration

- IDP-12-063: PR #100 cc274fa, 0df26cb: real SQLite native broker with authenticated scoped control, signed expiring create-only PUT, exact byte and declared MIME checks, native actor/domain ACL, replay protection and durable grants; exact-source native tests 7/7 passed including real loopback HTTP. Full Starter/browser/TLS and separate AWS S3 acceptance pending.
- IDP-12-064: PR #100 cc274fa, 0df26cb: native version-specific short-lived GET capability, scoped actor/domain ACL, immutable version and content hash check, no application credentials on transfer. Exact-source native tests 7/7 passed. Full Starter/browser/TLS and separate AWS S3 acceptance pending.
- IDP-12-066: PR #100 9716c98, 0df26cb: native tenant/domain accounting, frozen actual-byte verified inventory, bounded historical import and independently reviewed transactional SDK ledger adoption preserving metadata/history. Native suite 7/7 and adapted isolated migration suite 2/2 passed. Remaining development: actual legacy S3 inventory extraction and complete writer cutover/parity outside the dedicated broker namespace; production durable ledger and integration acceptance pending.
- IDP-12-067: PR #100 cc274fa, 9716c98, 0df26cb: native quota checks serialize reservations and actual writes, frozen native quota migration and existing independent SDK quota approval share digest; native tests 7/7 and adapted isolated migration tests 2/2 passed. Remaining development: enforce all legacy writer paths/cutover outside the exclusive broker namespace and production provider-specific policy migration wiring; durable app-store multi-replica acceptance pending.
- IDP-12-068: PR #100 cc274fa, 0df26cb: native durable upload completion and expiry tombstones fence late grants, terminal evidence supports existing transactional pending-work recovery. Native tests 7/7 passed including reopen, expiry and independent DB handles. Starter recovery integration, DB scale and separate AWS provider acceptance pending.
- IDP-12-072: PR #100 cc274fa, 0df26cb: native conditional delete executes exact current version, native hold and retention checks atomically with durable operation receipt; pre-dispatch receipt fence denies later execution. Native tests 7/7 passed including holds, drift and replay. Full SDK durable DB/HTTP, cloud-native hold and provider acceptance pending.
- IDP-12-073: PR #100 cc274fa, 0df26cb: exact operation/key/version terminal deletion receipts persist across restart and commit atomically with deletion; unknown absence stays pending, recovery can fence an unissued operation. Native tests 7/7 passed. Full SDK recovery/fault acceptance and separate AWS S3 provider receipts pending.

Executed 7/7 exact-source Node v22.16.0 broker tests (persistent SQLite and real loopback HTTP, zero failures/skips). Reconstructed Git blobs: native-broker.mjs `84f25493f9d31f1b8aa501e8a38746b3bbf32db1`, server.mjs `01c70dd5d9db1e9f1c727b9a5e2455f567087b27`, native-broker.test.mjs `5c6d49cd814a64b03ee2ca6daf14ae0cf2299281`. Command: `node --test native-broker.test.mjs` in reconstructed directory. Native actor/domain rules, signed actual byte transfers, replay/overwrite, separate DB handles, restart receipts, hold/retention, exact delete and frozen import/quota reviewed in test scope.

Executed 2/2 adapted isolated inventory migration tests. Exact source blobs: migration `bb49e3c6896a8bb5c2a1c28b200171697b72005b`, storage-policy `d95e961b1eeffa9f2d95a135def3b1f6adccd2d9`, SDK InMemoryStore `1845c8944e5247cd62243b59e57d048ffa0dd448`, test `386129086c47a4402aaa00641f39b6152bd6c12d`. Transpiled TS with TypeScript 5.8.3 transpileModule; adapted Vitest import to node:test, remapped imports to reconstructed exact sources and supplied minimal SaplingError stub. No full workspace test, persistent application DB or distributed transaction proof. Full Starter-to-native-broker integration regression submitted, unexecuted.

Native broker is a bounded single-node reference provider, not AWS S3, distributed HA or privileged-admin WORM. All writes in its exclusive namespace are governed; legacy S3 source extraction and complete writer cutover/parity outside that namespace remain. See [deployment and migration contract](../docs/CONSOLE_GOVERNED_STORAGE_BROKER.md). Current canonical disposition: 13 Verification pending, 2 Partial (066/067), 0 Closed. Previous dispositions above are historical. No CI changes.

###### Legacy S3 extraction and one-way writer cutover (current)

- IDP-12-066: PR #100 50a6115, 7a5a5a3, 4480c93, 446cedc: bounded tenant-scoped legacy S3 extraction uses current inventory, expected bucket owner, ETag/version checks, actual byte hashes, legal hold/retention, stable native version aliases and preserved actor ownership. Independently approved persisted manifest staging is wired to frozen native import; prior reviewed SDK ledger adoption remains mandatory. Source extraction/import and native owner regression tests submitted, not executed. Live IAM freeze, source-specific compatibility, archive retention, persistent-store parity and integrated acceptance remain.
- IDP-12-067: PR #100 80ddf0f, 50a6115: mutually exclusive legacy S3/governed startup settings, durable one-way binding, transaction-fenced legacy CRUD and guarded signing, disabled direct SDK fallback. Existing reviewed native/SDK quota migration and native reservation enforcement retained. Four isolated Node v22.16.0 tests passed against exact storage-cutover.ts blob 7624be8e4649b19750da981adbf73df82f5ea9d3 using a serial transaction fixture. Workspace composition tests submitted, not run; old binaries, external IAM writers and grants must be revoked at cutover. Multi-replica database, real AWS and production acceptance pending.

Current development: 23 tasks (10 P0, 13 P1). Batch 09 and Batch 10: each 15 verification, 0 development, 0 Closed. Implementation queue exhausted for the bounded reference scope, not deployment readiness. No new Closed claims. No production AWS migration, full workspace or integrated browser/transport result.

Cutover isolated validation: exact source blob 7624be8e4649b19750da981adbf73df82f5ea9d3, Node v22.16.0 `node --experimental-strip-types --test cutover.test.mjs` in a reconstructed directory with a minimal serial transaction fixture. Four tests passed: mode exclusivity, disabled fallback, in-flight legacy writer enrollment fence and nontransactional-store rejection. New native ACL and real SDK composition regressions are committed but unexecuted. Historical broker 7/7 results do not apply to the latest changed broker blob. Full Batch 10 disposition: 15 Verification pending, 0 Partial, 0 Closed.


<a id="batch-10-integration"></a>

### INTEGRATION.md

Original path: `console/batch-10/INTEGRATION.md`.

#### Batch 10 coordinator integration patch (not applied)

The isolated commit adds the SDK domain service, route factory and upload request form. `integration.patch` is the unapplied unified diff against the pinned base for the Console proxy, Starter route registration and capability-gated upload form. Apply or reconcile it on the combined branch with `git apply --check console/batch-10/integration.patch` before `git apply console/batch-10/integration.patch`. The factory remains optional and the route fails closed until the coordinator wires the provider. This handoff intentionally leaves shared entry points, auth policy, workflows, manifests, trackers and PR description unchanged. Apply the following changes to the combined branch only after provider and security review.

##### Console proxy (console/src/server/routes/services.ts)
In the existing fixed POST section allowlist add:
```diff
@@
     'approvals',
+    'storage-governance',
```
The existing proxy forwards bearer credentials and project/tenant/environment scope. Never forward arbitrary routes. Do not log response links or headers. Restrict access at the application bearer authorization and object policy layers.

##### Starter operations router (templates/starter/backend/src/services/operations-routes.ts)
```diff
@@
+import { storageGovernanceRoutes } from './storage-governance-routes.js';
@@
   ai?: ReturnType<typeof consoleAI>,
+  storage?: () => Promise<ReturnType<typeof import('@saplings/sdk/storage').createGovernedStorage> | undefined>,
@@
   function cursor(req: Request) {
```
Insert `router.use(storageGovernanceRoutes(actor, storage ?? (async () => undefined)));` immediately after the existing scoped actor helper, before the cursor helper. Wire the optional storage factory through the Starter caller with the exact runtime SDK store; return undefined if not configured. Add least privilege grants explicitly for storage:write, storage:read, storage:usage, storage:recover, storage:delete:propose, storage:delete:approve, storage:delete:execute; separate proposer and reviewer, deny missing grants. Map domain errors to safe response status codes; do not emit provider details. Scope all keys to the authenticated tenant and existing object policy, including actor ownership rules; the provider maps logical keys to scoped physical keys.

##### Console upload UI (console/src/web/services/Operations.tsx)
```diff
@@
+import { StorageUploadRequest } from './StorageUploadRequest.js';
@@
           {section === 'storage-inventory' &&
```
Mount `<StorageUploadRequest request={request} />` inside the storage-inventory workspace after a capability check from the runtime; hide when unauthorized. Add separate controls for download, metadata, usage, deletion proposals, approval and reconciliation only after route/provider acceptance; do not use the generic JSON result viewer for signed URLs. Existing Console CSP blocks arbitrary cross-origin upload; the component displays authorization rather than transferring content. For direct browser transfer, define a reviewed CSP/CORS policy and never forward the Console bearer to the object provider.

##### SDK host adapter configuration
Use `createGovernedStorage` from `@saplings/sdk/storage` with the exact SDK transactional store, current access service, object policy, quota config, audit.record with transaction, clock and randomUUID. Cursor configuration uses a separately provisioned 32-byte secret (same across replicas, distinct from other crypto keys); inject `storage.cursorKey` into SDK config, never commit the secret. Rotation invalidates existing cursors. Existing storage provider interface does not prove one-time/create-only upload, version-CAS deletion, or authoritative outcome lookup; implement those advanced operations in a reviewed provider adapter. The existing S3PresignAdapter may be reused only where its constraints satisfy the contract. Do not implement a HEAD-then-unconditional-delete fallback. In production, ensure no alternate upload/delete paths bypass the ledger. Use the same transactional legal-holds collection and prevent retention sweeps from deleting storage ledger records. Existing SDK inventory may include unmanaged objects; migrate them before claiming full usage accounting. Implement a bounded scheduled recovery worker and provider-specific receipt reconciliation. 


<a id="batch-10-integration-patch"></a>

### integration.patch

Original path: `console/batch-10/integration.patch`.

```diff
diff --git a/console/src/server/routes/services.ts b/console/src/server/routes/services.ts
--- a/console/src/server/routes/services.ts
+++ b/console/src/server/routes/services.ts
@@ -148,6 +148,7 @@
     'retention',
     'retention-requests',
     'approvals',
+    'storage-governance',
   ]) {
     router.post(base + '/operations/' + section, (req, res) =>
       forward(req, res, 'operations/' + section),
diff --git a/templates/starter/backend/src/services/operations-routes.ts b/templates/starter/backend/src/services/operations-routes.ts
--- a/templates/starter/backend/src/services/operations-routes.ts
+++ b/templates/starter/backend/src/services/operations-routes.ts
@@ -17,6 +17,7 @@
 import type { starterScope } from './runtime.js';
 import { setup } from '../config/sapling.js';
 import type { consoleAI } from './console-ai.js';
+import { storageGovernanceRoutes } from './storage-governance-routes.js';
 import { objectPrefix } from '../deployment/providers/runtime.js';
 import { providerDiagnostics } from './provider-diagnostics.js';
 
@@ -125,6 +126,7 @@
   checks?: Readonly<Record<string, () => Promise<void>>>,
   processMetrics?: () => Record<string, number>,
   ai?: ReturnType<typeof consoleAI>,
+  storage?: () => Promise<ReturnType<typeof import('@saplings/sdk/storage').createGovernedStorage> | undefined>,
 ): Router {
   const router = Router();
   const prefix = '/api/services/operations';
@@ -147,6 +149,8 @@
     return { tenantId: user.tenantId, actorId: user.userId, permissions: user.permissions };
   }
 
+  router.use(storageGovernanceRoutes(actor, storage ?? (async () => undefined)));
+
   function cursor(req: Request) {
     const after = req.query.before;
     if (after !== undefined && (typeof after !== 'string' || !after || after.length > 1024))
@@ -302,6 +306,7 @@
       environment: scope.environment,
       domain,
       domains: managementStorageDomains,
+      canRequestStorageUpload: Boolean(ctx.permissions?.includes('storage:write') && storage && await storage()),
       ...(await managementStorageInventory(service, ctx, after, objectScope)),
     });
   });
diff --git a/console/src/web/services/Operations.tsx b/console/src/web/services/Operations.tsx
--- a/console/src/web/services/Operations.tsx
+++ b/console/src/web/services/Operations.tsx
@@ -10,6 +10,7 @@
 import { QuotaEditor } from './QuotaEditor.js';
 import { CommerceCreate } from './CommerceCreate.js';
 import { MetadataEditor } from './MetadataEditor.js';
+import { StorageUploadRequest } from './StorageUploadRequest.js';
 import { TicketTransitions } from './TicketTransitions.js';
 import { operationGroups, operationLabel } from './operation-navigation.js';
 
@@ -33,6 +34,7 @@
   canPreviewRetention?: boolean;
   domainExports?: string[];
   domains?: string[];
+  canRequestStorageUpload?: boolean;
   checkedAt?: string;
   capturedAt?: string;
   configured?: Record<string, boolean> | boolean;
@@ -546,6 +548,9 @@
               </Button>
             </>
           )}
+          {section === 'storage-inventory' && snapshot.canRequestStorageUpload && (
+            <StorageUploadRequest request={request} />
+          )}
           {section === 'storage-inventory' && (
             <label className="field">
               Storage domain
```

## Batch 11

<a id="batch-11-acceptance"></a>

### ACCEPTANCE.md

Original path: `console/batch-11/ACCEPTANCE.md`.

#### Batch 11 — application golden path and project governance

Source: canonical Batch 11 (15 P0 tasks). This commit adds a scoped SQLite governance store, reviewed-artifact wizard, API and Console surface, and stage recovery projection. Original application orchestration is reused.

##### Evidence

**20/20 independent Node 22 SQLite scenarios passed, zero failures.** Eight scenarios are in `tests/console-batch-11.test.mjs`; twelve additional scenarios are in `tests/console-batch-11-core.test.mjs`. The exact committed TypeScript source was copied to an isolated directory and checked against Git blob hashes, then transpiled with TypeScript and tested using Node's test runner (only test-runner and local source import paths adapted). Fixtures use adjacent SQLite schemas and a deterministic driver, not a live provider. Six additional pure helper checks passed. Strict isolated TypeScript checking of the two server modules and input helper passed with a minimal Project contract stub. Full monorepo typecheck, Vitest invocation, HTTP and browser acceptance and live provider verification were not run; repository checkout and pnpm were unavailable in the execution environment. No workflow changes.

Implementation: `17c33182`, `88d5067a`. Verified source blobs: batch-11 `b6c8c3dbd6d7ba5d86336c2132c48397c7838170`, application-lifecycle (type-only progress signature correction) `24ca55afdbeb43af0c464a8e960d7aa7ae16f1bf`, input `2ad20b7f71d3ae59e21659f9660bee73348fc22e`. In a complete workspace reproduce with `pnpm exec vitest run tests/console-batch-11.test.mjs tests/console-batch-11-core.test.mjs`.

##### Task disposition

| Task | Status | Evidence / remaining scope |
| --- | --- | --- |
| IDP-01-006 | Verification pending | SQLite draft reloaded across connections; browser reload acceptance outstanding. |
| IDP-01-011 | Closed | Scoped tenant and deployment dependency preview verified. |
| IDP-01-012 | Closed | Revision CAS, audit immutability, active-deployment denial and cross-connection archive fencing verified. |
| IDP-01-013 | Closed | Restore preserves project ID and rejects stale revisions. |
| IDP-01-014 | Closed | Transfer request persists exact current and proposed owners. |
| IDP-01-015 | Closed | Independent administrator approval enforced; requester and replay denied. |
| IDP-01-016 | Closed | Approved template version and exact artifact are immutable in the persisted wizard; registry fixture used. |
| IDP-01-017 | Closed | Selected package IDs must match reviewed manifest and installed catalog. |
| IDP-01-018 | Partial | Missing packages and incompatible installed versions rejected with reasons; cross-package compatibility rules and dependency combinations remain. |
| IDP-01-019 | Verification pending | Review summary returns file count, commands and packages; browser rendering acceptance outstanding. |
| IDP-01-020 | Closed | Published source digest pinned; modified source and wrong digest rejected; registry fixture used. |
| IDP-01-022 | Closed | Host target scope and configuration rechecked at execution; arbitrary URLs and foreign targets rejected. |
| IDP-01-030 | Closed | Failed provision persists explicit safe compensation and recovery instructions; deterministic driver used. |
| IDP-01-031 | Verification pending | Persisted operation progress projected to timeline; browser state rendering acceptance outstanding. |
| IDP-01-032 | Verification pending | Sanitized stage error and next action projected; browser display acceptance outstanding. |

Ten narrow engineering closures, four verification pending and one partial. Closure is not a production or end-to-end acceptance claim.

##### Dependencies and limitations

- Existing projects are migrated lazily into governance metadata. Initial ownership assignment is explicit admin action to a current project team owner. Project ownership is governance authority, not a change to existing global grants. Transfers require a different admin, with current owner and revision fencing.
- Archive is deliberately conservative: tenants, active application operations, non-cancelled deployments, previously deployed resources and discovery-managed projects block archival. HTTP mutations and selected durable writes are fenced; full external side-effect/ingress coverage is not certified.
- Wizard pins an approved Batch 9 template version to the exact published software release digest. The Batch 9 registry must be populated through its existing integration; this change does not activate Batch 9's separate patch. Package selections must exactly match reviewed manifests and installed versions (workspace references allowed, other ranges need review). Custom generation and template migration are separate.
- Host-configured deployment targets are populated from the existing Kubernetes bindings. No arbitrary endpoints accepted. Partially completed reviewed drafts can be saved without a target; execution requires a configured and authorized target and unchanged source. The host execution driver receives pinned wizard metadata. Live provider execution remains external acceptance.
- Stage failure recovery is persisted as a safe, explicit plan and projected to the timeline. Compensation is proposed, never automatically dispatched. UI/browser tests and a full typecheck remain necessary.


## Batch 12

<a id="batch-12-acceptance"></a>

### ACCEPTANCE.md

Original path: `console/batch-12/ACCEPTANCE.md`.

#### Batch 12 acceptance and coordinator handoff

Base: 0e3116de49e5c595f175a9baa5d6067e4a709755 (PR #61 head when Batch 12 began). Scope: only the 15 Batch 12 assignments. Existing application lifecycle, authorization, release store, canonical reviewed plans and Console catalog are reused. No CI/workflow, dependency, lockfile or canonical tracker changes. Integration is wired in this isolated branch; review shared entry points when cherry-picking.

##### Task evidence

| ID | Evidence | Disposition |
|---|---|---|
| IDP-01-033 | Commands and README paths come from the exact immutable reviewed plan; independent test passed | Domain verified |
| IDP-01-034 | Scoped authenticated mock connection evidence, rejects mismatches; durable reopen test passed | Domain verified; mock only |
| IDP-01-035 | Stale/future/wrong-scope health is unknown; persistence and expiry tested | Domain verified |
| IDP-01-038 | Link round-trip and malformed/duplicate scope rejection passed | Browser navigation pending |
| IDP-01-039 | Direct package manifest dependencies with manifest paths; test passed | Domain verified |
| IDP-01-040 | SQLite stage-attempt duration/outcome metadata; no secrets in metric fields; persistence tested | Domain verified |
| IDP-01-041 | Native form controls, keyboard submission, heading focus; Playwright scenario added | Browser pending |
| IDP-01-042 | Empty, loading, error, reload/retry states; fault-injection browser scenario added | Browser pending |
| IDP-01-044 | Independent SQLite connections and independent child processes racing; one application and operation | Verified locally |
| IDP-01-045 | Forced child-process exit after durable provider write; expired lease recovery without second side effect | Verified locally |
| IDP-01-046 | Failed-stage resume across new connection with stable key; previous success not repeated | Verified locally |
| IDP-01-047 | Full wizard via mock driver through connection, scoped links and handoff; Playwright scenario added | Browser pending |
| IDP-01-048 | Viewer, foreign project and environment access denied at lifecycle boundary | Domain verified; integrated HTTP/browser pending |
| IDP-01-049 | Clean-checkout quickstart and explicit mock-provider opt-in | Clean-checkout walkthrough pending |
| IDP-02-008 | Existing release transaction reused; forced source and event write failures roll back all three records | Verified locally |

##### Execution evidence

Node.js v22.16.0: 14 passed, 0 failed. Six domain/deep-link tests, five SQLite lifecycle tests, one real SQLite release transaction test, two independent-process tests. Tests ran from local copies of the repository source; source Git blob hashes matched the staged tree. The local harness used Node's experimental TypeScript transform and two trivial .js re-export shims to resolve the repository's compiled import specifiers. The 12 Vitest cases were executed using equivalent node:test wrappers (imports adjusted for the isolated harness); the standalone recovery script ran unmodified using its documented test-only module URL override. Domain/deep-link TypeScript strict check also passed with TypeScript 5.8.3 and ES2022/DOM libs.

Verified source blobs:
- application-lifecycle.ts: 1f54e2a1fba7ff13faeadc989e49221af33e761a
- application-journey.ts: 59f576648d4f7ddc6cfed5bb2f7ddcefa06f62f6
- application-golden-path-mock.ts: 5b95f66a3b52502ef7075cd8775b8035b059b793
- golden-path-links.ts: 03a4d348bb678fff53accfc22fb7925202907baa
- software-releases.ts: 6442a8361cdbb76ac8e636149bb7d785d7afa050
- input.ts: 2ad20b7f71d3ae59e21659f9660bee73348fc22e
- golden-path-recovery.mjs: 3d3372d335362107e8b7a35ba24ce4710a354b66

The full GitHub checkout could not be fetched in the local runner because GitHub DNS resolution failed; therefore the repository-wide Console build, integrated HTTP/browser suite and clean-checkout walkthrough were not executed. A mock health result is not live provider evidence. The mock provider keeps its simulation receipts in memory and is not suitable for real external side effects; the separate crash test uses a durable SQLite provider receipt. A scoped connection that completes without an observation remains health-unknown; no live health polling is included. The duration metric is emitted for completed/returned attempts, not the duration of an abruptly terminated process. No canonical closure is claimed.

Coordinator: inspect the branch diff and reconcile shared changes before cherry-pick or merge into PR #61. Run the targeted Vitest, build and browser commands in QUICKSTART.md, then update canonical tracker only with accepted evidence.

##### Follow-up verification

The 14 independent local Node/SQLite tests were re-executed successfully (14 passed, 0 failed). Follow-up UI changes preserve a failed application selection for retry, show an in-flight status and defer link-heading focus to the next frame. Client-side future-dated observations are unknown. The integrated browser suite and clean-checkout walkthrough remain pending because the local workspace checkout/dependencies are unavailable. No additional closure claimed.


<a id="batch-12-quickstart"></a>

### QUICKSTART.md

Original path: `console/batch-12/QUICKSTART.md`.

#### Golden-path developer quickstart (Batch 12)

This procedure uses a local deterministic fixture. It does not deploy live infrastructure, execute generated commands, or authenticate to a real runtime.

##### From a clean checkout

Use the repository-pinned pnpm version, Node.js 22+ and the existing workspace build instructions.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm build:all
SAPLINGS_CONSOLE_MOCK_APPLICATIONS=1 pnpm start:console
```

Open the loopback URL displayed by the Console and enter the generated local Console token. Never put credentials into release plans, URLs or telemetry.

1. Create a project and tenant using the existing project onboarding screen.
2. Register a team through the developer-team API (or existing team workspace if available). A team owner or administrator is required.
3. In Capability catalog → Starter / MCP profiles, register an exact reviewed release whose application name and owner team match the intended application. Publish it using a different authorized operator. Publishing is not deployment.
4. In Golden-path application wizard, create the application, bind the tenant and published release, review the digest, and confirm ready.
5. Select an allowed environment and start the operation. An administrator advances review, provision, deploy and connect; each completed stage is retained. Retry a recoverable stage using the same operation. A permanent failure requires review of its recovery code.
6. Verify the connection is explicitly marked **mock**, with current authenticated fixture evidence tied to the application, release, tenant and environment. Five minutes without fresh evidence changes health to unknown. A successful deployment alone does not imply health.
7. Use the handoff commands and README paths from the immutable reviewed release. Review commands before running them on your development machine. Inspect direct manifest dependencies and stage metrics. Deep links preserve the exact scope.

For a real environment, leave the mock flag unset. Supply a trusted host driver through the existing Console application driver interface. Its connect result must contain authenticated scope-bound evidence; its provider must honor stable idempotency keys and definitive reconciliation semantics. No live provider is included by this batch.

##### Targeted verification

```sh
pnpm exec vitest run --config vitest.config.mts tests/console-batch-12.test.mjs
pnpm build:console
node --test console/test/golden-path-recovery.mjs
node console/test/golden-path-browser.mjs
```

If Playwright Chromium is not installed, install it using the repository's existing browser-test setup. The browser script uses a loopback server and deterministic mock driver. It tests keyboard-driven creation, binding, review, deployment, connection, handoff and deep link navigation.

###### Reproducible local mock walkthrough

The browser runner provisions its own isolated project, team, tenant and independently published source-backed release, starts a loopback Console and exercises the actual UI. After the build, `node console/test/golden-path-browser.mjs` is the shortest reproducible walkthrough. For a manual team registration, send `POST /api/projects/<project>/developer-teams` with `{"id":"platform","name":"Platform"}` and your Console bearer token; never commit that token. Use a separately configured editor and operator for independent release registration/publishing. Do not bypass approval to make a demo pass.


## Batch 14

<a id="batch-14-acceptance"></a>

### acceptance.md

Original path: `console/batches/batch-14/acceptance.md`.

#### Batch 14 — acceptance and integration

Base: 88d5067ad09962412bf9fa2e6307f4590eb182d0. Tasks: IDP-02-027,028,029,030,034,035,036,037,039,040,042,043,044,045,047. No CI, lockfile or canonical tracker changes.

Implementation:
- Archive preflight checks exact non-archived application bindings (including active operations) and active component consumers of the last published version. Explicit transaction guard and database trigger recheck on write. Component-level dependency links are not version pins; the last-version rule is conservative.
- Existing event history gets insert-replace/update/delete triggers; bounded revision cursor validated at store boundary.
- Catalog filters support existing team and published release version. Draft versions are not exposed through component filtering. Existing reverse pagination and missing/archived risk projection are reused and tested.
- Host-owned GitHub evidence refresh verifies immutable repository ID and exact commit, then requests license at that ref; unrecognized license is unknown. Failed refresh does not overwrite the last successful evidence. Configure SAPLINGS_CONSOLE_CATALOG_REPOSITORIES as JSON [{project,component,id,name}] and SAPLINGS_CONSOLE_CATALOG_GITHUB_TOKEN on server; optionally reuse Batch 13 release host environment configuration. No request URL or credential accepted.
- Ownership summary uses the existing team detail access policy; inaccessible/missing is unavailable. Reads are audited without storing membership payload.
- Release profile uses the existing virtual scaffold catalog, not arbitrary text. Release archive UI shows blockers before submission.

Executed: 2 isolated JavaScript policy cases passed (exact commit/allowlist and license projection). Additionally, 4 Node 22 node:test cases using real node:sqlite passed with the exact archive helper logic copied into a local JS module (type annotations removed, InputError shim, minimal schema fixture). Tests cover exact app/project scoping and active operations, last published release protection, update/delete/replace history denial, bounded output. Repository-native Vitest, full schema integration and browser scenario are committed but not executed: direct GitHub clone fails DNS and workspace dependencies are not installed in runtime. No task is marked closed. Real GitHub calls are not made.

Coordinator: PR head at base does not contain Batch 13. Reconcile overlapping software-releases.ts, routes/software-releases.ts, operator-policy.ts and SoftwareReleases.tsx with Batch 13. Keep archive safety installation after schemas, explicit archive guard in Batch 13 change() transaction, and archive-preflight route authorized for operators. Update browser/native release setup to perform Batch 13 repository association review before publish when integrated. Preserve Batch 13 visibility and signing rules. Current native tests target the actual Batch 14 base; no integration with Batch 13 is claimed.

Run after workspace build:
- pnpm exec vitest run tests/console-batch14.test.mjs tests/console-batch14-archive-safety.test.mjs tests/console-release-persistence.test.mjs tests/console-catalog-components.test.mjs tests/console-software-releases.test.mjs
- pnpm --filter @saplings/console typecheck
- node console/test/browser-batch14.mjs

Remaining: actual browser navigation, HTTP ownership access/audit, database concurrency and restart acceptance, and live repository license behavior need native verification; exact release references from external systems not tracked in Console remain outside the guard.

Follow-up: ownership HTTP/audit regression added; SQL history replacement guard verified in local SQLite. Total 7 executed focused cases passed; native test suite remains pending.

A two-worker Node 22 SQLite test with independent connections and a synchronized start passed (one successful CAS transaction, one stale revision rejection, one publish event). The test uses a minimal fixture schema and the existing CAS transaction pattern; it is not the full release store. Added a separate compiled-store worker regression in console/test/release-publish-workers-batch14.mjs (run after build; not executed here). When integrating Batch 13, supply trusted repository proposal/review before publishing and update expected revision in this regression.


## Batch 15

<a id="batch-15-acceptance"></a>

### ACCEPTANCE.md

Original path: `console/batch-15/ACCEPTANCE.md`.

#### Batch 15 — first increment acceptance
Base: d766629b6a2d4105221ae9a2f1a62898cda107ec (PR #61 head when work began). No CI, dependency manifests, lockfile or canonical tracker changes. Isolated branch for coordinator integration.

| ID | Evidence and status |
|---|---|
| IDP-02-048 | Component registration SOP added; review/walkthrough pending. |
| IDP-03-008 | Four-field projection and invalid state/revision rejection locally verified. |
| IDP-03-009 | Existing managed mock lifecycle reused; live transition fencing tested; mock audit/restart test added, not executed. |
| IDP-03-011 | Existing scoped fixture UI enhanced with explicit unknown state and refresh-before-retry; browser pending. |
| IDP-03-012 | Host-side authenticated transport and bounded typed projection tested with deterministic transport; actual remote service endpoint and live verification pending. |
| IDP-03-013 | Existing SQLiteStore wired into opt-in fixture; restart test added, SDK workspace execution pending. |
| IDP-03-017 | Host binding registry, exact target, origin and credential validation locally verified. |
| IDP-03-018 | Scope mismatch, invalid state and oversized response rejection locally verified. |
| IDP-03-019 | Timeout abort and unknown status locally verified. |
| IDP-03-020 | Status-first provisioning and post-commit timeout reconciliation tested; remote authoritative reads and atomic uniqueness required. |
| IDP-03-029 | Bounded runtime tenant directory separates draft status and runtime state; browser pending. |
| IDP-03-034 | Pending: canonical Kingsman runtime realm status service. |
| IDP-03-035 | Pending: canonical Kingsman client lifecycle mutations and audit. |
| IDP-03-036 | Pending: runtime redirect URI validation form using canonical validator. |
| IDP-03-037 | Pending: canonical Kingsman membership administration. |

##### Local execution
Node v22.16.0: six tests passed, zero failed against exact copies of runtime-tenant-bound.ts (941b51021b3d61a0cee6946448eabe1f81965048) and runtime-tenant-host.ts (99a5b570d00654cfde8f5b36cc2837ca3560b871); both blob hashes checked against staged GitHub tree. Equivalent node:test wrapper, adjusted imports, and minimal ESM shims for the existing InputError and environment validator were used. The real SDK fixture restart suite, full checkout build and browser acceptance were not executed; GitHub DNS and workspace dependency availability block them in this runner.

This is not a live runtime service deployment. Live providers must implement the documented authenticated host contract, atomic uniqueness, revision CAS and authoritative reconciliation; managed lifecycle options are intentionally unavailable for the live transport. In-process mutation fencing is not distributed locking. No canonical task closure is claimed.

##### PR #100 follow-up

- PR #100 b6971ce: trusted HTTPS scope-bound runtime inspection reads the actual Starter Kingsman IdentityPlatform realm and allowlisted client metadata; verifies configured realm, exact target, request ID and bounded response. Console GET route and workspace wired; no mutation, client secret or draft-as-live status. New regression submitted; HTTP/browser and real deployment acceptance pending.
- PR #100 ab2141d, b6971ce: canonical validateRedirectUris shared by realm config and scoped Console dry-run form/route; strict array, URL, wildcard, credential, fragment, duplicate and whitespace checks. No runtime registration performed. New regression submitted; integrated browser and role/scope tests pending.
- IDP-03-035 and IDP-03-037 remain Open: canonical runtime client mutation/audit and membership administration. Current batch 13 Verification pending, 2 Open, 0 Closed.

Configuration: set a distinct random `SAPLINGS_RUNTIME_INSPECTION_TOKEN` on the durable Starter, and `SAPLINGS_CONSOLE_RUNTIME_INSPECTION_TARGETS` on the Console to a JSON array of exact `{target:{projectId,tenantId,environment},origin,realm,credentialEnv}` objects. Use HTTPS origins and independently injected `SAPLINGS_RUNTIME_*` token variables. No secrets or raw provider errors in projected responses. Keep token restricted to authorized runtime inspection clients. `tests/console-live-runtime-inspection.test.mjs` and `tests/console-batch-15-17-identity.test.mjs` added, not executed.

##### PR #100 managed runtime administration

- PR #100 2dc992a, c49ec03, 3d7f3fe: canonical Kingsman persistent managed public PKCE client create/update/revoke, revision CAS, exact redirect validation, transaction-bound audit/idempotency and stale code/access/refresh token rejection; separate host-bound admin credential, scoped Console API, MFA for SSO mutation and UI. Bootstrap and confidential clients remain host-managed; offline JWT-only consumers need issuer introspection or short TTL. Regression tests submitted, not executed.
- PR #100 2dc992a, c49ec03, 3d7f3fe: canonical realm organization ordinary-member add/remove with revision fencing, protected owner/privileged memberships, atomic session revocation and pending invitation cleanup, audit/retry receipt, trusted scoped admin transport and UI. Existing realm users only; organizations must be enabled. Regression tests submitted; live provider/HTTP/browser acceptance pending.

Set separate `SAPLINGS_RUNTIME_ADMIN_TOKEN` on durable Starter, and `adminCredentialEnv` on the existing trusted Console runtime inspection binding. The admin token must differ from the inspection token. Use a trusted HTTPS origin and inject secrets independently. Runtime client changes invalidate issuer-verified tokens and authorization/refresh grants by revision. Existing configured bootstrap clients are intentionally not mutable, confidential secret management remains host-controlled, and offline signature-only token consumers must revalidate against issuer or respect short expiry. Organization operations manage existing ordinary members only; owner/admin/privileged changes remain host-managed. Review `tests/kingsman-runtime-admin.test.mjs` after build. Batch 15 now 15 Verification pending, no documented remaining development for this bounded scope, no new formal closure.


<a id="batch-15-component-registration-sop"></a>

### COMPONENT_REGISTRATION_SOP.md

Original path: `console/batch-15/COMPONENT_REGISTRATION_SOP.md`.

#### Component registration SOP (IDP-02-048)
1. Select the authorized project and confirm the owning developer team. Use a stable lowercase component key and name; choose service, library, app or tool. Record an HTTPS documentation URL without credentials.
2. Register in the project component catalog. The current ownership field is a metadata label, not independent proof of team ownership. Verify the team in the project team directory.
3. Register the associated source-backed release separately in Software releases. Choose a bounded semantic version (e.g. 1.2.0 or 1.2.0-rc.1), exact scaffold profile, owner team and application name. Review the generated source and SHA-256 before registering a draft. Never put credentials in the source.
4. Have an independent authorized publisher verify and publish the exact source-backed release. A published catalog entry is not evidence of deployment. Keep its ID, version, digest and release history in the component's documentation.
5. Add direct component dependencies only within the same project. Check the incoming/outgoing graph and resolve missing owners before archiving. Preserve prior version history.
6. Record the trusted repository identifier, commit, immutable artifact digest, signature/provenance evidence and reviewer when available. Do not infer these from a scaffold or manually label an unsigned release signed. Repository/commit/attestation registration depends on the separate release provenance tasks; this SOP does not imply those controls are already available.
7. On conflict, reload the current revision and re-review changes; do not override ownership or approval. For access denial, request the appropriate project grant.


<a id="batch-15-runtime-provider"></a>

### RUNTIME_PROVIDER.md

Original path: `console/batch-15/RUNTIME_PROVIDER.md`.

#### Batch 15 runtime provider first increment

The existing SDK logical and managed lifecycle services are reused. The mock fixture is opt-in, local only, and uses the existing durable SQLiteStore adapter at <console-db>.tenant-fixture.sqlite. Never use that fixture for live operations.

Configure either SAPLINGS_CONSOLE_MOCK_TENANTS=1 or SAPLINGS_CONSOLE_TENANT_RUNTIME_TARGETS, not both. The latter is a JSON array of exact host-owned bindings:
```json
[{"target":{"projectId":"alpha","tenantId":"north","environment":"development"},"origin":"https://runtime.example.invalid","credentialEnv":"SAPLINGS_RUNTIME_ALPHA"}]
```
The host supplies a credential in the referenced environment variable. Do not use an actual credential in documentation or source. The transport sends POST /api/runtime/tenant-lifecycle with {target, actor, request} and host bearer authentication; it accepts an exact {target, record} response. Record is null for status only or contains name, region, status and positive revision. The provider must independently authenticate the host credential, authorize actor and exact scope, enforce atomic provisioning uniqueness and revision CAS, and provide authoritative reads (null means no committed or still-in-flight provisioning). No runtime endpoint or live host is delivered in this increment. Managed lifecycle options are rejected by the live adapter until a managed provider is available. A timeout is unknown; refresh authoritative status before retrying. Never interpret an unavailable runtime as not provisioned.

The directory loads a bounded 20-tenant page with at most four tenant queries in flight and separates draft and observed runtime. Runtime tenant mutations require admin/operator and existing scope checks.

Targeted tests:
```sh
pnpm exec vitest run --config vitest.config.mts tests/console-batch-15-runtime.test.mjs tests/console-batch-15-durable.test.mjs tests/console-runtime-tenant.test.mjs
```


## Batch 16

<a id="batch-16-acceptance"></a>

### ACCEPTANCE.md

Original path: `console/batch-16/ACCEPTANCE.md`.

#### Batch 16 acceptance evidence
Base: d766629b6a2d4105221ae9a2f1a62898cda107ec, current PR #61 head at start. No CI workflow, lockfile, dependency manifest or canonical tracker changes. Isolated branch; review shared Console entry points during consolidation.

| Task | Evidence and disposition |
|---|---|
| IDP-03-038 | Scoped authenticated route API and UI; fixture inventory tested; live provider and HTTP/UI acceptance pending. |
| IDP-03-039 | Canonical Harbor validator, pure dry run; SQLite test passed. |
| IDP-03-040 | Exact digest/revision, independent approval and immutable acceptance; SQLite test passed; live activation pending. |
| IDP-03-041 | Prior revision restored as new independently approved audited revision; SQLite test passed; live rollback pending. |
| IDP-03-042 | Bounded revision-scoped redacted route aggregates tested; trusted event callback available, live ingestion not wired. |
| IDP-03-043 | Canonical offboarding status API and workspace implemented; SDK/HTTP/browser execution pending. |
| IDP-03-044 | Independent approval via SDK, transactional local legal hold guard and destructive-step checks; test added, execution pending. |
| IDP-03-045 | Identical managed provisioning retry/concurrency test added; SDK workspace execution pending. |
| IDP-03-046 | Different settings collision regression added; SDK workspace execution pending. |
| IDP-03-047 | Suspension matrix for wildcard service access, API key and capability execution added; SDK workspace execution pending. |
| IDP-03-048 | Viewer/foreign project/foreign environment HTTP denial regression added; execution pending. |
| IDP-03-049 | Browser scenario for draft/provision/suspend/reactivate/history added; execution pending. |
| IDP-03-050 | Logical vs physical lifecycle SOP documented. |
| IDP-04-013 | RS256 ID token, issuer, audience, nonce, expiry, subject validation tested; browser flow wired; integrated login test pending. |
| IDP-04-014 | Exact trusted discovery metadata and size limits tested; real IdP acceptance pending. |

Local execution: Node v22.16.0, 9/9 passed (5 OIDC, 4 SQLite Harbor). Exact tested source hashes: oidc-verification.ts 4a5d25c5013cf7efddacb7d11e5cfc63bf7212b3; harbor-runtime.ts 9feafcb17cb561f4afcd6fb2db947edfe9278105; canonical Harbor config.ts 32dbcd84d5dbdd6ac1c5aaf7bde3b23754c2d6ee. Tests ran with equivalent node:test imports and local ESM shims for package resolution and InputError. No full workspace build, SDK integration or Playwright execution; GitHub DNS resolution failed in the local environment and pnpm/workspace packages are unavailable. Mock policy revisions are not actual gateway activation. Live providers must own authorization, exact scope, validated response and runtime activation; no live Harbor provider delivered. Diagnostics callback requires trusted revision-bound events; no live collection configured. No canonical task closure claimed.

##### PR #100 live traffic follow-up

PR #100 b6971ce: actual Starter Harbor Gateway onEvent collects bounded redacted 60-minute service/route metrics tied to loaded config digest and running instance; scoped authenticated inspection and Console display wired. Per-instance volatile metrics, not a cluster aggregator or policy activation. New regression submitted; HTTP and deployed gateway acceptance pending.

Uses the live inspection contract documented in Batch 15; no new live gateway policy activation or aggregate across instances. Current batch 1 historical Closed, 14 Verification pending. No fresh runtime test executed.


<a id="batch-16-tenant-lifecycle-sop"></a>

### TENANT_LIFECYCLE_SOP.md

Original path: `console/batch-16/TENANT_LIFECYCLE_SOP.md`.

#### Tenant lifecycle and Harbor runtime SOP — Batch 16

##### Distinguish the three boundaries

| Boundary | Meaning | Not evidence of |
|---|---|---|
| Console tenant/platform draft | Project-scoped saved configuration and revision | Runtime activation or infrastructure |
| Logical tenant lifecycle | SDK profile, setup defaults, readiness policy, logical authorization and audit | A real cluster, database, deployed gateway or identity realm |
| Physical lifecycle | Independently authenticated, host-bound provider with actual reconciliation and evidence | A simulated fixture receipt |

Use the repository-pinned Node/pnpm versions and existing build commands. For local development only, set SAPLINGS_CONSOLE_MOCK_TENANTS=1 and SAPLINGS_CONSOLE_MOCK_HARBOR=1 before starting Console. Mock actions are available only in development/test. The Harbor fixture persists accepted configurations in the Console SQLite database. The existing tenant fixture defaults to memory unless a durable SDK store is injected; Batch 15 provides a separate durability increment. Never put secrets or live credentials into configuration drafts.

1. Create a project and tenant draft. Select development or test in Onboarding.
2. Provision the logical fixture; use a clear reason. Same managed provisioning request is replay-safe. Conflicting settings must not create another profile.
3. Suspend/reactivate with the current runtime revision. Confirm the runtime state and lifecycle audit; the draft revision is independent.
4. Offboarding: request with the exact tenant key and non-secret reason. The canonical SDK workflow freezes logical access on request. Use a different authorized operator to approve. A legal hold prevents approval and destructive steps; do not bypass it. Advance one step at a time and check receipts. Mock handlers do not actually revoke, export or purge external resources.
5. Harbor: save an environment-specific native configuration in Environment platform. Open Harbor, choose the same environment, dry-run the saved draft. Review the route inventory and exact candidate digest. Submit the review; use an independent operator to approve. Rollback requests restore a prior accepted revision only after a new independent approval. The fixture does not change live traffic; diagnostics are empty unless trusted events are supplied, never synthetic production metrics.
6. For real runtime operation, configure host-owned provider implementations, authenticate exact scope, require atomic revision/approval enforcement and record independently observed results. Do not label a draft or fixture as deployed.

##### Browser OIDC upgrade
Browser SSO now requires explicit issuer and jwksUri settings alongside authorizationEndpoint, tokenEndpoint, clientId and loopback callback. The issuer must match enterprise introspection configuration. The identity provider must advertise authorization code, S256 and RS256 support and exact pinned endpoints in discovery. Existing browser sessions without verified ID-token evidence require fresh sign-in. Access-token introspection remains required, including subject matching during callback. Standalone OAuth-only PKCE consumers without OIDC pins retain their prior behavior.

##### Verification
```sh
pnpm exec vitest run --config vitest.config.mts tests/console-batch-16-oidc.test.mjs tests/console-batch-16-harbor.test.mjs tests/console-batch-16-lifecycle.test.mjs tests/console-browser-auth.test.mjs tests/console-runtime-tenant.test.mjs tests/managed-tenant-runtime-integration.test.mjs
pnpm build:console
node console/test/tenant-runtime-browser.mjs
```
Full workspace dependencies and Chromium are required. No pipeline changes are part of this batch.


## Batch 17

<a id="batch-17-acceptance"></a>

### ACCEPTANCE.md

Original path: `console/batch-17/ACCEPTANCE.md`.

#### Batch 17 engineering acceptance
Stacked on Batch 16 commit a32c70cbd237e16f62c68077bf857314daca7cf5, which itself is based on PR #61 head d766629b6a2d4105221ae9a2f1a62898cda107ec. No CI, lockfile, dependency manifest or canonical tracker changes.

| Task | Evidence | Status |
|---|---|---|
| IDP-04-015 | Nonce generated, persisted in encrypted pending record and consumed once; ID token nonce checked | Verifier regression passed; state/HTTP tests pending |
| IDP-04-016 | Per-client bounded JWKS cache, coalescing, TTL and new-kid refresh | 2 cache tests passed |
| IDP-04-017 | RS256-only, key-type validation, no header-selected key source | 5 prior verifier tests re-executed successfully |
| IDP-04-018 | ID token subject matched with introspected access token at callback and renewal | Implementation; HTTP integration pending |
| IDP-04-019 | Opt-in refresh rotation, encrypted durable state, one-time claim, logout tombstone | Tests added; provider family reuse detection required and not live verified |
| IDP-04-020 | Idle renewal with absolute lifetime cap and manual UI control | Tests added; execution pending |
| IDP-04-021 | Local revoke before optional pinned provider logout | Contract test added; live provider pending |
| IDP-04-022 | Principal epoch revocation across local sessions in same store | State tests added; execution pending |
| IDP-04-023 | Login result, local/global revoke and renewal audit with no raw tokens | Implemented; integrated audit verification pending |
| IDP-04-038 | Canonical machine account plus key service and application workspace | Tests added; execution pending |
| IDP-04-039 | Transactional scope/key rotation with exact revision and old-key revoke | Tests added; execution pending |
| IDP-04-040 | Scoped application key inventory with explicit redacted projection, expiry, bounded output | Implemented; integration pending |
| IDP-04-041 | Target verifier rejects revoked keys and invalid service-account key IDs | Tests added; execution pending |
| IDP-04-042 | Scoped MFA emergency request, independent approval, one-time redemption, revocation and fixed expiry | API implemented; tests added, execution pending |
| IDP-04-043 | Verified signed auth_time/amr fresh-MFA guard on selected enterprise sensitive routes | Implemented; integrated browser acceptance pending |

Local execution: Node v22.16.0, 7/7 passed (5 inherited OIDC verifier tests, 2 new JWKS cache tests). Tested oidc-verification.ts blob ba4505aef16985de9290cb3533f08ad735ebd4d7 matches staged GitHub source. Tests used equivalent node:test imports. Full workspace, application API, SDK integration and browser tests not executed due to GitHub DNS failure and missing pnpm/workspace dependencies. No live identity provider verified. The provider must enforce refresh-family replay revocation and support the configured logout endpoint. Global logout applies to this Console's local sessions, not other applications. Emergency access has an API and SOP, not a dedicated UI. Formal closure not claimed.

##### PR #100 canonical refresh issuance follow-up

PR #100 ab2141d: canonical Kingsman already implements used-token replay family/session revocation; new issuance transaction rechecks live account/session, family revocation and expiry before persisting replacement, and disabled refresh grants reject renewal. Existing encrypted Console browser state retained. New regression submitted; integrated provider/session and external IdP replay acceptance pending.

Current batch 15 Verification pending, 0 development; no new formal acceptance. Run `tests/console-batch-15-17-identity.test.mjs` and existing browser/provider session regressions after full build.


<a id="batch-17-authentication-sop"></a>

### AUTHENTICATION_SOP.md

Original path: `console/batch-17/AUTHENTICATION_SOP.md`.

#### Batch 17 — Authentication and machine access SOP

This branch is intentionally stacked on Batch 16 (a32c70cbd237e16f62c68077bf857314daca7cf5), which supplies the verified OIDC token flow. Integrate Batch 16 first or merge this descendant as a single lineage; do not apply its ancestor changes twice. Do not change CI or open another PR.

##### Browser authentication

Use the pinned OIDC issuer, JWKS URI, authorize and token endpoints from Batch 16. Per-client JWKS cache retains at most 100 keys for five minutes; concurrent fetches coalesce, unknown key IDs trigger at most one refresh per five seconds while cached keys are fresh. Expired cache fails closed. RS256-only verification rejects untrusted key material and incorrect subject/nonce. Use a new kid when rotating signing keys.

Browser sessions use 15-minute idle and one-hour absolute lifetimes; renewal never resets absolute lifetime or MFA timestamp. To enable refresh, configure rotateRefreshTokens=true in SAPLINGS_CONSOLE_BROWSER_AUTH and set SAPLINGS_CONSOLE_SESSION_KEY to a host-generated 32-byte hex encryption key (never commit it). Configure the identity provider to rotate refresh tokens on every use and revoke the entire token family on replay. The Console consumes each encrypted session before a refresh request and fails closed on a missing/same replacement token, unknown outcome or changed subject. The provider owns family reuse detection; Console cannot detect refresh-token replay at another client or provider. Never enable refresh with a nonrotating provider.

Use Renew browser session on demand before idle expiry. Refreshable sessions can renew after access-token expiry but before idle/absolute expiry. Local lock revokes the current session; global logout invalidates all matching local sessions for this issuer/client and database, including sessions in another process using the same database. It does not revoke other applications' sessions or all upstream refresh families. Optional endSessionEndpoint must be a trusted HTTPS endpoint on the pinned issuer origin; user can explicitly navigate after local revoke. Provider logout compatibility requires live acceptance. No token appears in its URL.

Browser sessions are invalidated by the schema change; sign in again. The provider must return verified auth_time and amr including mfa in the signed ID token. Sensitive enterprise offboarding, Harbor approval and machine-credential mutation require a browser session with MFA no older than five minutes. Fresh sign-in requests prompt=login and max_age=0; requesting these values does not prove MFA. Raw SSO bearer tokens are denied for these operations. Local trusted administrator and existing delegated managed tokens retain their prior operator policy; emergency tokens cannot execute those sensitive mutations. Configure organization policies separately for broader MFA coverage.

##### Application machine credentials

Open the tenant Operations workspace, select the configured target environment, connect a target operator with machine-api:admin, and load Application machine credentials. The Starter target uses the existing Kingsman IdentityService and restricts scopes to billing:read and billing:meter for the existing machine API. The Console requires admin/operator for mutation in addition to the target permission. The SDK supports explicit scoped machine identities separately from user identities.

Create a service account with a bounded expiry of 1–90 days; securely store the one-time raw secret. Inventory contains redacted metadata only. Rotation requires the exact service-account revision, changes scopes and revokes the old key atomically. The target verifier checks the current key ID, expiry, revocation and tenant active state. Revoke the key to deny subsequent machine authentication. Existing legacy machine keys still work until expired/revoked. No credentials are written to audit or localStorage; do not paste into logs.

##### Emergency access

Host config SAPLINGS_CONSOLE_EMERGENCY_APPROVERS is a JSON array of explicitly trusted enterprise operator IDs, e.g. ["sso:incident-approver"]. Both requester and approver must have explicit project and environment grants and fresh verified browser MFA. API /api/emergency-access accepts GET for redacted requests, POST JSON for:
- {"action":"request","project":"alpha","environment":"development","reason":"Incident ticket reference"}.
- {"action":"approve","id":"<request UUID>"} by a different configured operator.
- {"action":"redeem","id":"<request UUID>"} by the original requester within 15 minutes; returns a one-time operator token with one-hour expiry.
- {"action":"revoke","id":"<request UUID>"} by requester or scoped configured approver.

No self approval, global administrator elevation, shared-scope access or sensitive MFA bypass. Emergency grants only allow explicit environment-scoped operational routes. The grant record and one-time redemption are atomic; existing console audit records sanitized request/outcome, request record preserves actor/approval/expiry and grant link. Revoke when finished and review audit. A dedicated emergency UI is not included; use the authenticated same-origin browser API with X-Saplings-Console-Session: 1 and Content-Type: application/json. Do not put raw secrets in tickets.

##### Tests
```sh
pnpm exec vitest run --config vitest.config.mts tests/console-batch-17-jwks.test.mjs tests/console-batch-17-session.test.mjs tests/console-batch-17-machine.test.mjs tests/console-batch-17-emergency.test.mjs tests/console-batch-16-oidc.test.mjs tests/console-browser-auth.test.mjs tests/console-browser-state.test.mjs tests/console-managed-grants.test.mjs
```


## Batch 18

<a id="batch-18-acceptance"></a>

### acceptance.md

Original path: `console/batches/batch-18/acceptance.md`.

#### Batch 18 — team access and durable storage
Base d766629b6a2d4105221ae9a2f1a62898cda107ec. Scope: IDP-04-044,045,047,048,049,050 and IDP-05-009–017.
Team admin UI, scoped access review, invitation controls and one-time session rotation reuse existing routes and policies. Managed and configured (static and introspection subject-grant) evidence is scoped to team principals and the selected project, and excludes credentials. External IdP group membership is not queried.
SQLite migration ledger covers Batch 18 additive migration, preserves existing schema and refuses downgrade. Shared SQLite rate limit replaces process-only ingress limiter. Shared hosting validates required settings but deliberately refuses remote bind until production repository and remote ingress security are accepted. Keyring supports versioned ciphertext and explicit legacy key selection; do not discard legacy keys until old records expire.
No CI changes. Integration and tests follow in Batch 18 branch. No tracker closures.

Second implementation commit: host-injected PostgreSQL driver contract, transaction/migration runner, project/tenant/grant/release storage, atomic rate limit and encrypted async browser state. Browser auth accepts either synchronous SQLite or async durable state; provider introspection is rechecked before rotating the opaque session ID. No refresh token is introduced; expiry is unchanged. PostgreSQL adapter is not a complete replacement for the existing ConsoleStore, has separate tables, and is not selected in production startup; domain governance from other batches and data migration remain integration work. PostgreSQL rate windows need a scheduled retention cleanup in production. Shared mode is still fail-closed. Team browser script and native Vitest/PG contract added. No live PostgreSQL or Playwright runtime available here. 

##### Executed verification
Node v22.16.0, real node:sqlite and AES-256-GCM, focused local harness (manually copied implementation logic with TS types stripped; full workspace not cloned): 4 tests passed, 0 failed.
- Additive migration, atomic rollback on failure, downgrade denial, original data preserved.
- Legacy AES-GCM payload decryption, versioned key rotation and wrong-key/scope rejection.
- Shared rate limit across two independent SQLite connections.
- Two worker threads racing session rotation: exactly one succeeds, old session cannot be replayed, replacement is consumed once.

Added compiled-store worker acceptance for invitation, session rotation and generic CAS (console/test/workers-batch18.mjs); not executed in workspace. Added UI role creation and public configured grant evidence. Native tests: pnpm exec vitest run tests/console-batch18.test.mjs tests/console-browser-state.test.mjs tests/console-browser-auth.test.mjs tests/console-developer-teams.test.mjs tests/console-developer-teams-api.test.mjs. After build: node console/test/workers-batch18.mjs and node console/test/browser-batch18.mjs. The live PostgreSQL contract accepts a host-supplied pool; run against disposable test DB only. No pg server or pnpm available and GitHub cloning DNS fails here. 
Remaining: all Console domain services still use SQLite; PostgreSQL repository uses separate schema and is not a full runtime replacement; shared hosting deliberately refuses remote bind; repository-native typecheck, Playwright and live PostgreSQL acceptance pending. SQLite migration ledger tracks Batch 18 additive migration only, not historical schema bootstrap. No tracker rows marked closed.

##### PR #100 PostgreSQL platform governance follow-up

PR #100 1515799: typed async PlatformRepository boundary and PostgreSQL implementation for platform read/save/review/promotion submitted. Active Console routes remain on synchronous SQLite ConsoleStore; full repository contract adoption and single-source runtime cutover remain development.

PR #100 1515799: added PostgreSQL platform draft CAS, independent review, cross-environment promotion lineage and tenant-row locking, with disposable two-pool contract runner. Not selected in active runtime. Remaining domain migration, runtime driver, transactional grant/release/other service parity and production validation remain.

Run `console/test/postgres-platform-repository-contract.mjs` with two pools in a disposable database and canonical dev/test config fixtures after build. No production driver cutover or dual-write permitted. Current batch 1 historical Closed, 12 Verification pending, 2 Partial.

##### PR #100 draft repository and control migration follow-up

PR #100 fbb8d8b, 3d7f3fe: active project, tenant, setup and platform API routes now depend on backend-neutral DraftRepository with SQLite adapter and matching PostgreSQL implementation; tracked async request drain. Remaining domains (grant/emergency authorization, release/catalog, audit, infrastructure and other services) still use SQLite. Full shared runtime contract adoption remains Partial.

PR #100 fbb8d8b, 5969978, 3d7f3fe: PostgreSQL draft CRUD/setup CAS/approval/promotion repository; schema v4 preserves prior migration SQL, reviewed offline grant/emergency/release/source/event migration with exact history reconciliation and config-digest binding. Legacy emergency grants fail closed in generic PG lookup. Two-pool and migration contract runners added, not executed. Actual PostgreSQL driver selection, emergency/release safety parity, remaining domain migration and single-source runtime cutover remain Partial.

The active application deliberately uses `sqliteDraftRepository(store)`; `postgresDraftRepository(pool)` must not be independently selected while other services share SQLite. From a frozen independently reviewed backup, run `inspectConsoleConfigMigration` and `importConsoleConfigSnapshot`, then `inspectConsoleControlMigration` and `importConsoleControlSnapshot` against a fresh disposable PostgreSQL target with the approved digest. The second stage reconciles the unchanged config target and preserves grant metadata, emergency requests, release metadata/source/event history. All original schema v1–v3 migration SQL preserved byte-for-byte. No cutover readiness flag becomes true. `console/test/postgres-draft-repository-contract.mjs` and `console/test/postgres-control-migration-contract.mjs` are opt-in disposable PG runners; not executed. Remaining: complete domain inventory, active repository/driver adoption, emergency auth semantics and release owner/archive safety, migration/cutover fencing and live concurrency/restore acceptance. Current batch 1 historical Closed, 12 Verification pending, 2 Partial.


##### PR #100 managed grant repository follow-up

- IDP-05-010: PR #100 e52c7aa: backend-neutral ManagedGrantRepository now used by managed/emergency grant routes and asynchronous authentication boundary; tracked in-flight request drain. Active SQLite remains selected, other release/catalog, audit, infrastructure and domain contracts still require adoption. Partial.
- IDP-05-011: PR #100 e52c7aa, da070b1: PostgreSQL managed/emergency grant adapter with serialized capacity, independent approval, atomic redemption/revocation, scoped auth and legacy emergency denial; disposable two-pool grant contract wired, not executed. Release owner/archive safety parity, remaining domain migration, driver selection and single-source runtime cutover remain Partial.

Run existing disposable PostgreSQL acceptance entrypoint with mode `grants`. Active Console remains SQLite; generic legacy grant API does not confer emergency authorization. No mixed-runtime deployment or production credentials.


##### PR #100 release repository and PostgreSQL coordination follow-up

- IDP-05-010: PR #100 7defff6, 5f63d0f: backend-neutral async ReleaseRepository adopted by release API routes; PostgreSQL adapter covers create/source/list/history/publication/archive preflight and transitions. Existing SQLite selection remains. Team/catalog/application, audit, infrastructure and other active services still need equivalent durable boundaries and runtime wiring. Partial.
- IDP-05-011: PR #100 7defff6, 5f63d0f, aeca876, 2a71c25: PostgreSQL release repository with project-serialized ownership/reference checks, independent publisher, source integrity, immutable event trigger, staged release reference projection import bound to unchanged config/control snapshots; database-clock coordination contracts. Corrected unquoted reserved WINDOW in schema v1/v2 and new v6, preserving v3-v5 SQL; legacy digest mismatch fails closed. Schema v7. Actual PostgreSQL tests, all-writer authoritative reference cutover, remaining domain migration, production driver and startup selection remain Partial.

After config and control imports from the same independently reviewed frozen SQLite backup, run `templates/starter/backend/test/console-release-references-migrate.mjs inspect SNAPSHOT`, independently review the digest, then use `rehearse SNAPSHOT REVIEWED_DIGEST` with the existing disposable DB opt-in. The five safety projections are staged only; do not manually flip authority to authoritative or use a partial production backend. Run existing disposable `console-postgres.mjs` modes `releases` and `coordination`; release fixture history intentionally remains append-only in its dedicated DB. Schema versions 1 and 2 correct the reserved WINDOW identifier quoting in the previously unexecuted PostgreSQL bootstrap; prior ledger digests are not rewritten or silently accepted. Versions 3–5 unchanged; v6 adds coordination and v7 enforces release-event immutability. No live database execution. Current Batch 18: 1 historical Closed, 12 Verification pending, 2 Partial.


##### PR #100 audit repository follow-up

- IDP-05-010: PR #100 f49943a: active Console audit middleware and audit query now use async AuditRepository; shared ingress budget is injectable, tracked request drain covers asynchronous audit outcomes; durable audit delivery uses an independent repository contract. Existing SQLite backend remains default. Team/catalog/application, infrastructure and other domain contracts plus unified runtime composition remain Partial.
- IDP-05-011: PR #100 f49943a: additive PostgreSQL schema v8 (prior v1-v7 unchanged), transaction-ordered append-only audit repository, filtered audit reads and CAS delivery checkpoint, sink replay contract; two-pool disposable acceptance runner submitted, not executed. Historical audit migration, remaining domain parity, production driver and startup selection remain Partial.

Schema v8 adds a transactional sequence counter (avoids out-of-order commit gaps), immutable audit rows and CAS delivery cursors. Run disposable `console-postgres.mjs audit` after workspace build. No actual PostgreSQL execution or migration/cutover; historical audit rows/checkpoints and all remaining domains must migrate before runtime selection. Batch 18 remains 1 historical Closed, 12 Verification pending, 2 Partial.


##### PR #100 audit migration and asynchronous team/catalog contracts

- PR #100 bd464d1: team and catalog routes now await typed repository contracts and use tracked request work; catalog ownership audit uses the injected authoritative audit repository. PostgreSQL team/catalog implementations, application and other domain parity and unified runtime composition remain Partial.
- PR #100 675a42a, 418962e: reviewed offline audit snapshot import preserves contiguous historical IDs, delivery checkpoints, sequence and sink retry identity; empty-target and replay reconciliation, bounded snapshots and disposable acceptance contract submitted. No PostgreSQL execution. Other domain migration, production driver and single-source runtime selection remain Partial.

Use the same frozen SQLite backup as the other reviewed migration stages. From the Starter backend, run `node test/console-audit-migrate.mjs inspect SNAPSHOT` and independently review the digest; use `rehearse SNAPSHOT REVIEWED_DIGEST` only against an empty dedicated disposable PostgreSQL database with the existing opt-in. Run `node test/console-postgres.mjs audit-migration` in a fresh disposable database after building Console. Audit delivery resumes at the imported cursor; a changed target rejects replay. No source mutation, production activation or workspace acceptance.


## Batch 20

<a id="batch-20-acceptance"></a>

### ACCEPTANCE.md

Original path: `console/batch-20/ACCEPTANCE.md`.

#### Batch 20 implementation evidence

Assigned scope: IDP-05-033 through IDP-05-047 only. The implementation includes actual source and independent Vitest test cases. This document is not a replacement for the canonical engineering tracker. Three isolated Node 22.16.0 node:test regressions passed against the final audit and backup source blobs (see evidence below); full Vitest/HTTP and deployment acceptance remains unexecuted. No CI troubleshooting, workflow changes, public bind, or live provider acceptance.

- Tracing: existing Saplings observability HTTP helper with fixed allowlisted route templates; tenant-provider operation spans. The Node SDK starts with a host-configured OTLP endpoint, and application-service fetches have a bounded span as well. Exporter and other provider path acceptance remain outstanding.
- Audit: local append-only audit table is the durable source; per-destination checkpoint advances only after HTTPS acknowledgment. Receiver must atomically deduplicate request phase. Retry, lost acknowledgement, and HTTPS validation tests included. Receiver durability, lag monitoring and operational failover remain outstanding.
- Snapshot: Node SQLite backup, encrypted private artifact, checksum, exact schema reference validation and bounded retention; tests include wrong key, tampering, incompatible schema and retention. Offline recovery writes only a new private file after validation. Actual recovery drill remains open.
- Deployment: disabled-by-default private chart, security, resources, probes, bounded network selectors, PDB and staged shared-hosting values. Public ingress and multi-pod SQLite deployment are hard-blocked. No cluster or image validation claimed.
- Session: integration test routes login and callback between two Console app instances using two connections to the same local SQLite database, verifies access on both and cross-instance logout. This is not separate pod or distributed database acceptance.

Narrow local acceptance demonstrated for IDP-05-034–038; IDP-05-039 and 045 have documentation and guarded configuration, but the full recovery drill and public deployment gate remain unverified. Other rows await integrated tests or shared-hosting work. Canonical status should be reconciled with other concurrent batches on the common PR; do not mark rows closed based only on code presence.

##### Local test evidence

- Initial backup implementation Git blob `35f32f6d288bff03811e75314a2725a2109ad396` and audit implementation blob `9c9d1decfbdcb04951d6ec0326bb649d5732e3e5` matched the local tested sources byte-for-byte. Node 22.16.0, native node:test equivalents: 3 passed, 0 failed. The audit test used the canonical audit table and append-only trigger subset; backup test used a temporary WAL fixture. The extended recovery implementation blob `bca9cc64f01464132824d1f5bd4ae1583713b324` also matched the local tested source byte-for-byte; the same 3 regressions passed again, including recovery to a new file, restored data and overwrite denial. No live provider or full repository claims.

##### PR #100 private pod drain follow-up

PR #100 1515799: private chart enforces single-replica minAvailable=1 and at least 60 seconds termination grace for existing 45-second shutdown deadline. Multi-replica durable runtime and failover acceptance still blocked; no public ingress or HA claim.

IDP-05-040 remains Partial: public ingress render gate deliberately retained. Current batch 13 Verification pending, 2 Partial. Helm and deployment acceptance not executed.


##### PR #100 backend and network guard follow-up

- IDP-05-040: PR #100 e52c7aa: explicit SQLite backend and loopback bind, nonempty peer selector checks. Existing TLS ingress, secret and probe shape preserved, public ingress remains hard-blocked; trusted shared ingress/runtime cutover not implemented. Partial.
- IDP-05-044: PR #100 e52c7aa: explicit backend gate prevents falsely advertising PostgreSQL or multi-replica readiness; existing single-pod drain/PDB preserved. Multi-replica runtime, worker fencing and failover acceptance remain Partial.

Public ingress and multi-replica mode remain disabled. Render/test with Helm after checkout; no cluster or Helm execution performed.


##### PR #100 private shared HTTPS and host coordination follow-up

- IDP-05-040: PR #100 1f3aaee, aeca876: opt-in private single-replica HTTPS edge, ClusterIP Service, mounted TLS secret, exact origin/peer validation, probes and private Gateway API HTTPRoute/BackendTLSPolicy. Two isolated exact-source Node 22 cases passed including actual certificate-verified HTTPS to loopback HTTP; focused strict typecheck passed with HostingConfig type stub. Helm render/controller/browser acceptance pending. Verification pending for bounded private shared-hosting profile; public ingress remains hard-blocked.
- IDP-05-044: PR #100 aeca876, 2a71c25: PostgreSQL DB-clock leases, monotonic fencing tokens for internal writes, durable shared ingress cap with policy binding, two-pool contract runner submitted. Current runtime rejects PostgreSQL selection, chart still enforces a single SQLite writer and PDB. Full multi-replica durable runtime, external worker fencing and failover remain Partial.

Current Batch 20: 14 Verification pending and 1 Partial. Render the private profile and optional private Gateway configuration using Helm with actual existing secrets/PVC/private peer CIDRs. Check controller Accepted/ResolvedRefs, backend CA verification, enterprise browser flow, cookie/CSRF and graceful drain in isolated staging. `node --test console/test/private-tls-edge-contract.mjs` after build uses OpenSSL and real loopback HTTPS; isolated source-equivalent contract passed locally. Public Ingress and multi-replica SQLite remain forbidden. Worker lease expiry is not proof of external worker termination; provider-native fencing still required. No HA claim.


##### PR #100 async shared ingress and audit drain follow-up

PR #100 f49943a: shared ingress budget boundary now accepts async durable implementations, and audit outcome promises participate in request drain; PostgreSQL audit delivery coordinates checkpoint CAS across hosts. PostgreSQL runtime is not selected; all-writer distributed integration, external worker fencing and multi-pod failover remain Partial.

Private single-writer chart and public/HA gates remain intact. The shared ingress boundary can consume a PostgreSQL-backed async budget after all domains share the durable runtime. Audit outcomes are tracked through drain and sink delivery uses CAS cursor. Do not enable mixed runtime or multi-replica SQLite. Batch 20: 14 Verification pending, 1 Partial.


##### PR #100 database-only fenced worker tick

PR #100 ffab7d3: reusable PostgreSQL database-only fenced worker tick and disposable coordination contract submitted. Existing async ingress, audit drain and single-writer private profile retained. Full all-domain PostgreSQL startup/cutover, external side-effect fencing, multi-replica deployment and failover remain Partial; no HA activation or acceptance.

Run the disposable PostgreSQL coordination contract after build. Do not use the fenced callback to perform external side effects. Batch 20 remains 14 Verification pending, 1 Partial until the full active repository cutover and replica/failover acceptance.


##### PR #100 catalog/team route drain follow-up

PR #100 bd464d1: async team and catalog route work, including ownership audit, now participates in request drain. Existing single-replica guard retained. Full PostgreSQL cutover, provider fencing, HA and failover remain Partial.

No multi-replica activation or verification. Current Batch 20 remains 14 Verification pending and 1 Partial.


<a id="batch-20-disaster-recovery"></a>

### DISASTER_RECOVERY.md

Original path: `console/batch-20/DISASTER_RECOVERY.md`.

#### Console database disaster recovery

##### Preparation

Assign an incident commander and data owner. Identify the SQLite database, current release and schema, encrypted destination, backup key reference, session key reference, and external audit destination. Keep key material in separate access-controlled secret management; do not put keys in shell history, source control, or logs. Use a private encrypted filesystem for the temporary directory (TMPDIR) as snapshots are briefly plaintext there. Protect and replicate encrypted backup artifacts to a separate failure domain. Use one scheduled backup writer and a separate host-managed alert for failures.

##### Snapshot and validation

From the Console package directory, inject SAPLINGS_CONSOLE_BACKUP_KEY as a 64-character hex secret through the approved runtime secret manager. Set SAPLINGS_CONSOLE_BACKUP_COUNT (default 14) and SAPLINGS_CONSOLE_BACKUP_DAYS (default 30). Commands:

```sh
pnpm backup:snapshot /data/console.sqlite /secure/console-backups
pnpm backup:validate /secure/console-backups/console-TIMESTAMP-ID.backup /data/console.sqlite
```

The snapshot uses SQLite's online backup API, AES-256-GCM, authenticated metadata, SHA-256 checksums and a private destination. Validation decrypts into an isolated temporary directory, checks SQLite integrity and foreign keys, and requires an exact schema fingerprint and user_version match with the trusted current-schema reference. A different schema requires an independently reviewed migration; never auto-migrate an unknown backup. Retention keeps the newest candidate and deletes only regular files with the owned naming convention. Schedule backups only after ensuring a valid recovery point exists; export ciphertext before local pruning.

##### Incident response and recovery

1. Stop all Console writers, isolate the affected volume and preserve incident evidence; never overwrite the original database or copy a live WAL database with cp.
2. Identify the latest independently validated snapshot before corruption. Record its ciphertext checksum, key version, release and time. Retrieve the matching release and a trusted schema reference.
3. Validate the candidate on an isolated recovery host. If validation fails, use an earlier validated recovery point or escalate to the data owner; do not disable authentication or integrity checks.
4. Use `pnpm backup:recover SNAPSHOT CURRENT_SCHEMA_DB NEW_FILE` on the isolated recovery host. It performs the same checks and writes a new file in a private directory without overwriting an existing file. Restore to a new encrypted volume and verify before switching the deployment. Do not restart using an unverified database.
5. Before bringing the restored instance online, revoke restored browser sessions and pending login attempts, rotate affected local/operator credentials and session encryption key, and reconcile external audit delivery against the receiver; backup rollback may restore already revoked state or lose recent audit entries.
6. Run integrity and foreign-key checks; verify project, tenant, catalog, audit and authorization boundaries, login and logout, backup freshness and health probes. Confirm the expected release/schema and inspect audit delivery lag without leaking records.
7. Reopen private access only after incident commander and data owner approve. Keep public bind prohibited. Capture measured recovery point loss and recovery duration; compare with business-approved RPO/RTO. Do not claim targets until a timed recovery drill passes.

##### Rollback

If the recovery candidate fails, stop the new instance, retain both volumes read-only, and return to the previous known-good isolated release/volume or repeat with a different validated snapshot. Do not merge divergent SQLite databases manually.


<a id="batch-20-readiness"></a>

### READINESS.md

Original path: `console/batch-20/READINESS.md`.

#### Batch 20: public shared-hosting readiness

**Decision: NO-GO.** Keep the existing loopback-only bind and chart publicIngress.enabled=false. No checklist toggle, environment flag or chart value is sufficient to bypass this gate. A subsequent reviewed code change must implement shared hosting and remove the hard fail only after the evidence below is accepted.

| P0 control | Required acceptance evidence | Current evidence |
| --- | --- | --- |
| IDP-05-033 tracing | Real exporter captures request and provider spans; no user IDs, tokens, URLs or body attributes | Request instrumentation and tenant-provider hooks; exporter acceptance pending |
| IDP-05-034/035 audit | Durable receiver idempotency, retry and duplicate suppression; alerts and backlog monitoring | Local append-only source + checkpointed HTTPS interface and mock tests; external sink unverified |
| IDP-05-036–039 backup/DR | Encrypted snapshot, corruption rejection, compatible migration check, retention, measured restore drill | Commands and runbook; drill pending |
| IDP-05-040–044 deployment | TLS, secret refs, probes, restrictive security context, CPU/memory budgets, enforcing CNI, multi-replica PDB and rolling recovery | Private chart and staged shared values; actual image/cluster/HA not validated |
| IDP-05-046/047 session | Independent replicas use same approved transactional session backend; login/callback/access and logout across replicas | Two app instances on one local SQLite database test added; distributed deployment unverified |
| Shared ingress | Trusted proxy, exact HTTPS callback and secure cookies, CSRF enforcement, no direct pod access, distributed rate limits, correct host/origin policy | Loopback only; blocked |
| Shared data | Supported transactional shared store, migrations, replica-safe writer fencing, distributed lock and failover | SQLite only; blocked |
| Other P0 controls | Reconcile all current IDP-05 P0 rows, independent security review and required acceptance | Not certified |

Record exact commit, image digest, cluster, test artifact, reviewer and date for every check. Do not put credentials or customer records in evidence. Any failed, missing, stale or mock-only evidence is a no-go for public bind. Required PR acceptance gates remain unchanged.


## Batch 22

<a id="batch-22-acceptance"></a>

### ACCEPTANCE.md

Original path: `console/batch-22/ACCEPTANCE.md`.

#### Batch 22 — engineering submission

Branch scope: IDP-06-040 through 049; IDP-07-006, 009, 015, 019, 023.

- 040–042: real hooks, state, asynchronous request simulation and nested validation/form controller examples; loading, empty, error, disabled and illustrative focus states.
- 043–044: labeled platform reference, canonical native typography/control metrics, shared versioned theme export, build-time selection from the actual shared icon catalog, size/reset/export. Actual device rendering remains unverified.
- 045: unsafe path segments and malformed placeholders rejected; plural placeholder checks are per variant; export denies incompatible/empty/extra translations.
- 046–048: dedicated Playwright script covers keyboard, errors, mobile viewport and archive byte digest; not executed in this submission.
- 049: template authoring SOP.
- 006: saved widget selection now affects KPI rendering; existing daily trends reused.
- 009: consent-gated Starter product.active.v1 example; signup/activation lifecycle examples remain open.
- 015: scope-local, transactional latest acceptance receipt and explicit freshness, no subject data; historical receipts are unknown.
- 019: completed UTC days and retained-history limit; pure unit test.
- 023: canonical Miner retention report on first UTC signup-day cohort; incomplete periods null, visual and table widget.
- Local Node 22 acceptance: exact Git blob 6620d225099c3c6ec0d42f311daeb9be9dd2b125 and test blob 8bb3a9ca480efdc2b95b822882ad9705f58afd38 verified; both UTC window tests passed (2/2). Additional tests: tests/console-batch-22.test.mjs and console/test/batch-22-browser.mjs (run after workspace build); these have not been executed.
- No workflow changes, no live provider claims, no canonical checklist changes pending acceptance. No integration or browser pass asserted.


##### PR #100 canonical lifecycle examples

PR #100 b6f0869: Starter Services adds explicit consent-gated, signed-in signup and activation examples with canonical product taxonomy, UTC timestamps and stable request IDs across retries. Browser helper exact Git blob 5c83920e274a02fb6e0cfe272a5b5c9ec2db95b9; two isolated Node 22 browser-client cases passed with fetch doubles, including 403 no retry. Actual signup and activation milestones must be hooked to the host application; full Starter HTTP/browser acceptance unexecuted. Verification pending for the examples.

Starter Services examples explicitly label demonstration signup/activation; no fake automatic signup at login. Real applications must call after their actual lifecycle events using a stable event ID and consent. Verify browser buttons, 403 without consent, canonical taxonomy and analytics ingestion at exact PR head. Batch 22: 15 Verification pending, 0 documented development.


## Batch 26

<a id="batch-26-acceptance"></a>

### ACCEPTANCE.md

Original path: `console/batch-26/ACCEPTANCE.md`.

#### Batch 26 engineering evidence

No CI workflows changed or investigated. The feature branch contains implementation and submitted tests, not verified production closure.

- IDP-08-046: fail-closed browser-reader and failed authoritative transaction regression tests; failed publication remains explicit.
- IDP-08-047: real RemoteConfig React component + actual package engine via scoped browser fixture (console/test/browser-batch26.mjs); full deployed console/service integration remains unverified.
- IDP-08-048: CONFIGURATION_RELEASE_SOP.md.
- IDP-09-007: bounded inventory accumulation in existing workspace; live/direct AWS credential integration remains.
- IDP-09-008: status projection regression tests with redaction and stale/unavailable observations; live Infisical acceptance remains.
- IDP-09-009–014, 016: scoped binding, immutable artifact linkage, preflight, redacted plan counts, review and expiry; console routes/UI and SQLite CAS. Existing non-governed deployments are backward compatible; opt-in governance requires artifact input. Rollback/remediation for governed deployments still require fresh artifact linkage before approval; do not bypass the guard.
- IDP-09-015: fixed local OpenTofu executable/args, private plan storage, digest verification and timeout, or fixed host broker commands. Broker and real provider tests outstanding.
- IDP-09-030–031: metadata-only reference catalog with exact target/revision and independent review. Catalog is not an Infisical secret CRUD API.

Run console build/typecheck and node --test console/fixtures/batch-26-governance.test.mjs from repository root after building packages. Run targeted Vitest config-governance tests separately and node console/test/browser-batch26.mjs with workspace dependencies and Playwright Chromium installed. Tests are not executed in this connector session. Plan state recovery, bounded plan retention, and atomic release linkage across proposal persistence remain follow-up hardening; no Closed status claimed.


##### PR #100 native discovery, recovery lineage and preflight

- IDP-09-007: PR #100 7b74045, ed36f3d: optional native AWS CLI v2 discovery with fixed read-only operations, host ambient IAM credential account verified by STS for every page, exact account/region registry, bounded output and timeouts, signed continuation and page digest fencing, redacted VPC/subnet/EC2/EKS/RDS projections. EKS projection is names only; dependency relationships not asserted. Native mode uses one ambient credential chain; other configured accounts fail closed on mismatch. CLI fixture regression added; actual AWS IAM/CLI and graph acceptance not executed. Verification pending for bounded native discovery.
- IDP-09-010: PR #100 previously submitted recoveryArtifact, verifiedRollbackLineage and transactional withProposalLink for rollback/remediation. ed36f3d, c90eef0 revalidate exact historical recovery linkage at approval/execute, comparing parent, original source proposal/deployment, workspace and immutable artifact digest; add tampered-link regression. Integrated SQLite controller regression not executed. Verification pending for the supported governed workflow.
- IDP-09-012: PR #100 ed36f3d, c90eef0, c934668: concrete opt-in Kubernetes preflight checks exact registered namespace identity, required Secret existence (name-only output), server-side workload and child Pod admission dry-runs, unchanged resource model after admission, conservative quota headroom including rollout surge and registered same-namespace deployment readiness. Existing broker checks remain mandatory for external dependencies and artifact context. Eight isolated exact-body quota assertions passed (types removed); Kubernetes runner-double suite submitted, not executed. Capacity is observational, not reserved; live provider acceptance remains pending.

Enable native discovery via `SAPLINGS_CONSOLE_AWS_NATIVE_INVENTORY` (JSON object `{binary,bindings:[{account,region}]}`); use an absolute trusted AWS CLI v2 executable and a read-only host IAM identity, not browser credentials. Do not enable both native and broker inventory. STS account verification fails closed for a different account. EKS names are projected without inferred dependencies. `SAPLINGS_CONSOLE_NATIVE_PREFLIGHT` is a JSON array of exact existing Kubernetes targets and `dependencies` (same-namespace Deployment names); existing governed broker configuration is still required for external checks. Server dry-runs must not create objects; do not grant broad cluster access. Quota assessment is conservative, can refuse unsupported scoped quotas/admission mutations, and does not reserve capacity or guarantee scheduler placement. Run the three new/expanded Vitest regressions and independent live read-only acceptance. Batch 26: 15 Verification pending, 0 documented development for these bounded contracts.


<a id="batch-26-configuration-release-sop"></a>

### CONFIGURATION_RELEASE_SOP.md

Original path: `console/batch-26/CONFIGURATION_RELEASE_SOP.md`.

#### Configuration release SOP

##### Normal staged release
1. Select the exact project, tenant, environment and application operator. Record the current published revision and immutable digest. Keep a separately authenticated reviewer.
2. Validate the draft against the registered schema and targeting attributes; review the diff, eligibility, fallback and rollback revision. Save and submit. Do not use real credentials in configuration documents.
3. Reviewer independently checks the scope, revision, digest, consumer impact and rollout percentages. Set a future first stage and strictly increasing stage times and percentages. Approve and schedule only with a current authorization resolver and healthy worker.
4. Observe the publication timeline, stage state and application metrics after each stage. A blocked or failed stage is not a successful rollout. Halt further stages on errors or missing evidence. Do not assume client caches are immediately refreshed.
5. Certify an independently reviewed safe prior revision before relying on rollback. Restore as a draft for ordinary changes; revalidate and obtain independent review. Record the resulting revision and evidence.

##### Emergency response
- Confirm exact scope and current published revision; emergency disable requires both edit and review permissions. Halt future stages, confirm emergency publication, and disable the feature. Check the new immutable disabled revision and audit event.
- On provider failure, distinguish authoritative publication failure from client fallback. Never claim disable succeeded unless the service confirms it. Critical feature readers must use an explicit disabled fallback and fail-closed mode; force a refresh when possible, and account for the configured cache TTL.
- If the provider is unavailable, activate the independently operated ingress/service containment control, stop rollout and notify the incident owner. Inspect current state when restored; do not blindly retry an uncertain mutation. Never bypass permission, schema or revision fences.
- Emergency rollback requires a current published revision and an independently certified safe target; verify the resulting publication and stage halt. Re-enable only through a new reviewed release.
- Record incident ID, actor, timestamp, scope, old/new revision, provider result, affected consumers and recovery verification. Do not include secret values or raw provider errors.

##### Infrastructure operating notes
Governance is opt-in with SAPLINGS_CONSOLE_INFRASTRUCTURE_GOVERNANCE and SAPLINGS_CONSOLE_INFRASTRUCTURE_GOVERNANCE_TOKEN. The host supplies an HTTPS endpoint and exact target/workspace bindings. The broker is trusted to return resource, configuration, quota and dependency checks; only explicit true passes. Configure optional tofu per workspace with absolute binary/cwd/planDirectory and timeoutMs for local fixed-command execution. Use private, dedicated directories, initialized workspaces, restricted service credentials and a single writer. Otherwise the broker must implement the fixed tofu-plan/tofu-apply contract with immutable plan bytes, exclusive locking, exact digest, operation ID fencing and no automatic retries. Plan previews return counts only. A plan expires after 15 minutes. An uncertain result requires manual operator reconciliation; never remove locks or reset state until confirmed. Reference names and paths are metadata, not secret values. Do not place credentials in names or paths. Live cloud, Infisical and broker acceptance remain separate.


## Batch 34

<a id="batch-34-acceptance"></a>

### acceptance.md

Original path: `console/batches/batch-34/acceptance.md`.

#### Batch 34 — engineering increment
Base: 6879b4fb. All assigned acceptance areas have implementation or existing canonical coverage; no task is certified closed because tests are unexecuted. No CI workflow was inspected or modified.

- 042/043: verified receipt-to-outbox linkage, bounded sanitized attempt history, and independent exact-digest replay approval. Replay is opt-in only for explicitly configured idempotent durable event handlers; the original job is reused, completed/leased events are denied, and legacy unlinked receipts remain read-only.
- 044/045: provider signature rejection, concurrent duplicate reconciliation, and generic signed callback/approved replay regression cases.
- 047/050: existing canonical report schedule and workflow execution retained; existing API coverage remains unexecuted.
- 048/049/054: host-approved starter.report baseline, immutable version definitions with fixed input schema/registered step, exact scope-bound digest, independent approval inbox, revision fencing and pinned execution of approved versions.
- 051: durable, bounded single-step workflow attempt timeline with retry, completion, failure, lease expiry and duration.
- 057: existing Starter Chromium journey extended with schedule/reschedule/cancel, immediate generation and downloaded snapshot digest checks; local report handler registered.
- 052: owner-only cancellation before first claim and recovery of dead, lease-free starter report workflows.
- 053: regression fixture for persisted report step and stale acknowledgement during retry.
- 055: browser-side report scope, shape and SHA-256 verification before download.
- 056: scoped revision-fenced report destination settings, host-owned allowlisted references and canonical durable webhook delivery queue with stable idempotency and digest; snapshot-only by default. The timeline covers the one registered report step, not arbitrary multi-step workflows.

Run after workspace dependencies and packages are built:
`pnpm exec vitest run tests/console-batch-34.test.mjs tests/console-operations.test.mjs console/fixtures/batch-23-report.test.mjs`
No test execution evidence is claimed. Do not close canonical checklist rows until acceptance is reproduced.

Browser acceptance: build the console and Starter frontend/backend, then run `node templates/starter/frontend/test/starter-browser.mjs` using a local Playwright Chromium installation.

Webhook replay is deliberately disabled unless a trusted host configures both a webhook source in `webhookReplaySources` and an idempotent durable handler for `webhook.<source>`. Do not enable this for payment or arbitrary external handlers without independently verified idempotency.

Report delivery is snapshot-only by default. A trusted host may configure `services.worker.webhooks` and explicitly allow their names in `services.operations.reportDeliveryDestinations`. The console receives only `snapshot` or `webhook:<name>` references. Delivery jobs use stable provider idempotency keys; receivers must deduplicate them. No live webhook delivery is claimed.


## Batch 35

<a id="batch-35-acceptance"></a>

### ACCEPTANCE.md

Original path: `console/batch-35/ACCEPTANCE.md`.

#### Batch 35 engineering acceptance

Base: `6879b4fb366dfad1e34ceac45166f999d1cd0ced`. No CI investigation or workflow edits.

| Task | Evidence | Status |
| --- | --- | --- |
| IDP-12-069 | Bounded domain usage and freshness | Verification pending |
| IDP-12-074 | Hold UI and atomic audit | Verification pending |
| IDP-12-075 | Exact scoped retention preview and approval binding | Verification pending |
| IDP-12-076 | Independent/stale reviewer regressions | Verification pending |
| IDP-12-077 | Export manifest with sequence, digest chain | Verification pending |
| IDP-12-078 | Durable scoped checkpoints, stable replay, stale page denial, bounded cleanup helper and UI resume | Verification pending: stable start and continuation replay; live traversal is not a frozen snapshot and cleanup scheduling is host-owned |
| IDP-12-082 | 10,001 object traversal test | Verification pending |
| IDP-12-087 | SDK tenant directory, scoped pagination, portal controls | Verification pending |
| IDP-12-088 | Canonical invitation, durable provider effects, safe retry, local tenant/session revocation fence and mock acceptance tests | Verification pending; live idempotent provider configuration required |
| IDP-12-089 | Own subscription and plan projection | Verification pending |
| IDP-12-090 | Verified scope, server-derived quote, stale quote fence, durable pending-review request | Verification pending; no provider charge or automatic plan posting |
| IDP-12-091 | Own invoice and exact authorized stored PDF version | Verification pending; application must write authoritative invoice file reference |
| IDP-12-092 | Redacted metadata and revision-fenced integration toggle | Verification pending |
| IDP-12-093 | Own actor audit projection | Verification pending |
| IDP-12-094 | Canonical ticket assignment, assignee role check and revision fence | Verification pending |

##### Runtime binding

The console intentionally does not convert customer tokens into operator credentials. Embed via `createConsoleApp({customerRuntime: resolver, ...})` or set `SAPLINGS_CUSTOMER_RUNTIME_MODULE` to a deployment-owned absolute file URL exporting an async `resolveCustomerRuntime(session, token)`. The resolver must independently verify the application principal, tenant, current membership and permissions, and return the canonical application SDK and ActorContext. No resolver means HTTP 503. The fixture injects a deterministic resolver only for tests. Required permissions are customer:admin plus the individual canonical operation permission; invitation also requires roles:assign and role grants; invoice requires storage:read. Subscription changes are pending review, not a claimed completed charge. Invoice generation and payment execution belong to the host. Membership effects require an explicit idempotent provider on the runtime binding; the console persists pending/completed receipts, derives one-time invitation codes from a deployment-held 32-byte key, and fences the last membership immediately. The host must enforce the external provider contract and authoritative identity verification. Use persistent SDK store for deployment.

Tests authored but not executed; repository checkout unavailable in this session (network/DNS inaccessible). Checkpoints support explicit bounded cleanup, which must be scheduled by the host. Do not mark tasks Closed before independent verification. Cursor format invalidates old export cursors; exports are live keyset traversals, not immutable snapshots.

##### Membership effect deployment and recovery

Provide `membershipEffects: { invitationKey, deliver, revoke }` on the runtime binding. Keep the 32-byte key stable across replicas and restarts; use a secret manager. Never log invitation codes. Both provider methods must durably deduplicate operationId, including lost acknowledgements; delivery completion means provider acceptance, not inbox receipt. Missing adapter fails closed. Pending effects can be rediscovered after refresh in the actor-scoped, paginated membership-effects view and retried by their creator with the same effect ID using POST /customer-api/runtime/membership-effect-retry; no new invitation or external revocation is generated. Last-member revocation writes a tenant-scoped access deny marker, clears local roles, revokes local sessions and invalidates outstanding invitations for a known local user; other active memberships retain access. Privileged users are refused. Local reactivation requires explicit operator-reviewed restoration; generic invite acceptance does not remove the deny marker. External identities must also be fenced by the deployment resolver and provider. Mock provider exercises ambiguous acknowledgements; no claim of live delivery or external IdP revocation.

Tagged customer invitations accepted through the canonical Kingsman account flow atomically create an active tenant membership and consume the code; duplicate acceptance is denied, and role changes after issuance invalidate the invitation. External account hosts must use the same verified acceptance contract. Tests cover the local acceptance flow, provider lost acknowledgements, cross-tenant retry denial and session revocation. These tests have not been executed.


## Batch 36

<a id="batch-36-acceptance"></a>

### acceptance.md

Original path: `console/batches/batch-36/acceptance.md`.

#### Batch 36 acceptance record

Base: main at 6879b4fb366dfad1e34ceac45166f999d1cd0ced. Scope: 14 actionable engineering tasks plus one externally blocked staging acceptance task. This record describes committed implementation and planned acceptance checks, **not passing test results**.

| Task | Implementation and acceptance evidence to execute |
| --- | --- |
| IDP-12-095 | Scoped public/internal comments, idempotency and validation; SDK regression test |
| IDP-12-096 | Configured elapsed SLA and registered durable escalation marker; overdue, duplicate and terminal-state regression |
| IDP-12-097 | Customer-owned ticket status and public-only comments; HTTP and browser scope checks |
| IDP-12-098 | Process-local tenant presence counters; realtime hub regression |
| IDP-12-099 | Bounded disconnect reason counts; cross-tenant and repeated-close regression |
| IDP-12-100 | Scoped collaboration conflict telemetry and trusted host provider; stale-write and denial regression |
| IDP-12-101 | Session-only customer offline preference queue and health view |
| IDP-12-102 | Bounded ordinal replay trace and stable-key retry diagnostics |
| IDP-12-103 | Explicit revision conflict preview and compare-and-set resubmission |
| IDP-12-104 | Lost acknowledgement and conflict recovery console browser scenarios; IndexedDB ordered replay browser scenario |
| IDP-12-105 | Separate single-audience auth and cross-portal rejection tests |
| IDP-12-106 | Scoped team, billing-owner checks, foreign mutation/review denial and fixture-backed HTTP tests |
| IDP-12-107 | Customer preference, team/billing review and application ticket browser journey |
| IDP-12-108 | [SaaS operations runbook](#batch-36-saas-operations-runbook) |
| IDP-01-050 | **External blocked** — real staging environment required; runbook specifies acceptance evidence |

##### Reproduce

After normal workspace dependency installation and package builds, run:

```sh
pnpm exec vitest run tests/console-batch-36.test.mjs tests/console-customer-auth.test.mjs tests/console-operations.test.mjs
pnpm --filter @saplings/console build
node console/test/browser.mjs
node tests/offline-browser.mjs
```

Use an installed Playwright Chromium; set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH if the repository's local convention requires it.

##### Limitations / acceptance status

- Tests and workspace typecheck were not run in the editing environment: repository checkout could not resolve GitHub and workspace dependencies were unavailable. No CI pipelines were examined, edited or manually rerun.
- Realtime and collaboration diagnostics are process-local, not aggregated across replicas. Collaboration requires an explicit application diagnostic binding.
- Customer application records require the host to bind the canonical SDK account provider. Fixture host wiring is included. Billing and membership review requests do not change financial or membership state directly.
- Offline customer UI queue is session-only and limited to one preference change; durable IndexedDB replay is separately covered by a browser scenario. No offline payment or membership mutation.
- SLA escalation is a durable marker and audit event, manually queued by an authorized operator; no external notification is claimed.
- Exact single-audience tokens are required; providers issuing multi-audience tokens must issue dedicated tokens for each portal.
- Canonical checklist and generated HTML are unchanged pending verification. No acceptance item is claimed passed and no live staging evidence is fabricated.


<a id="batch-36-saas-operations-runbook"></a>

### SAAS_OPERATIONS_RUNBOOK.md

Original path: `console/batches/batch-36/SAAS_OPERATIONS_RUNBOOK.md`.

#### SaaS operations runbook — Batch 36

##### Purpose and scope

Operator response guide for the SaaS Operator Console and Customer Administration Portal. Never treat fixture data, draft configuration, a queued job or process-local counts as evidence of successful production operations. Confirm the project, tenant, environment, runtime target and signed-in role before making changes. Record incident ID, target, timestamps, authorized actor, resource IDs, observed state, action and result; redact secrets, tokens, payment details, document content and private notes. Use least privilege. If the target or evidence is ambiguous, stop and escalate to its owner.

##### Identity and tenant isolation

Customer and operator bearer tokens must carry distinct, single configured audiences. Multi-audience tokens are rejected. Host identity grants must map verified subjects to explicit tenants and roles; never construct them from browser-supplied scope. On 401, sign out and reauthenticate; on 403, verify the grant with the identity owner rather than bypassing policy. Revoke compromised tokens and investigate audit evidence.

Bind customer account access using the trusted server-side createSdkCustomerAccounts adapter and createConsoleApp customerAccounts option. Resolve the already-verified customer session to a canonical SDK principal and billing customer ID; the principal must belong to the same active tenant. Without a binding, application account endpoints return 503. Configure required service permissions explicitly and test cross-tenant, cross-owner and wrong-audience denials. Team and billing review requests are support requests, not automatic membership grants or financial changes.

##### Billing and webhooks

1. Inspect the selected tenant's payment/order/subscription state and provider evidence. Reconcile capture/refund by original provider IDs and the canonical verified provider operation. Do not recreate a payment on lost acknowledgement.
2. Compare amount, currency, order and tenant before recording a capture. Investigate a mismatch without changing state. Never expose provider secrets or card details.
3. For failed webhooks, inspect registered receipt IDs and provider signature evidence. Only use a supported, approved replay mechanism if present in the deployed release. Never replay an unverified event or a completed financial effect. Recheck provider state and deduplication evidence before retry.
4. Escalate unreconciled money movement to billing owner; attach redacted evidence and retain the original idempotency key.

##### Workflow jobs and storage

Inspect job ID, type, attempts, lease status and last error classification. Only retry a registered, explicitly allowed dead job via the supported operation; do not force release of an active lease or rerun completed effects. Confirm result and audit/outbox receipts. Check storage quotas, paginated inventory, legal holds and backup/export evidence. Never delete or restore across tenants; confirm the exact target and authorization before a destructive operation. Verify output checksum, scope, retention and audit record after an export or restore. Escalate unavailable provider bindings rather than substituting fixture results.

##### Support tickets and SLA

Open the scoped ticket details; use public replies for customer-visible information and internal notes only for authorized support staff. Keep comments within 2,000 characters and never paste secrets or sensitive data. Customer access is restricted to their own application tickets; internal notes are stored separately and are excluded from the public projection.

Starter SLA policy is elapsed wall-clock time since ticket creation (24 hours by default; configured limit 1 minute–30 days), not business hours or first-response SLA. Resolved/closed tickets are excluded. For an overdue ticket, authorized support staff may queue the registered support.escalate job. The worker rechecks tenant, original opening timestamp, terminal state and current policy in its effect transaction. Confirm the escalation timestamp and audit record; a queued job is not an escalation. This records a durable escalation marker, not an external pager/email notification. Route incidents requiring notification to the human on-call owner. Retry with the original job key; investigate dead jobs using supported controls only.

##### Realtime and collaboration diagnostics

Open the selected runtime's Realtime diagnostics view. Inspect aggregate active connections, distinct users, subscriptions, disconnect reasons and conflict counts. Counts are tenant/process scoped, bounded, volatile and reset on process restart; they are not cluster totals or durable SLIs. Compare timestamp and observation window. A missing collaboration diagnostic provider means unavailable, not zero. Bind the trusted collaboration service diagnostic callback in the application host for actual measurements. Investigate authorization failures and replay gaps before reconnecting; clients must resynchronize from canonical state. Do not inspect raw user/channel identifiers or document contents.

##### Offline sync and conflict recovery

The customer preference queue is intentionally session-only (one pending preference operation); it stores no credentials and is not durable across navigation/reload. Leave the page open until the operation is acknowledged. Review pending count, delivery attempts, acknowledgements, failures and bounded ordinal replay evidence. After network failure, retry the existing operation with the same idempotency key; never create a duplicate because the response was lost. A 409 opens a preview of canonical and queued values/revisions. Explicitly keep server value or apply the reviewed local value. The latter creates a new key against the reviewed revision after refreshing; a changed server state requires another review. No silent overwrite. Confirm saved revision and value. Discard/sign-out warnings are intentional; if an earlier response was lost, refresh to reconcile before submitting again. For unauthorized responses, reauthenticate and inspect canonical state.

##### Real staging golden-path acceptance (IDP-01-050)

External dependency: obtain an authorized real staging environment, deployed artifact, non-production credentials and approved test tenant. Do not run destructive operations against production. Record the actual staging URL (without tokens), release commit and artifact digest, deployment ID, project/tenant/environment, provider mode, timestamps and operator approval. Verify real authentication, runtime target connectivity and health, project/tenant provisioning, deployed application response, scoped operator and customer access, and at least one permitted SaaS operation with its audit evidence. Capture denial tests for foreign scope and wrong audience. Preserve redacted logs, request IDs, deployment and runtime evidence. Mark acceptance only after the real target is verified; mock fixtures, local browsers and CI alone cannot close this item.

##### Verification commands (after installing and building workspace packages)

Run targeted Vitest regression tests and the built console and offline browser scenarios listed in acceptance.md. Report observed results, not expected results. CI investigation is outside Batch 36.


## Batch 37

<a id="batch-37-acceptance"></a>

### ACCEPTANCE.md

Original path: `console/batch-37/ACCEPTANCE.md`.

#### Batch 37 engineering evidence — 2026-12-06

All 15 assigned P0 rows remain External blocked. Existing mock fixtures already cover the assignments; this branch adds a standalone live evidence policy and verifier, read-only GitHub artifact / actual binary / TLS collectors, incomplete policy and bundle generation, and signed-evidence regression tests. No provider credentials, deployment targets, actual artifact IDs, reviewed performance budgets or signed live receipts were supplied. No external mutation or production drill was attempted.

The exact committed policy blob e2ea54ce98f22135d8507e479aa34925fdf0cf3e was fetched and evaluated in a JavaScript isolate. All 35 valid source observations and 245 invalid variants (mock, cross-campaign, cross-tenant, future, stale, unexpected field, wrong measurement) behaved as expected. This is pure policy testing only. The Node cryptographic/file test suite was submitted but not executed: full GitHub checkout was unavailable due DNS resolution failure, and pnpm was unavailable. The Markdown and HTML embedded projection were checked for consistent row and history content. The 15 IDs retain their canonical status and the six external cases outside this batch are unchanged. No CI jobs inspected, rerun or modified.

See README.md for explicit operator collection steps, signing and review, and reproducible Node commands. The verifier trusts its operator-pinned keys; it cannot establish that a signer actually performed a live observation. Do not treat signed synthetic evidence as live certification. All non-read-only collection remains the responsibility of approved host operators, and existing product engineering gaps remain in the fixture manifest. No tracker closure, production readiness claim or automatic release approval is made.


<a id="batch-37-readme"></a>

### README.md

Original path: `console/batch-37/README.md`.

#### Batch 37 — live external acceptance

All 15 P0 tasks already have local simulation fixtures; the canonical status remains **External blocked** until real evidence is obtained and reviewed. This tool is an additional operator-run verifier, not a replacement for the root release gate, CI, provider-specific checks, or security review. It neither modifies the checklist nor provisions anything.

##### Run

Use Node 22+, from repository root. No workspace dependency installation is needed for this verifier.

    node --test console/ops/production-evidence/verify.test.mjs
    node console/ops/production-evidence/verify.mjs /private/policy.json /private/bundle.json /private/evidence

The verifier exits 1 for a missing/invalid/blocked case. Successful output is EVIDENCE_VALIDATED_REQUIRES_RELEASE_APPROVAL, never production certification. It validates signed claims and evidence-byte hashes; the operator must ensure source keys represent actual independent live collectors and the reviewer inspects the contents. Synthetic tests deliberately sign synthetic claims to test the contract only; never reuse their keys or receipts. Never generate private keys or evidence in the repository. Use dedicated identities and restricted storage.

##### Operator policy

Generate an intentionally incomplete starter policy and empty bundle outside the repository with the following commands (substitute the actual commit and unique campaign; use a private directory and umask 077):

    node console/ops/production-evidence/prepare.mjs policy OWNER/REPO COMMIT CAMPAIGN > /private/policy.json
    node console/ops/production-evidence/prepare.mjs bundle OWNER/REPO COMMIT CAMPAIGN > /private/bundle.json

Null values must be supplied by the operator; no live receipt or trusted key is generated. The exact expected fields and sources for each case are in policy.mjs. The policy has schema saplings-batch37-policy-v1, repository (owner/name), commit (40 lowercase hex), campaign (unique ID), maxAgeMs (60 seconds to 7 days), and tasks (all 15 IDs). Each task contains:

- scope: repository, commit, environment (staging/production), environmentId (actual provisioned environment identity), project, tenant (dedicated synthetic validation tenant), campaign. Use actual production observation for production-only rows. Never run destructive production probes from this utility.
- expected: exact keys referenced by $, > and < rules in policy.mjs. $ means equality; > and < are inclusive integer limits. @ denotes a scope field. Values must be set by the service owner before collection; no permissive defaults. Digests are sha256: plus 64 lowercase hex. Error rate is basis points. Recovery/RPO/latency/duration use milliseconds.
- sources: map of required source names to independently provisioned Ed25519 SPKI public PEM keys. reviewer: separate pinned Ed25519 public PEM. No repeated keys within one case.

##### Bundle and signing contract

Bundle schema saplings-batch37-bundle-v1, cases array. Each case has taskId, observations, review. Each observation is an object {payload,signature}; payload has exactly schema (saplings-batch37-observation-v1), mode (live), taskId, source, scope, observedAt (UTC ISO timestamp with milliseconds), measurement (exact keys from policy.mjs), artifactSha256. The signature is unpadded base64url Ed25519 over UTF-8 JSON.stringify(payload), preserving key order. Use a pinned source key; do not reserialize between signing and bundling. Store source evidence bytes as <64 hex digest>.evidence in the private evidence directory. Different sources must have different evidence digests. For artifact observations the evidence bytes must be the exact artifact; for backup destination the bytes must be the actual encrypted backup. Each file is bounded to 256 MiB and symlinks are rejected. Keep artifacts free of credentials, tokens, user records and raw secret values. Encrypted backup material must remain in the restricted recovery environment.

Each review has {payload,signature}. Review payload contains exactly schema (saplings-batch37-review-v1), taskId, scope, reviewedAt, observations (source -> sha256 of UTF-8 JSON.stringify(observation payload)), policyDigest (sha256 of UTF-8 JSON.stringify(the exact task policy including pinned keys and thresholds)), decision (accepted). Reviewer signs only after inspecting original evidence and matching hashes, and must have a key distinct from each collector. Signatures bind a campaign and review binds the exact task policy, not a global replay database; use a new operator-pinned campaign for each acceptance run. Revoked keys must be removed from the trusted policy before evaluation.

##### Read-only collectors included

    node console/ops/production-evidence/probes.mjs github OWNER/REPO COMMIT ARTIFACT_ID SHA256_DIGEST
    node console/ops/production-evidence/probes.mjs artifact /private/downloaded-artifact.zip
    node console/ops/production-evidence/probes.mjs tls staging.example.com

Inject SAPLINGS_ACCEPTANCE_GITHUB_TOKEN through the operator secret manager. It needs read-only repository/artifact permissions; do not put it in arguments or logs. The GitHub probe requires exact authenticated repository, commit and nonexpired artifact digest; fork-associated artifact records are rejected. It does not fetch job logs or modify workflows. Independently download the selected artifact through an approved channel, hash the actual bytes, and retain metadata and bytes separately. The TLS probe checks certificate trust, hostname, protocol and remaining validity against the default trust store; ingress proxy/cookie/CSRF acceptance is separate. These commands emit unsigned measurements, never trusted live receipts.

##### External execution matrix

| Task | Actual collection and owner-controlled prerequisite |
| --- | --- |
| IDP-02-049 | Repository owner selects exact artifact ID/commit/digest; authenticated API plus independent downloaded bytes. |
| IDP-03-051 | Staging operator provisions disposable tenant through existing Console runtime; identity, gateway and database administrators independently verify tenant records, uniqueness and access. |
| IDP-03-052 | Test suspension in approved disposable tenant; identity verifies existing access and refresh denial, gateway denies protected requests, application denies provider calls, unrelated tenant remains healthy. Restore through normal governance. |
| IDP-04-051 | Enterprise IdP admin supplies trusted issuer/JWKS and test account; execute real PKCE, nonce, refresh replay, signing-key rotation and provider logout; browser owner verifies revoked session. |
| IDP-05-053 | Staging ingress owner supplies DNS/certificate and proxy boundary; use TLS probe, approved browser/ingress tests for secure cookies, CSRF, spoofed headers and backend isolation. |
| IDP-05-054 | DBA and incident commander approve a production failover drill or provide evidence of a real production recovery. Do not trigger production failover with this tool. Independent app observer measures recovery, integrity, duplicate writes and acknowledged writes lost. |
| IDP-05-055 | Backup owner retrieves encrypted artifact from real separate destination, then independent recovery operator uses console/ops/backup.mjs validate/recover on isolated encrypted volume; record RTO/RPO, integrity and authorization check. See console/batch-20/DISASTER_RECOVERY.md. |
| IDP-07-050 | Generated app owner emits a unique synthetic event; analytics owner verifies scope, persistence and no duplicate. |
| IDP-08-049 | Staging app owner consumes exact config revision/digest; check included/excluded cohorts and emergency disable. |
| IDP-09-049 | AWS staging operator uses existing host-bound deployment workflow; independent cloud and Kubernetes observers verify exact account/region/resource, immutable image, readiness and app health. |
| IDP-09-050 | Infisical admin rotates a disposable credential under approved change; verify distinct provider versions, current controller generation, application reconciliation and old credential denial; never export values. |
| IDP-09-051 | Production telemetry owner correlates the same approved synthetic request across real metrics, logs and traces with tenant scope and redaction checks. |
| IDP-10-053 | Release/security owner verifies actual signed build provenance against trusted issuer, builder, commit and artifact subject using approved attestation tooling; independently hash exact binary. A fixture signature or scorecard signature alone is not build provenance. |
| IDP-10-054 | Staging owner explicitly approves bounded load profile, thresholds and authorized security test; independent security reviewer records zero unresolved high/critical issues and isolation/rate-limit assertions. Do not aim load at production. |
| IDP-11-049 | Integration owner selects adapter and real sandbox account; verify credentials via actual provider, successful operation, negative/failure handling, scope denial and independent receipt/cleanup. Never include credentials in the evidence. |

The test fixtures and all remaining code gaps are tracked in console/fixtures/external-acceptance.json. This verifier adds no direct mutation provider for the 15 tasks; collection for all sources other than the three read-only probes must be supplied by approved host operators. No status changes from mock evidence.


## Batch 44

<a id="batch-44-acceptance"></a>

### ACCEPTANCE.md

Original path: `console/batch-44/ACCEPTANCE.md`.

#### Batch 44 — follow-up acceptance audit

The canonical tracker records historical closure; it does not certify the current branch. This note records a separate assessment. No workflows were edited or debugged.

##### Changes and local checks

- IDP-11-003: binding map and required values must have the correct runtime types; reference-only syntax retained. 13 isolated Node checks passed against adapter-plan.ts (blob c1db01652ec7bcd0be4592ad70ecb4d8713156c1).
- IDP-10-009: request must specify exact run, commit and attempt; attempt endpoint and job SHA checked; inconsistent inventories and foreign artifact metadata rejected. 14 isolated mock-HTTP checks passed against github-evidence.ts (blob 6edd3c9922ff924d105fc37cc2d80f8e80c4de7f). Run-scoped artifacts remain explicitly unverified for attempt provenance; full closure requires authenticated attempt-specific artifact proof, not merely matching an archive digest.
- IDP-10-010: 12 isolated parser checks passed against quality-contracts evidence.ts (blob 1c8a88c96dbf340a7bc8b7d6cc8343d68d9a2f87), including UTF-8 byte bounds and invalid manifest rows.
- IDP-12-002 / IDP-12-003: 16 isolated SDK checks passed against BillingService (blob f17973d4458a9be18d681e2d6c2cf83254e353f5) and InMemoryStore (blob 1845c8944e5247cd62243b59e57d048ffa0dd448), with fixture authorization, audit and runtime primitives. Includes 180 interleaved records across four pages, quota-only rows, overage, tenant separation, legacy revision zero, concurrent writes and stale revision rejection. This is not durable-provider or API/browser integration evidence.

55 local checks passed. Source blobs were hash-matched before execution. The monorepo Vitest, TypeScript build and browser suites were not executed: the local runner cannot resolve github.com and pnpm is absent.

##### Remaining acceptance

| Task | Status | Required evidence |
| --- | --- | --- |
| IDP-10-003 | Verification pending | Browser identity suite |
| IDP-10-004 | Verification pending | Generated application suite |
| IDP-10-005 | Verification pending | Mock payment recovery suite |
| IDP-10-006 | Verification pending | Offline recovery suite |
| IDP-10-007 | Verification pending | Platform policy suite |
| IDP-10-008 | Verification pending | Local concurrency benchmark |
| IDP-10-009 | Partial | Authenticated artifact-attempt provenance |
| IDP-10-010 | Isolated parser verified | Full repository regression suite still unexecuted |
| IDP-10-051 | Narrow tracker check verified previously | Canonical Markdown and HTML match; batch snapshots may differ |
| IDP-11-002 | Verification pending | Canonical adapter catalog and browser rendering |
| IDP-11-003 | Isolated validation verified | Full repository regression suite still unexecuted |
| IDP-11-004 | Narrow export contract verified | Browser download acceptance still unexecuted |
| IDP-12-001 | Verification pending | Registry-driven API authorization |
| IDP-12-002 | SDK fixture verified | Durable provider and API/UI integration |
| IDP-12-003 | SDK fixture verified | Durable provider and API/UI integration |

##### Reproduction on a checkout with dependencies

Run the existing build prerequisites, then:

```sh
pnpm exec vitest run --config vitest.config.mts tests/console-github-evidence.test.mjs tests/console-evidence-manifest.test.mjs tests/console-quality-evidence.test.mjs tests/console-developer-tools.test.mjs tests/console-catalog.test.mjs tests/console-operations.test.mjs
node scripts/console-browser-acceptance.mjs
pnpm run test:load:local
node docs/generate-console-idp-checklist.mjs --check
```

Entitlement mutation now requires expectedRevision (null for absence, 0 for legacy explicit rows); old boolean-state requests must be migrated. Evidence requests now require the explicit attempt query parameter. Neither API change was exercised against the full application in the isolated runner.


## Batch 45

<a id="batch-45-acceptance"></a>

### ACCEPTANCE.md

Original path: `console/batch-45/ACCEPTANCE.md`.

#### Batch 45 acceptance reverification

Baseline main commit: `6879b4fb366dfad1e34ceac45166f999d1cd0ced`.
Quota correction: `37a2ae675b4468ab62156bc9c3c939a0cd409cae`.
Tracker: [Batch 45](../../../docs/CONSOLE_IDP_ENGINEERING_BATCHES.md#batch-45).

The tracker already classified eight tasks as historical closed/reference. This review inspected the actual implementation and existing test assertions. Seven items have source and regression evidence on main; one required a correction on this branch. Tests were not executed in this review (the local environment could not clone the repository). This is implementation evidence, not a passing test report.

| Task | Source and acceptance evidence | Regression evidence | Disposition |
| --- | --- | --- | --- |
| IDP-12-004 | [Billing service](../../../packages/sdk/src/billing/billing.ts), [operator route](../templates/starter/backend/src/services/operations-routes.ts), [quota editor](../src/web/services/QuotaEditor.tsx). Previously compared only limits; now increments revisions transactionally on quota writes, exposes revision in inventory, and requires the expected revision on console mutation. Legacy records without revision read as zero. | [Console operations](../../../tests/console-operations.test.mjs): ordinary stale edits, ABA stale edits, revision inventory, permission denial, missing revision rejection. | Correction committed; execution pending |
| IDP-12-037 | [Webhook ingestion](../../../packages/sdk/src/platform/operations.ts) verifies signatures and signed tenant before transactional receipt insertion; [management inventory](../../../packages/sdk/src/platform/management-inventory.ts) projects only id, source and receivedAt from tenant-scoped receipts. | [Console operations](../../../tests/console-operations.test.mjs): metadata projection, foreign tenant denial, payload redaction. | Existing code confirmed |
| IDP-12-058 | [S3 adapter](../../../packages/adapters/src/aws/index.ts) uses tenant-prefixed MaxKeys and StartAfter; [storage SDK](../../../packages/sdk/src/storage/storage.ts) validates bounds and actor/tenant/prefix-bound opaque cursors. | [Provider adapters](../../../tests/provider-adapters.test.mjs): single bounded request and 10,050 objects per domain; [console operations](../../../tests/console-operations.test.mjs): cursor scope. | Existing code confirmed |
| IDP-12-059 | [Management inventory](../../../packages/sdk/src/platform/management-inventory.ts), [operator routes](../templates/starter/backend/src/services/operations-routes.ts), [console proxy](../src/server/routes/services.ts), [operator UI](../src/web/services/Operations.tsx): allowlisted domains all/documents/reports/attachments/exports, scoped prefixes, cursor reset on domain change. | [Console operations](../../../tests/console-operations.test.mjs): documents/reports filtering, invalid domain rejection and prefix-bound cursor checks. | Existing code confirmed |
| IDP-12-060 | [Management domain export](../../../packages/sdk/src/platform/management-inventory.ts), [operator routes](../templates/starter/backend/src/services/operations-routes.ts), [operator UI](../src/web/services/Operations.tsx): up to 100 records per page, authorization, fixed metadata projection, actor/tenant/collection-bound encrypted cursor, digest and independent downloads. | [Console operations](../../../tests/console-operations.test.mjs): 10,050 records per domain across projects and teams, redaction, cross-actor and cross-collection cursor rejection. | Existing code confirmed |
| IDP-12-084 | [Customer routes](../src/server/routes/customer.ts), [auth middleware](../src/server/middleware/customer-auth.ts), [host configuration](../src/server/index.ts): separate authentication, audience validation, explicit membership and distinct operator audience. | [Customer boundary](../../../tests/console-customer-boundary.test.mjs), [customer auth](../../../tests/console-customer-auth.test.mjs), [browser scenarios](test/browser.mjs): reject operator tokens and inactive/wrong-audience credentials. | Existing code confirmed |
| IDP-12-085 | [Customer service](../src/server/customer-service.ts) compares revision inside a tenant-scoped SQLite transaction and increments on success; [customer routes](../src/server/routes/customer.ts) validate revisions and idempotency keys. | [Customer self-service](../../../tests/console-customer-self-service.test.mjs): stale edits, replay, tenant isolation. | Existing code confirmed |
| IDP-12-086 | [Customer service](../src/server/customer-service.ts) creates and withdraws scoped requests with transactional idempotency and audit, rejects cross-tenant withdrawal, caps open requests. | [Customer self-service](../../../tests/console-customer-self-service.test.mjs) and [browser scenarios](test/browser.mjs): replay, cross-tenant denial, create/withdraw, pagination and open-request quota. | Existing code confirmed |

##### Compatibility and validation

The console quota write endpoint requires both `expected` and `expectedRevision` (both null to create). The public SDK's optional revision argument preserves existing callers; strict revision fencing is mandatory in the console endpoint. The UI exposes revision in inventory and requires it for edits.

No CI workflows were inspected, changed, rerun or troubleshot. No production provider or identity service was contacted. The existing tracker was not changed because all eight rows already say Closed; the branch correction requires normal review and targeted regression execution before declaring runtime acceptance.

Suggested targeted test files: `tests/console-operations.test.mjs`, `tests/provider-adapters.test.mjs`, `tests/console-customer-boundary.test.mjs`, `tests/console-customer-auth.test.mjs`, `tests/console-customer-self-service.test.mjs`. The browser scenarios in `console/test/browser.mjs` are additional acceptance evidence.

