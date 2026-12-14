# Delivery host runbook

This is a greenfield opt-in deployment; do not run the historical standalone Flow and Altair APIs as the Podium control plane. The new processes share canonical scoped journals and require reviewed host configuration. They are not started by the Podium API.

## Process entry points

| Process | Command | Trusted operator module |
| --- | --- | --- |
| Control plane | pnpm --filter @saplings/console start | Existing Podium configuration |
| Delivery worker | pnpm --filter @saplings/console start:delivery-worker | SAPLINGS_DELIVERY_WORKER_MODULE; exports createDeliveryWorker |
| Static origin | pnpm --filter @saplings/console start:website-origin | SAPLINGS_WEBSITE_ORIGIN_MODULE; exports createOriginConfiguration |
| GitHub webhook | pnpm --filter @saplings/console start:github-webhook | SAPLINGS_GITHUB_WEBHOOK_MODULE; exports createWebhookConfiguration |

Build first using the frozen workspace install and normal build commands. All module paths are absolute and trusted administrator code, not browser parameters. Use isolated OS identities and credentials per process. Runtime worker configuration must explicitly select the same canonical database as the control plane. Full PostgreSQL control-plane cutover remains incomplete.

## S3-backed origin example

Use the checked-in `tools/delivery/s3-origin.example.mjs` with a built checkout, a read-only SQLite handle to the canonical Podium database, a dedicated S3 role with GetObject limited to the required artifact prefixes, and a reviewed bucket. The worker is separately responsible for writing artifacts. Configure:

- SAPLINGS_WEBSITE_ORIGIN_MODULE: absolute path to the example module
- SAPLINGS_DELIVERY_SQLITE_FILE: absolute canonical database path
- AWS_REGION and SAPLINGS_DELIVERY_ARTIFACT_BUCKET: host-selected AWS region and private bucket
- SAPLINGS_DELIVERY_ORIGIN_BINDINGS: JSON array of {host,scope:{projectId,tenantId,environment}} records
- SAPLINGS_WEBSITE_ORIGIN_PORT: loopback port, default 4180

The origin binds loopback only. Use a separate registrable customer-content domain, no control-plane cookies, a trusted TLS proxy with exact Host forwarding, independent origin/tenant authorization and ingress rate limits. Do not expose the loopback origin directly. CDN must not cache mutable selection responses; the dedicated prebound AWS domain workflow described below is implemented, but initial infrastructure provisioning and live qualification remain pending. Host binding must be explicitly authorized and domain ownership reviewed.

Prepare a release with the website worker, verify the stored manifest, and select the release with an independent operator using the current target revision. The origin reads the latest selection for every request. Roll back by selecting an older verified non-preview release. No destructive artifact deletion is performed. Existing responses in flight may finish with the prior release; subsequent requests use the new selection.

## Worker and webhook configuration

Provide a host module returning the documented DeliveryWorkerConfiguration, with explicit scope/domain provider bindings, canonical repository, storage, authorization, provider-specific exclusive dispatch guard, and close function. Use runtimeDriverRouter for multiple configured kinds. No default cloud write permissions are granted.

For GitHub webhook configuration return bindings (id, secret, source), an async current authorization function, and canonical WebsiteStore.request or PostgreSQL equivalent. Configure the GitHub App push event to the reviewed ingress path /github/<binding-id>. Request bodies are bounded, signature checked and replay-safe; approval remains independent. Bind loopback port 4181 by default. Proxy must preserve raw request bytes. Apply ingress rate limits and credential rotation outside the listener.

The offline framework runner requires a reviewed digest-pinned rootless Podman image, immutable checkout, package-lock.json and preloaded /opt/npm-cache; it disables install scripts and network. Use dedicated VM/runner identity, quota-limited scratch volumes, image scanning and no credentials in source or build images. It does not provision the offline cache or claim a qualified sandbox.

## Qualification and pending work

Run the manual CI podium_delivery job and the dedicated disposable PostgreSQL contracts. Then exercise the actual S3 origin, GitHub App, Podman image, EKS and CloudNativePG on disposable resources; record exact commit, environment, results and cleanup. Verify denied cross-tenant access and stale revisions.

Development implemented is not equivalent to build/test passed or production qualified. The following still require code: coordinated legacy runtime/auth/SDK consolidation, live cloud routing/TLS/CDN automation, preview lifecycle cleanup, registry/container build/signing and ECS, mobile store/OTA, remaining database engines and backup/recovery, durable notifications, browser acceptance and production security gates. External credentials alone will not close these items.

