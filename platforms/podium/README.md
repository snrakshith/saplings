# Saplings Developer Console

For source layout, domain ownership and the compatibility policy, see [Console source structure](docs/STRUCTURE.md) and [canonical layout closure](docs/LAYOUT-CLOSURE.md).

Batch acceptance records, historical integration patches and handoff runbooks are consolidated in [BATCHES.md](docs/BATCHES.md). The application template library is maintained in [templates/](templates/README.md). Executable template governance and production evidence tooling live in `shared/templates/` and `tools/acceptance/production-evidence/` respectively. The standalone native storage broker lives in `runtime/storage/`.

The console guides onboarding for applications that embed [Kingsman](../../packages/kingsman/README.md) for identity and [Harbor](../../packages/harbor/README.md) for ingress. Each project can hold multiple tenant drafts. A draft pairs native realm and gateway documents and is saved locally with a revision number.

## Shared package integrations

Podium consumes the workspace packages directly: `@saplings/murphi-ui` for web controls, `@saplings/uikit` subpaths for hooks, state, forms, validation and client services, and `@saplings/sdk` subpaths for SaaS domains such as collaboration and offline queues. The developer playground uses `@saplings/ai` and `@saplings/utils/search` via their public package exports. Native components remain in `@saplings/murph-appui` for native applications; Podium does not need a React Native runtime. The browser fixtures use synthetic data, never live provider credentials.

## Run the console

Use the repository's [Node version](../../.node-version) and pnpm 10.

```bash
pnpm install --frozen-lockfile
pnpm run build
pnpm run build:murphi-ui
pnpm run build:console
pnpm run start:console
```

Open `http://127.0.0.1:4178` and enter the access token printed in the server terminal. The browser keeps the token in memory until you lock or reload the console. The SQLite database persists drafts across restarts.

| Environment variable | Purpose | Default |
| --- | --- | --- |
| `SAPLINGS_CONSOLE_PORT` | Local HTTP port | `4178` |
| `SAPLINGS_CONSOLE_DB` | SQLite file path | `console/.data/console.sqlite` when started with the root script |
| `SAPLINGS_CONSOLE_TOKEN` | Operator bearer token of at least 32 characters | Random token on each start |

The console binds to loopback for use by a local operator. Shared hosting would require authenticated operator identities, project authorization, and an audit trail. Use secret references in configs and protect both the database and downloaded files.

## Connect the Saplings Starter

From the repository root, install dependencies and run `pnpm run build:all`. Start each process in its own terminal.

| Process | Command | URL |
| --- | --- | --- |
| Starter API | `pnpm run dev:starter` | `http://127.0.0.1:3000` |
| Starter web | `Started with the API | `http://localhost:5173` |
| Developer console | `pnpm run start:console` | `http://127.0.0.1:4178` |

Unlock the console and look for **Saplings Starter → Local workspace**. The starter appears in either startup order. The console imports the Kingsman and Harbor configuration and all eleven SDK drafts from the starter's [`sapling.config.ts`](templates/starter/backend/src/config/sapling.ts).

The starter publishes a credential-free loopback manifest during development. Set `SAPLINGS_STARTER_PORT` on the console if the starter API uses a custom `PORT`. Changing the starter project key allows another starter project to be discovered. The console refreshes source-managed drafts and preserves operator edits. Use **Reload saved draft** to inspect changes in an open workspace. See the [starter guide](../starter/README.md) for the workflow and provider coverage.

## Work with live application services

The **Remote Config** and **Miner** tabs call the selected application's service API. The console access token opens the console and the application operator token authorizes service actions. Remote Config stores revisions and review history in the application. Miner stores consented events, reports, targeting rules, and experiments in the same application boundary. The [starter guide](../starter/README.md#try-remote-config-and-miner) walks through both workflows. Follow its [durable setup](../starter/README.md#run-the-durable-stack) to connect over HTTPS with Kingsman operator tokens.

The local starter target is enabled by default. Use `SAPLINGS_SERVICE_TARGETS` to supply a JSON array of `{ "origin", "projectId", "tenantId" }` objects when connecting other applications. For one target, `SAPLINGS_SERVICE_ORIGIN`, `SAPLINGS_SERVICE_PROJECT`, and `SAPLINGS_SERVICE_TENANT` override the starter defaults. Targets must use HTTPS or loopback HTTP. The console matches the selected project and tenant to the configured target and forwards an operator token only to that origin. Each application verifies the operator's access and chooses its own runtime environment.

## Onboard an application