## Preview and AWS host additions

Use preview origin binding {host,scope,preview,previewSuffix}, with host generated by previewHostname over JSON.stringify([projectId,tenantId,environment]). Only nonproduction bindings are accepted. Select a prepared release with the preview's current revision; retirement is terminal, idempotent, removes serving selection and fences outstanding jobs, without deleting retained artifacts. GitHub close/reopen event automation and wildcard DNS/TLS remain incomplete.

The AWS website provider accepts dedicated prebound CloudFront distributions and public hosted zones, a trusted absolute AWS CLI binary, current authorization/ownership and durable dispatch guard. It checks account and exact HTTPS configuration, can request ACM DNS certificates and create an alias only where no conflicting record exists, and submits idempotent CDN invalidation. It does not create distributions; the reviewed host workflow can create ACM validation CNAMEs without overwriting conflicting records. The native PostgreSQL probe requires scoped CA and password resolution, network access to the bound CNPG RW service, and explicit monitoring grants. Never place credentials in the browser or repository.

## Framework checkout and preview retirement

Configure a GitHub source binding with framework static, vite or astro, exact repository/installation and root/output. createGithubWebsiteRunner composes the existing read-only GitHub App source adapter with the offline framework executor. Supports bounded regular files, an npm package-lock.json, a dedicated prewarmed cache and a pinned Podman image; not a general monorepo package manager or arbitrary shell service. Public environment variables must have VITE_PUBLIC_ or PUBLIC_ prefixes respectively; they may be visible to site visitors. Never pass secrets into static builds. Optional webhook configuration retire(scope,preview,repository) must call the corresponding canonical repository retirement method; subscribe to pull_request events to retire merged PRs. Closed-unmerged events do not retire permanently. Build stage records are available in the release timeline, but raw stdout/stderr are not retained.

## Shared client, outbox and AWS qualification

Use `@saplings/types/delivery` and `@saplings/sdk/delivery` for integrated delivery contracts and client paths. The standalone API fixtures are retired; the canonical Podium application and independent worker entry points are the only runtime. Configure outbox relay only with an explicitly authorized host handler and matching repository; delivery is at least once, so consumers must deduplicate by event ID.

Run `pnpm --filter @saplings/console run:website-aws` with `SAPLINGS_WEBSITE_AWS_MODULE` pointing to an absolute reviewed module exporting `createWebsiteAwsConfiguration`. Supply explicit scope/domain/account/zone/distribution bindings, trusted AWS CLI binary, authorization and ownership callbacks, canonical SQLite or PostgreSQL AWS journal, and reviewed operation list. Dedicated distribution configuration additionally binds origin domain, origin ID, cache policy and origin request policy. Configure a TLS origin on port 443 with TLSv1.2, no origin path, no edge caching, and only viewer Host forwarding; the origin must have valid TLS for the forwarded hostname. Use the same operation ID for subsequent observations; an unknown/claimed dispatch requires operator reconciliation, not a new ID to bypass the journal. The workflow does not provision the initial distribution, origin, policies or hosted zone. Do not route production traffic until qualification succeeds.

Run `pnpm --filter @saplings/console qualify:website-health` with `SAPLINGS_WEBSITE_HEALTH_MODULE` exporting `createHealthConfiguration` and approved scoped bindings. Verify returned status, release identity and manifest bytes. Actual AWS, PostgreSQL, browser and Podman qualification still require a suitable environment.

## Scoped S3 worker and mock qualification

Use `tools/delivery/s3-worker.example.mjs` as a reviewed, opt-in worker configuration on the canonical SQLite database with a dedicated write-scoped role. Set SAPLINGS_DELIVERY_SQLITE_FILE, SAPLINGS_GITHUB_APP_KEY_FILE (private file permissions), SAPLINGS_GITHUB_APP_ID, SAPLINGS_WEBSITE_SOURCE_BINDINGS, SAPLINGS_PODMAN_BINARY, SAPLINGS_WEBSITE_BUILD_IMAGE, AWS_REGION, SAPLINGS_DELIVERY_ARTIFACT_BUCKET and optional SAPLINGS_DELIVERY_KMS_KEY_ID. Use the separate read-only S3 origin example. Configure IAM for exact scope namespaces and provision bucket/KMS and runner outside the API. Use a digest-pinned image with GNU-compatible USTAR tar and prewarmed npm cache. Build output stays in container tmpfs and is returned as a bounded archive. Registry-only npm v2/v3 locks with SHA-512 integrity are supported; private registry and workspace/git/file dependencies are not supported by this profile.

After a frozen workspace install and build, run `pnpm --filter @saplings/console test:website-mock` and `pnpm --filter @saplings/console test:delivery-qualification` in an isolated checkout. Mock lifecycle uses SDK in-memory storage and simulated GitHub transport; direct S3 adapter mock exercises the native command boundary without AWS credentials. Run disposable PostgreSQL contracts and real provider qualification separately. Do not use mock fixtures as live worker bindings.


## Altair health and delivery notification host composition

Set `SAPLINGS_DELIVERY_POSTGRES_HEALTH_MODULE` to an absolute trusted module path. Export `createPostgresDeliveryHealth()` returning the function from `createPostgresHealthReader({bindings,runner,authorize,nativeProbe})`. Use reviewed exact scope/context/namespace UID bindings and the existing `postgresNativeProbe` helper; enforce native read-only identity and TLS, bounded command execution, no browser credentials. The API only reads successful PostgreSQL journal operations; no host means unavailable. Inspect the selected database's operation details in Altair and choose Check health. No primary hostname or credential is exposed.

For notifications, configure `createNotificationWorkerOutbox({store,outbox,runtime,websites,bindings,resolve,authorize})` as the existing worker `outbox` configuration. The helper verifies the event against the canonical release/operation history and resolves the immutable requester through the host identity mapping before the existing SDK inbox relay writes. Use a canonical transactional SDK store (not InMemoryStore in production), map each scope to an exclusive inbox tenant, resolve a stable recipient for each durable event and recheck membership before send. Replays deduplicate by scope/event and changed recipient mappings conflict rather than deliver twice; unknown runtime outcomes request independent reconciliation. Only terminal messages are sent. Do not configure the relay for a scope until the real inbox and membership resolver are qualified.


## Independent delivery worker lanes and PostgreSQL reconciliation

The worker host now runs a maximum of four separate single-flight lanes (Flow, Altair, websites, outbox), each with its own round-robin poll. Keep the same durable database and provider fencing; shutdown aborts then waits for all active ticks. A provider ignoring abort must be isolated by the operator and must not be redispatched on unknown outcomes.

When the existing trusted PostgreSQL health module is configured, an independent authorized operator can select Reconcile provider outcome on an unknown PostgreSQL create operation. This is a read-only native observation followed by the canonical journal compare-and-set. Missing, degraded, timed-out or unconfigured observation leaves the operation unknown. Other provider operations remain outside this profile.


Use `provisionerBindings` and `verifyProvisionerNamespace` for all future Altair operator adapters. The scope-specific Kubernetes namespace UID must be pinned by the host. The PostgreSQL reconciliation profile requires exact configured storage and tier plus native TLS/writable/replication readiness; mismatched storage never settles an unknown create.


Runtime admission applies conservative capacity reservations within the authoritative transaction. Caps are scope-local; do not infer actual usage or release successful/unknown resource reservations until qualified lifecycle reclamation is implemented. Review these defaults before production onboarding.


### MongoDBCommunity host profile

Register `createMongoProvisioner` under `database:mongodb` in `runtimeDriverRouter`. Use a reviewed version of MongoDB Controllers for Kubernetes, encrypted storage class, namespace-bound TLS certificate and CA ConfigMap, dedicated SCRAM password reference per resource, and a driver factory with mandatory verified TLS (hostname validation, no insecure flags), scope-bound credentials and bounded command timeouts. `qualify` must independently check isolation and operator compatibility. The adapter performs no default cluster access and does not issue credentials. Confirm server dry-run, actual PVCs (data and log volumes), CNI and native connectivity in a disposable environment before enabling a live host.


### Provider reconciliation registry

Set `SAPLINGS_DELIVERY_RECONCILIATION_MODULE` only to an operator-reviewed absolute local module exporting `createDeliveryReconciliationProfiles()`. It returns an allowlisted map of provider keys to independent authorize/observe handlers. Register restart-safe read-only MongoDB create or PostgreSQL resize observers using `readOnlyDriverProfile(driver, independentOperatorAuthorize)`. An unsuccessful probe remains unknown; only a trusted definitive no-side-effect observer may return verified-no-write. No driver execution is invoked by the API. Missing profiles return unavailable; protect provider bindings and credentials outside browser input.