1. **Create a project.** Choose a stable key and a display name.
2. **Add a tenant.** Generate a starter realm and gateway by entering your HTTPS issuer base, or import existing Kingsman JSON and Harbor JSON or YAML. You can also import a console bundle.
3. **Configure Kingsman.** Set the issuer and manage OIDC clients and their redirect URIs. New public clients use authorization code with S256 PKCE.
4. **Configure Harbor.** Register one or more paths, choose the allowed methods and path matching, and route traffic to a new or existing upstream service.
5. **Set up the SDK.** Use the tenant onboarding checklist to work through the eleven SDK areas and track saved drafts.
6. **Configure advanced settings.** Edit either complete native document on the Configuration tab for scopes, roles, identity providers, organizations, TLS, plugins, consumers, or other package settings. The server validates both documents before it saves a new revision. If another session saved first, reload the saved draft before applying your changes.
7. **Export and integrate.** Download `realm.json` and `gateway.json` for the application, or use the bundle to move the draft to another console instance.

A console tenant is an onboarding record. Live tenant and organization provisioning, user administration, and route rollout happen in your application or its deployment pipeline. Runtime support for individual settings depends on the capabilities documented by each package.

## Set up SDK capabilities

Every tenant opens to **Onboarding**. The checklist shows all eleven SDK areas with their saved-draft status. Start with the next unfinished area or open any area directly. Every form saves a tenant-scoped draft and provides an SDK example using the saved settings. Download the drafts from the checklist for staging and review.

| Area | First setup |
| --- | --- |
| Feature flags | Save a flag, rollout percentage, and test subject. |
| Product analytics | Define the first event and test subject. |
| Notifications and webhooks | Choose a channel and register the staging endpoint and signing-secret reference for your worker. |
| Payments | Choose a sandbox provider, callback URL, and credential reference. |
| Billing and subscriptions | Draft a plan, included feature, and monthly usage quota. |
| File storage and media | Choose a storage backend and a tenant-scoped test object. |
| Project and workspace setup | Define workspace and project records for the application tenant. |
| Workflows and background jobs | Choose a job type and retry limit. |
| Audit and activity | Choose a result limit for reviewing an audit trail. |
| Data management and governance | Draft a collection allowlist and retention period. |
| Provider operations | Choose a registered operation kind, staging target, and idempotency key. |

The flag and analytics previews run the real SDK with a temporary store and a synthetic actor. The flag preview uses the console tenant key for bucketing. Verify rollout assignments and event ingestion again with your application's tenant ID and store. Provider calls, live operations, and credential handling happen in the staging application. The setup download contains draft inputs and revision numbers.

## Load the exported files in an SDK application

```ts
import { loadRealmConfig, type IdentityDependencies } from '@saplings/sdk/kingsman';
import { loadGatewayConfig, type GatewayDependencies } from '@saplings/sdk/harbor';
import { createSapling, defineSaplingConfig } from '@saplings/sdk';

export async function setupSaplings(
  identity: IdentityDependencies,
  gateway: GatewayDependencies,
) {
  const [realmConfig, gatewayConfig] = await Promise.all([
    loadRealmConfig('./config/realm.json'),
    loadGatewayConfig('./config/gateway.json'),
  ]);
  return createSapling(defineSaplingConfig({
    app: { id: 'customer-portal', environment: 'development' },
    platforms: {
      kingsman: { config: realmConfig, dependencies: identity },
      harbor: { config: gatewayConfig, dependencies: gateway },
    },
  }));
}
```

Supply environment-specific adapters and secrets in the application. For production, configure Kingsman's persistent identity store, Argon2id password hasher and stable signing key. Use Harbor's upstream allowlist and any adapters required by your policies. Verify the SDK configuration in staging before rollout. [Platform integration guide](../docs/architecture/HARBOR_KINGSMAN_MIGRATION.md)

## Verify the console

```bash
pnpm run build:console
pnpm test tests/developer-console.test.mjs
```

The integration tests cover tenant creation, native file import, persistence, concurrent edits, access token checks, and the SDK consuming the saved configuration to serve a Harbor route.

Run the browser smoke test with `node console/test/browser.mjs` after building. It uses the Chromium bundled with Playwright. If you already have a local Chromium, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to its executable path. The PR quality workflow runs the smoke test in its pinned Playwright image.

## Capability catalog

After unlocking, open **Capability catalog** even before creating a project. Search
current package manifests, canonical SDK capabilities and scanner contracts, the
Adapter Hub expansion catalog, starter/MCP scaffold profiles, and historical
readiness gates and gaps. Expand an entry for source metadata, limits, required
binding names and acceptance criteria. Download the read-only inventory as JSON.

The Vite build derives the snapshot directly from repository metadata; rebuild
the console after changing those sources. No runtime secrets or provider
credentials are read. A declared export is not an executed import, and a
catalogued adapter is not necessarily live verified. Historical evidence is
explicitly labeled; matching versions do not certify the current build.
The catalog does not execute MCP tools, deploy services or change tenant state.

```bash
pnpm test tests/console-catalog.test.mjs
pnpm run build:console
node console/test/browser.mjs
```

## Application operations

The tenant **Operations** tab connects to the same configured application origin
as Remote Config and Miner. It shows the environment reported by the application,
readiness and provider configuration presence, paginated durable jobs and outbox,
delivery receipts, plans, subscriptions, payments and audit metadata. Billing
quota updates use the SDK's configured Starter metric. Data governance supports
placing a legal hold and independent reviewer release at the current revision.
The app checks explicit operator permissions and exact project/tenant headers;
a console token alone cannot authorize application operations. Only projected
fields are returned, never job payloads, notification bodies or credentials.

Local and durable Starter expose the same fixed operation routes. Empty receipt
pages mean no recorded receipts, not proof of delivery. Shared console hosting,
provider credential onboarding, destructive retention sweeps, replay, payments
mutations, and arbitrary MCP/SDK execution remain outside this increment.

### Explicit environments

A target entry may include `environment` (development, staging, production or
test). Multiple entries for the same project and tenant may use distinct
environments. The console lists configured labels and requires a selection if
more than one is configured; switching clears the operator token. The application
rejects a mismatched environment header. Existing targets without an environment
remain available as the legacy default. No automatic fallback to another target.

### Developer plans

The Adapter Hub can export an environment-specific host-wiring plan using only
binding references. The reference syntax is a console draft convention, not a
runtime SDK configuration parser. The MCP scaffold section shows file previews
and downloads generation plans from the canonical MCP application tools. These
build-time plans use a fixed example app name, do not apply files or run commands,
and do not include the optional infrastructure reference bundles.

### Quality evidence and validation

The readiness catalog includes a local CI artifact viewer for Vitest coverage
summaries, SARIF finding-level counts and release preflight results. Imported
files never leave the browser, are size-limited and do not establish provenance
or automatically close gates. Search Packages for "validation" to run sample
JSON through the actual Saplings native validation package.

### Operational recovery and inbox

In **Operations**, connect an application operator to the intended environment.
Runtime capabilities distinguish available and provider-configured features from
repository catalog metadata. Authors can send a fixed test notification to their
own inbox and mark it read, preview a configured retention policy without deleting
records, reconcile outbox state without sending events, and retry a dead registered
starter report. Reviewers have read-only inbox access. External sends and payment
retries are not enabled by this interface.

### Environment drafts and additional operations

Select an SDK draft environment on the onboarding page to maintain separate
development, staging, production or test revisions. The shared onboarding draft
remains compatible with starter discovery. Exported environment drafts include
the environment name. They are not automatically applied to any runtime, and the
Kingsman and Harbor documents remain shared.

The Operations workspace supports submitting the registered starter report
using an actor-scoped idempotency key, reviewing report results, deciding existing
workflow approvals as a designated reviewer, reviewing approval history, and
reading retention evidence. The target application checks permissions and scope;
no arbitrary workflow or retention deletion is exposed.

The Starter / MCP profiles section also previews canonical AWS OpenTofu,
Kubernetes, Helm, observability and pipeline plans. Download the JSON plan for
review; the console never executes its commands. Operations → Provider diagnostics
shows application-owned S3/SMTP probes when available, including a probe
timestamp and separate adapter configuration flags. These checks do not send
messages or initiate payments, and do not imply live delivery verification.

### Optional delegated local access

The server remains loopback-only. Configure `SAPLINGS_CONSOLE_OPERATORS` as a
JSON array of objects with `id`, `role` (viewer, editor or operator),
`projects` (explicit project IDs), and `tokenSha256` (SHA-256 of a randomly
generated high-entropy bearer token, lowercase hexadecimal). Supply the raw
token privately to that operator, not in the configuration array. The primary
console token remains an administrator. Viewer can read assigned projects,
editor can save local drafts and create tenants in assigned projects, and
operator can request allowlisted live service actions using a separately
authorized target token. Only the administrator can create projects or read
the local console audit ledger. Delegated users cannot create grants via the UI.
Restart the local console to rotate or revoke grants.