CNPG expansion now requires bound PG_DATA PVCs owned by the exact cluster UID, with capacity at least the requested size and no active filesystem expansion condition. The host native connectivity gate remains required. Grant read-only scoped PVC list access; do not grant arbitrary PVC mutation. Separate WAL/tablespace profiles are not supported by this resize driver.


### Container build and registry host

Use `pnpm --filter @saplings/console run:container-build` with `SAPLINGS_CONTAINER_BUILD_MODULE` pointing to a reviewed absolute local module exporting `createContainerBuildConfiguration()`. It returns {host,requests,close}; each request binds scope, UUID build ID, repository, commit and Containerfile path. Use `createOfflineContainerBuilder` on a dedicated disposable rootless worker with approved preloaded bases, no credentials, isolated storage/egress and a verified checkout. Use `createSkopeoRegistry` only on the separate trusted publication host, after immutable archive transfer, with a protected auth file and dedicated immutable-tag registry repository. Implement the durable dispatch and immutable receipt store in the host; unknown publication must not be replayed automatically. Wrap the ECS/EKS driver with `withSignedContainerImages` and resolve receipts from that trusted store. Review the supported restrictive Containerfile profile, test the real sandbox and qualify registry permissions before enabling. Do not pass host paths, signing keys or registry authentication through browser input.


### Fixed-replica container deployment profiles

Register `createContainerDeliveryDriver({ecs,eks,images})` for the `container:ecs` and/or `container:eks` keys of the delivery worker router. Both profiles use signed receipt resolution and immutable digest read-back. ECS requires a dedicated private Fargate service already configured with the exact Service Connect namespace, DNS alias, private subnets/security groups, resource ownership tag, and reviewed execution role. The runtime image must contain curl for the configured health check and run as UID 1001. Use the existing `awsWebsiteRunner` bounded CLI transport or another reviewed AWS runner. EKS requires a dedicated pinned namespace; its profile creates new resources only and will not overwrite an existing different operation. Both hosts must enforce independent scope/network/registry qualification and durable dispatch fencing and provide a bounded native HTTP probe from the correct private network. No public IPs, automatic retries, autoscaling, traffic promotion or live service creation by default. Real EKS API compatibility, AWS Service Connect configuration, provider IAM and rollback qualification must be verified in a disposable environment.


For the active SQLite host, instantiate `SqliteContainerImageJournal` on the authoritative tenant database and call `journaledImageBuildHost(baseHost,journal)`. Use the returned `host` in the image build pipeline and `images` in `createContainerDeliveryDriver`. Never point this at a second fallback database. The journal refuses duplicate claims and does not automatically replay a write, including a process crash after registry push. A submitted-but-unverified receipt requires separate operator reconciliation; PostgreSQL deployment needs an equivalent repository before use. Configure immutable tags and dedicated registry permissions independently.


Registry publication checks the exact build tag as well as the digest-addressed manifest. A tag mismatch is an uncertain operation; do not retry or overwrite it. Registry-side tag immutability and exclusive repository authorization remain mandatory.


## Provider observation and diagnostic UI

The canonical `createConsoleApp` accepts optional trusted `deliveryObservation(scope, domain, signal)` and `deliveryDiagnostics(scope, operation, signal)` callbacks. Provide read-only, scope-bound host adapters that independently verify provider identity and authorization. The observation envelope returns scope, domain, mode (live or fixture), observedAt (epoch milliseconds) and at most 100 resources with operationId, kind, state and optional numeric cpuPercent/memoryMiB/storageGiB. Every resource must match a successful scoped operation. The diagnostics envelope returns scope, operationId, revision, mode, observedAt and at most 200 increasing sequence/at/code records using the shared deliveryDiagnosticCodes enum. No raw logs, credentials, URLs, arbitrary provider errors or payloads cross this boundary. Both adapters must honor abort; expired/invalid data appears unknown. Fixture mode is accepted only in development/test. No provider is configured by default. See provider-observation.test.mjs, provider-diagnostics.test.mjs and ux-browser.mjs for synthetic contract examples. Provider readers require separate native qualification.

Dashboard outbox counters aggregate both domains for the exact selected project, tenant and environment. They expose processing states only, not messages or recipient identities. Handler acknowledgement is not inbox delivery/read evidence.