The audit ledger records request intent and completion status for authorized
mutation requests, not tokens, bodies or response content. An intent without
an outcome may represent an interrupted request. SQLite triggers prevent
ordinary updates/deletes, but a database administrator can alter the file;
this is not a remote, tamper-proof audit service. Shared hosting still needs
verified operator identity, environment-level authorization and external audit.

Application operations responses advertise action eligibility for the connected
operator. Read-only users do not see unauthorized retry, quota, inbox,
reconciliation or legal-hold controls. The target still checks every mutation.

Delegates may optionally declare an `environments` array containing explicit
development, staging, production, test, shared and/or default grants. Omitted
grants retain the earlier project-wide behavior. Shared grants control shared
draft writes and shared SDK drafts; basic tenant metadata and shared platform
configuration remain readable for assigned projects. Default refers to legacy
unnamed service targets. The service target list filters out unauthorized
environments and requests are denied before contacting the application.

The package catalog includes checked-in integration README previews and exports.
The SDK developer playground runs actual AI generation budget orchestration
and tenant-aware search with synthetic, browser-local fixtures. It does not
connect to providers. Operations exposes bounded process metrics from the
Starter telemetry collector and JSON exports of the current projected reports,
retention-evidence and audit pages. Process metrics are application-wide,
not tenant-exclusive. The exports are not unrestricted data exports.

The Environment platform tab provides separate persisted native Kingsman and
Harbor drafts with optimistic revisions, validated metadata matching the
selected environment, and explicit JSON export. A new draft uses the shared
configuration only as an editable baseline; no runtime apply occurs.

The quality viewer supports SHA-256 fingerprints and a same-format comparison
baseline for the current browser session. The plans workspace can calculate a
fixed-period proration quote from tenant-owned plans using the SDK policy;
invoices expose only the documented metadata projection. Neither operation
applies a plan change, refunds a payment or establishes provider reconciliation.

Optional enterprise access-token introspection uses SAPLINGS_CONSOLE_ENTERPRISE
(JSON containing endpoint, issuer, audience, clientId, grants) and
SAPLINGS_CONSOLE_ENTERPRISE_CLIENT_SECRET. Each grant maps a subject to an id,
viewer/editor/operator role, projects, and optional environments. Access tokens
are entered through the existing unlock form; the local bind is unchanged.
Do not expose this console directly to the internet.

Durable Starter live AI is opt-in via SAPLINGS_CONSOLE_AI_API_KEY,
SAPLINGS_CONSOLE_AI_MODELS and SAPLINGS_CONSOLE_AI_MONTHLY_TOKENS. Review
provider data handling before enabling it. The token budget is not a currency
spending guarantee. Retention approval executes an exact eligible snapshot
only after distinct review, with legal hold and mutation checks.

Optional authenticated CI inventory: configure `SAPLINGS_CONSOLE_GITHUB_REPOSITORY` (`owner/repo`) and `SAPLINGS_CONSOLE_GITHUB_TOKEN` with read-only Actions access. Only console admins can query exact run/commit pairs. The server never returns the token or follows artifact redirects. Archive digest comparison occurs in the browser; it is not signed release provenance.

For durable Starter plugin activation, set `SAPLINGS_STARTER_PLUGIN_CATALOG` to a JSON array of `{ id, version, description }` records for code registered by the host. The trusted plugin registry's authorization callback must check `sdk.operations.pluginEnabled` and the actor's individual invocation permission. Activation is metadata, not dynamic code installation.

## Three console surfaces

The Developer Console retains project configuration and catalog tools. Admin/operator grants can open SaaS Operator Console; live operations require the separate application's operator token. Customer Administration Portal uses `/customer-api/session`, not `/api`, and is unavailable until configured. For local execution set `SAPLINGS_CUSTOMER_AUTH` to JSON with `endpoint`, `issuer`, `audience`, `clientId` and `grants` (each `subject`, `id`, `tenantId`); provide `SAPLINGS_CUSTOMER_CLIENT_SECRET` via the environment. Use HTTPS introspection, a distinct customer audience and reviewed explicit customer-admin grants. Customer administrators can update their organization name and submit or withdraw support requests. Each tenant can have 1,000 open requests. The overview shows 100 at a time, with older history available through **Older requests** and the next cursor on the overview API. The console still binds to loopback; public hosting is not supported by this change.

## Local browser sign-in and managed credentials

Set `SAPLINGS_CONSOLE_ENTERPRISE` and its client secret as described above. To enable browser sign-in, additionally set `SAPLINGS_CONSOLE_BROWSER_AUTH` to a JSON object containing `authorizationEndpoint`, `tokenEndpoint`, `clientId` and optionally `scope` (defaults to `openid`). Register the exact redirect URL `http://127.0.0.1:4178/auth/callback` (use the configured console port) on a trusted public PKCE client. Both provider endpoints must use HTTPS. The callback verifies one-time state and exchanges the code with S256 PKCE; access tokens are verified by the existing enterprise introspection and explicit subject grants on every protected request. This flow authenticates the introspected access token, not an ID token. Provider logout, refresh, full OIDC conformance and shared session persistence are not implemented. Local sessions are bounded to one hour or provider expiry, whichever is shorter, and are invalidated on local logout or restart. The server remains loopback-only; use the exact configured 127.0.0.1 origin. Do not expose it through a public reverse proxy.

The admin **Managed operator grants** workspace issues expiring viewer/editor/operator credentials scoped to existing projects and explicit environments. Copy the opaque credential at issuance; only its SHA-256 digest is persisted. Revocation takes effect on the next request. The `scl_` credential namespace is reserved for locally managed grants and is never forwarded to enterprise introspection. Host-configured tokens and identity-provider grants are not managed by this screen. These credentials are not tenant application API keys.

## Package-first developer tooling

- The Localization Studio edits bounded flat string/plural catalogs, audits missing/empty/incompatible messages, previews fallback and exports JSON using `@saplings/i18n`.
- Branding Studio previews shared design tokens, measures opaque color contrast and exports theme settings using `@saplings/uikit/core`.
- Runtime API Explorer invokes only the shared 40 fixed read operations through the selected service connection. Target application authorization remains mandatory.
- MCP scaffold generation uses canonical tool schemas and the built package catalog for customized plans. The developer guide supports fixed discovery tools, not arbitrary commands or autonomous agents. An administrator can opt in to reviewed local installation by setting `SAPLINGS_CONSOLE_SCAFFOLD_ROOT` to an absolute private directory owned by the console process. Review the exact plan digest, type the application name, and explicitly confirm. Only new directories are created; no dependencies are installed and no commands are run.
- The entitlement editor uses SDK transactional compare-and-set on explicit tenant feature state; it does not change plans or reconcile provider payments.

See [the 25-milestone acceptance tracker](../docs/CONSOLE_CONTROL_PLANE.md) for remaining requirements.

## Shared workspace context and runtime management

The console exposes 40 fixed runtime read operations. Project, tenant and environment choices are shared across native draft and runtime workspaces; only non-secret preferences are retained in session storage. Runtime credentials are bound to the exact target scope. Native platform promotion checks the approved source digest and target revision, requires both environment grants, records provenance and saves a new unapproved target draft without deploying.

The SDK supplies scoped storage object, notification template/delivery, webhook receipt, support ticket, coupon, refund, security finding and integration metadata inventories. Policy-controlled inventories require an explicit production domain policy. Quota updates use compare-and-set; usage summaries show remaining capacity and overage; ticket transitions use the canonical support capability and expected status. These metadata views do not replace provider lifecycle management or independent production verification.

The Jobs workspace supports a future report time, rescheduling and cancellation for unclaimed registered reports. The SDK enforces expected due dates, tenant transactions, audit and idempotency. A cancelled report is never eligible for a worker claim. Local and durable Starter operator roles include the same management inventory permissions.

## Required PR quality acceptance

The console acceptance job runs seven independent browser/fixture scenarios, then a local concurrency and tenant-isolation benchmark. Download the `console-browser-acceptance` artifact and import the JSON evidence into Quality Evidence. Failed or missing checks remain visible; a local benchmark is not a production SLO. GitHub job diagnostics use exact run-attempt identity. The branding studio previews and exports shared typography, density, reading direction and contrast. The grounded developer assistant prepares public catalog evidence for review; the selected application must allow AI generation and the operator must confirm the exact outgoing prompt. Never put secrets or private data in prompts. Model output is advisory only.

For optional Infisical controller observation, configure `SAPLINGS_CONSOLE_INFISICAL_STATUS` with JSON keys `binary`, `kubeconfig` and `bindings` (each contains `target`, `context`, `syncName`). Use a read-only Kubernetes identity for the exact namespace and controller resource. The console does not fetch Secret objects or prove upstream rotation.

## IDP development fixtures and source delivery

See [the IDP engineering roadmap](../docs/CONSOLE_IDP_ROADMAP.md). In the software release catalog, newly registered releases store their reviewed plan and offer a deterministic source TAR with integrity metadata. Older metadata-only releases have no stored source. Configure `SAPLINGS_CONSOLE_SESSION_KEY` with a host-managed 32-byte hex key to persist encrypted browser sessions in the local SQLite database. Never put the key in source control. Set `SAPLINGS_CONSOLE_MOCK_TENANTS=1` to enable the SDK-backed logical tenant fixture for development/test; it resets on restart and cannot provision staging or production. This is not remote hosting or live runtime deployment acceptance.

## Isolated console simulation

See [console fixtures](fixtures/README.md) for the credential-free SDK/provider and HTTP harness, fault injection, synthetic data, and exact external acceptance mapping. Run `pnpm run test:console:fixtures` after building. Fixtures are never production providers.


### Developer teams and team-local RBAC

The Console exposes project-scoped developer teams through `GET/POST /api/projects/:projectId/developer-teams` and `GET /api/projects/:projectId/developer-teams/:teamId`. An existing authenticated project/shared-environment grant is mandatory; creating a team requires an editor or admin. A team owner is an authenticated principal, not a freely assignable label. Membership cannot expand project/environment authorization or create Console credentials. Admin's existing project-wide authority is unchanged.

Team operations use `POST /api/projects/:projectId/developer-teams/:teamId/:action` with these exact JSON fields:

| Action | Fields |
| --- | --- |
| invite | recipient, ttlHours |
| invite-decision | invitationId, token, decision (accept or reject) |
| invite-revoke | invitationId |
| member-remove | principal, revision |
| transfer-request | principal, revision |
| transfer-approve | transferId, revision |
| role-create | roleId, name, rules |
| role-preview | roleId, revision, rules |
| role-update | roleId, revision, rules, reviewDigest |
| role-archive | roleId, revision |
| role-assign | principal, roleId (null to unassign), revision |

Invitation recipients must already authenticate with an eligible project grant; the invitation token is returned once and only its digest is persisted. Deliver the token privately to the exact recipient. Team-scoped custom rules use `{allow: ['read', 'invite'], deny: []}`; only those two permissions are delegable, explicit denies take precedence for non-admins, and an existing Console role is the upper bound. Membership, role administration and transfer remain owner-controlled, with existing Console admin authority retained. Ownership transfer requires the current owner to request and an independently authenticated eligible target member to approve the exact revision. Role updates require an impact preview digest, and assigned roles cannot be archived. Mutation bodies and invitation secrets are excluded from audit logs.

This batch implements the backend contract, persistence, policy and API. The dedicated team-administration UI, simultaneous invitation concurrency test, verified catalog team-owner linkage and live identity-provider validation remain separate acceptance items. The isolated store tests exercise 16 scenarios; full Console HTTP/browser tests were not executed during this batch.


### Application lifecycle and durable golden-path operations

`GET/POST /api/projects/:projectId/applications` lists and creates application metadata. Create requires `{id,name,team,description,tags}` and an authenticated editor owning an existing project team (or Console admin). List filters are `after`, `name`, and `tag` (50 rows per page). Application identity is independent of release identity.

| Application endpoint (relative to /applications/:appId) | JSON body |
| --- | --- |
| GET / | none |
| POST /bind | revision, tenant, release |
| POST /transition | revision, state |
| POST /start | revision, key |

Binding checks the tenant and published release against the exact project, application name and owner-team label. Ready applications require both bindings. State transitions are draft → ready → archived → draft and are revision-fenced; archival is metadata-only, not resource deletion. An active operation freezes binding and lifecycle changes. An idempotency key returns the same operation for the same request; a different request using that key returns conflict.

Operation endpoints under `/api/projects/:projectId/application-operations/:operationId`: GET / reads stage metadata, POST /cancel takes an empty JSON body and cancels only before side-effect stages start, and POST /advance takes an empty JSON body and requires the existing Console admin role plus a host-injected `ApplicationDriver`. Default application execution is disabled (503) without a driver. The driver is trusted server code, not a user-configurable URL. The four stages are review, provision, deploy, connect. Each claim is persisted with a lease and attempt, and each result has a bounded evidence or recovery reference. Timeouts and ambiguous outcomes remain unknown until reconciled. A permanent failure cannot automatically retry. Repeated attempts keep the same stage idempotency key.

Driver contract: use the supplied key at the provider side-effect boundary; reconcile must only return absent when a previous attempt cannot commit later. A stale worker cannot commit results after lease expiry. This does not establish exactly-once external effects for an arbitrary provider. Never pass secrets or raw provider errors as evidence references. Dedicated deployment-target mapping, actual provider bindings, compensating actions, browser workflow, and live validation remain open. The isolated SQLite suite exercises 18 scenarios; full Console integration was not executed.


### Product analytics workspace

Connect to a configured tenant/environment runtime using the existing Miner workspace. When the runtime advertises `product.active.v1`, the panel provides UTC-window aggregate active users, activation conversion, daily volume and private saved dashboard definitions. The runtime enforces Miner read/admin permissions; dashboard revisions prevent stale updates. No raw subject records are returned by the product metrics action. Deterministic development-only fixture: `console/fixtures/product-analytics.mjs`. The fixture is not wired into production startup. See the Miner package README for the ingestion contract. Full browser/runtime acceptance remains outstanding.


### Configuration governance and rollout preview

The existing Remote Config workspace exposes host-registered schema metadata, revision-specific key search, scoped snapshot export/import review, and a non-mutating feature rollout fixture preview through the configured application service. The application operator retains its own read/edit/review authorization. Import review fills the editor only; save, submit and approval remain separate. The Console restore action supplies both latest and published revision fences. The Starter includes a signed-in `feature-rollout` definition, and typed `welcome`/`workspace` definitions. Dedicated typed form editor, cross-environment promotion, scheduled publication, staged rollout workers, live feature consumption and emergency kill switches remain open. Package-level local acceptance passed; HTTP/browser integration remains unverified.


### Advisory quality scorecards and signed evidence

The readiness catalog now includes project/environment scorecards. They are advisory measurements, never a replacement for protected release checks, CI gate decisions or deployment approval. No workflow execution or modification is implied.

Configure `SAPLINGS_CONSOLE_SCORECARD_KEYS` as a host-controlled JSON array of at most 100 entries. Each entry has `id`, `source`, `publicKey` (Ed25519 SPKI PEM), `validFrom`, `validUntil` (UTC epoch milliseconds), and optional `revoked: true`. A configured source signer is trusted to attest its project/environment/commit/fixture claims; only configure vetted signers authorized for those scopes. Keys are not user-supplied in evidence requests. With no configured keys, ingestion fails closed. Keep a prior public key and its original validity interval for historical verification during planned rotation; revoke compromised keys and use a new key ID for replacements. Never configure the deterministic fixture private keys in a deployed Console.

Evidence envelopes have three fields: `statement`, `signature`, and `artifact` (exact UTF-8 JSON string). The signed statement is the UTF-8 JSON.stringify representation of the ordered fields returned by `scorecardStatement`: project, environment, commit (40 lowercase hex), source, context, keyId, observedAt, expiresAt, artifactDigest (SHA-256 lowercase hex of artifact). Sign using Ed25519 and encode the 64-byte signature as unpadded base64url. Use a stable suite/fixture context that changes when measurement conditions change. The verifier checks the source, scope, key validity, observation/expiry window, signature and exact artifact bytes before parsing the existing quality-contracts coverage and local benchmark formats. Only bounded normalized numerical metrics, signer fingerprint and attestation metadata are persisted; raw artifacts and signatures are not stored. Keep originals with the trusted producer for independent re-verification. A trusted signature authenticates the configured signer's claims, not independent proof that the claimed commit was built.

Endpoints below `/api/projects/:projectId/scorecards/:environment`:

| Method / action | Input |
| --- | --- |
| GET policy | current policy revisions |
| POST draft | expected latest revision, rules |
| POST approve | revision, exact stored digest |
| POST ingest | signed envelope |
| GET report / export | commit query |
| GET trend | metric, source, context queries |
| GET compare | metric, source, context, baseline and current commit queries |

Rules use metric, source, context, threshold, maxAgeMs and maxRegression. Supported metrics: coverage.lines, coverage.branches, performance.p95, performance.p99, performance.throughput. Threshold direction and unit are fixed per metric. Coverage regressions are percentage-point differences; latency and throughput use absolute metric units. Edit and review are separately authorized; authors cannot approve their own policy, including admins. Reads require the existing project/environment grant; ingestion and approval require operator/admin. The API audit middleware records mutation intent/outcome without request bodies. Missing, stale and revoked evidence cannot turn a scorecard green; the overall result is unknown unless a known failure exists or all configured rules pass. Historical comparisons are advisory and only match metric/source/context/scope, never unlike fixtures. Trend returns at most 50 observations. Exports have a content checksum, not a new signature.

Local acceptance: 15 independent Node 22 SQLite tests passed against the exact existing quality evidence parser; standalone service strict TypeScript compilation passed. An HTTP integration test and Console workspace were added but not executed. The service does not yet provide release-to-binary artifact binding, a remote attestation acquisition pipeline, scanner outage ingestion, or full browser acceptance. Existing CI workflows and gates remain unchanged.


### Managed adapters: configuration review and diagnostics

The Adapter Hub now includes a tenant/environment management workspace backed by durable SQLite metadata. The server reads the installed `@saplings/adapters` package manifest and its canonical expansion catalog, verifies declared subpath exports, and registers the 22 entries owned by that package in the current version. The three AI-package catalog entries remain reference-only in the existing catalog and are not part of managed adapter governance. Planned entries are searchable but not configurable. Catalog implementation status and published verification metadata do not imply live connectivity.

The API under `/api/projects/:projectId/tenants/:tenantId/environments/:environment/adapters` supports:

| Method / action | Input |
| --- | --- |
| GET / | optional query, category, verification (all/verified/unverified), implementation (all/implemented/planned; default implemented) |
| GET /:adapter | latest draft and approved revision, logical state, health |
| POST /:adapter/draft | expected latest revision, config {version,runtime:"node",bindings} |
| POST /:adapter/approve | revision, exact stored digest |
| POST /:adapter/probe | approved revision |
| POST /:adapter/revoke | latest revision and active revision |
| GET /:adapter/history | optional before cursor |
| GET /:adapter/audit | optional before cursor; paginated export |

Authors require editor/admin and reviewers operator/admin grants. Independent approval checks the exact stored digest and revision, including scope; even admins cannot approve their own draft. A new draft does not replace an approved revision until independently approved. Configurations pin the installed package version and require exactly the catalog's required binding keys, including dotted fields. Only reference syntax `env:VARIABLE` or `host:binding` is permitted. Never put actual credentials in reference names. A reference is not automatically trusted: the injected host must authorize the exact tenant/project/environment/adapter and all reference names, resolve any credentials internally, and never return a secret to the Console. Existing Console grants are project/environment scoped, so an operator authorized for a project can legitimately administer its tenants; this is not tenant-specific user membership authorization.

Without a trusted host, probe requests return 503. The `AdapterProbe` injection contract has mode (fixture/live), resolve and probe methods. The host owns fixed endpoints and performs only read-only connectivity diagnostics; never interpret a caller binding as a URL or arbitrary command, and never execute business mutations in a probe. The Console uses the existing adapter runtime for a five-second timeout and bounded concurrency. It records only normalized status, mode, observation time, latency, correlation ID and revision, retaining the latest 200 per adapter/scope. Evidence expires after 60 seconds; old, incompatible or missing evidence is unknown. Each probe claim is fenced to its active revision and request ID; approval/revocation invalidates outstanding claims. Expired read-only claims may be superseded after the timeout plus a one-second allowance. Hosts must honor abort signals and not rely on probing for external-effect idempotency. A fixture healthy observation may produce logical active status but remains explicitly labeled fixture; it is never proof of real connectivity. Revocation denies future Console probes and activeConfiguration reads; separate application runtimes must integrate the fence to block their own requests.

For local simulation only, set `SAPLINGS_CONSOLE_ADAPTER_FIXTURES` to a JSON array such as:

```json
[
  {
    "project": "saplings-starter",
    "tenant": "local",
    "environment": "development",
    "adapter": "resend",
    "bindings": {
      "apiKey": "host:fixture-key",
      "from": "host:fixture-sender",
      "authorize": "host:fixture-policy"
    },
    "status": "healthy"
  }
]
```

Allowed fixture statuses: healthy, unavailable, unauthorized, timeout. Fixtures enforce exact scope/reference match, perform no network calls and access no credentials. Omit the setting outside simulation. The local Console CLI does not install a live probe provider; trusted host integration is an injection seam. Audit entries record draft, approval and revocation decisions with scope, actor and revision; the existing API audit records request intent/outcome without bodies. Audit export is one bounded page at a time.

Local acceptance: 16 isolated Node 22 SQLite scenarios passed against the exact canonical adapter runtime and equivalent Node test runner with InputError shim; strict standalone TypeScript compilation passed. An HTTP test and the UI are added but not executed. Broader runtime revocation enforcement, replacement and rollback, retry/failover, plugin lifecycle, search/AI administration and live provider verification remain open. No CI investigation or workflow modifications were made.

## Flow and Altair

See the [12-batch engineering roadmap](docs/FLOW-ALTAIR-ROADMAP.md). Flow and Altair use only the canonical Podium UI, API, workers and shared SDK. The original design documents are preserved as [historical references](docs/reference/README.md), not runnable applications. The integrated tenant tabs distinguish scoped operation records from live provider evidence.
