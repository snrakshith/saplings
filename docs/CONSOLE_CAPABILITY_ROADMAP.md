# Developer Console capability alignment

## Current merged implementation — 2 December 2026

PR [#39](https://github.com/snrakshith/saplings/pull/39) is merged into the baseline [0a438a8](https://github.com/snrakshith/saplings/commit/0a438a80752c1805e3ee682a0d920cb8ce9cf1cd). The following is the consolidated implementation status. Earlier increments below record delivery history; statements of work remaining in an earlier increment are not the latest status.

| Area | Implemented path | Remaining acceptance / boundary |
| --- | --- | --- |
| Discovery | Current manifests, feature/scanner catalog, adapter metadata, historical readiness and documentation | Source-bound readiness evidence for the current 42 packages |
| Operator and environment | Loopback access, scoped local roles, optional OAuth token introspection, delegated environment grants, audit | Shared browser SSO, deployed identity-provider conformance and independent audit sink |
| Platform drafts and deployment | Native environment revisions, independent approval and approved export, infrastructure plans | Pipeline-enforced approval, real AWS staging and deployment evidence |
| Adapter Hub | 25 expansion adapters, host wiring plans, selected bounded diagnostics; GraphQL/image moved to utils | Live provider acceptance, credential rotation and failure/recovery evidence |
| SDK operations | Billing views and quote, fenced renewal pause, recipient inbox, bounded job/outbox recovery, audit | Provider-billing reconciliation, external notification acceptance and broader workflow coverage |
| Governance | Legal holds, independent exact-snapshot retention approval, bounded projected tenant report export and audit | Domain-specific exports and deletion policy, operational compliance review |
| AI and search | Opt-in host AI, token reservations and independent conservative settlement; bounded tenant-store diagnostics | Actual provider acceptance and billing reconciliation; external search provider coverage |
| Observability and quality | Process metrics, CI evidence manifests, authenticated GitHub metadata, browser digest comparison | Signed provenance, automated evidence extraction, remote trace queries and staging SLO proof |
| MCP and developer tools | Canonical scaffold preview, package examples, validation and UI fixtures | Generated-app acceptance across supported profiles and expanded developer examples |
| Plugins and collaboration | Trusted registry controls, revision-fenced tenant activation metadata, collaboration fixtures | Host-enforced plugin activation and live collaboration acceptance |

The Console is not a production control plane. Neither local approval, an authenticated artifact metadata response, a fixture, nor a registered provider proves an external side effect succeeded. See [Console usage](../console/README.md), [current package inventory](technical-specifications/package-inventory.json), and [release validation](RELEASE_VALIDATION.md).

## Historical delivery log — PR #39

## Scope and evidence

Baseline main: e38e12188a0ee078882002c1007d84aac0ea5763. The console had 11 SDK draft forms, native Kingsman/Harbor configuration, and live Remote Config/Miner workspaces. The baseline repository had 43 package manifests, 182 SaaS catalog entries, 41 scanner entries and 25 implemented expansion adapters with no live-provider verification recorded. The historical readiness register covers 24 package records and 45 blocked gates. Its package names and versions must not be treated as the current inventory.

The first increment adds a generated, read-only discovery workspace with package manifests, capability details, adapter export and binding metadata, scanners, scaffold profiles and historical release evidence. No new database or credential handling is introduced.

## Package-to-console gaps

| Priority | Workstream / packages | Missing workflow and acceptance |
| --- | --- | --- |
| P0 | SDK, catalog | Discover all operations; separate draft/configured/live-verified state; only schema-defined, authorized service operations |
| P0 | Kingsman, Harbor, security, middleware | Structured roles/scopes, route policy preview, environment-specific authorization and immutable audit; cross-tenant denial and revision tests |
| P0 | adapters, former adapter-app (now utils) | Provider selection, secret references and safe health validation; no provider credentials in browser storage or logs; no generic outbound proxy |
| P0 | console access | Keep loopback by default; shared mode requires operator identity, project/environment RBAC, CSRF controls and audit before deployment |
| P0 | readiness | Show exact source/version evidence, gate reasons and missing evidence; never infer acceptance from implementation |
| P1 | MCP, CLI, starter | Profile preview, dependency plan, safe generation/diff, explicit apply and generated test results; reuse canonical generators |
| P1 | SDK commerce, jobs, notifications, data | Tenant-scoped billing, inbox, job/outbox recovery, governance and audit workspaces through application-owned APIs |
| P1 | AI, search, documents, collaboration, realtime, offline | Provider/configuration discovery, quotas, scoped test requests and observability; no unrestricted execution |
| P1 | backend-quality, frontend-quality, quality-core, quality-contracts, quality-browser-runtime, quality-node-diagnostics, testing, observability | Import immutable CI artifacts; trend failures, coverage and scanner limits; independent test and artifact provenance |
| P1 | remote-config, miner | Extend current live views with environment identity, approval history and permission-aware actions |
| P2 | client, react, hooks, state, forms, validations, data-grid, charts, i18n, ui-core, murphi-ui, murph-appui, icons, utils, plugins | Developer examples, public types and package compatibility; prefer docs/playgrounds over fake operational management |
| P2 | AWS infrastructure / Helm / deployment | Read-only plans and deployment evidence first; apply only through approved deployment pipeline |

## Design constraints

Use the same source catalogs as SDK, MCP and starter; do not add a second capability registry. Keep project, tenant and environment explicit. Runtime state belongs to the target application, not the local draft store. Add allowlisted, typed operation contracts and target-owned authorization rather than arbitrary HTTP or SDK operation forwarding. Separate draft, staged, applied and observed states. Use secret references, redaction, idempotency and audit for mutations. Tests must include denied access, tenant isolation, stale revisions, bounded requests, provider failure and browser behavior.

The remaining workstreams are planned, not implemented by this increment. Current release acceptance remains unverified.

## Second increment: live operations

Fixed application-owned bearer routes, exact project/tenant checks, explicit
read/write grants, cursor pages and field projections now support health,
billing quota, plans, subscriptions, payments, durable jobs, outbox, notification
delivery receipts, audit and legal hold. Author and reviewer roles have distinct
hold/release authority. Tests exercise the console proxy and real SDK store.
The environment is reported by the selected application; per-environment target
selection is still pending. This does not imply live-provider verification or
production acceptance. Full notification sending/inbox, safe job retry, provider
configuration, quality/AI/MCP execution, shared operator authentication and
remaining P2 developer tools are still open.

## Environment target selection

Live service connections now support named development, staging, production and
test targets, selected per project/tenant from server configuration. Tokens are
cleared when switching target, and the application validates the environment.
Legacy single-target settings remain compatible. Environment-specific persisted
configuration drafts and shared hosting remain open.

## Developer plans

Adapter entries now export environment-specific host-wiring reference drafts.
The console uses the existing MCP scaffold tools to produce file previews and
downloadable generation plans. No generator execution against an operator's
filesystem, live provider connectivity or automated infrastructure apply is
introduced. Plan validation and canonical-generator tests are included.

## Quality and developer tools

A browser-local quality artifact viewer summarizes CI coverage, SARIF severity
counts and preflight results without executing scans or transmitting artifacts.
A native validation playground executes fixed sample schemas against user JSON.
Automatic artifact collection, verified source provenance, quality trends and
other frontend component examples remain open.

## Operational closure increment

The operations workspace now exposes live capability availability, a recipient-only
in-app inbox with a fixed self-test notification and mark-read action, bounded
outbox reconciliation, non-destructive retention preview, and retry for the
registered, idempotent starter report job only. Retry eligibility is enforced
inside the SDK tenant transaction; external payment, webhook, and notification
jobs cannot be requeued via this console. Retention deletion, external notification
sending, and arbitrary workflow execution remain intentionally unavailable.

## Environment draft and workflow increment

Independent development, staging, production and test SDK onboarding drafts are
now persisted with separate optimistic revisions and environment-labelled JSON
exports. Shared legacy drafts and starter discovery are unchanged. Native
Kingsman/Harbor documents remain shared and no drafts are automatically applied.

Live operations now include idempotent submission of the registered starter
report, report result metadata, assigned-reviewer approval decisions and history,
and retention evidence projections. Report submissions are explicitly permissioned
and only available where a worker is registered; arbitrary job submission is not
supported. New generated reports record createdAt for the existing retention
policy; legacy records without createdAt are not silently backfilled. Retention
deletion, external notification sending, shared console authentication, verified
provider connectivity, AI execution and automated deployment remain open.

## Infrastructure and provider diagnostic increment

The console previews and exports the same AWS OpenTofu, Kubernetes, Helm,
observability and CI pipeline plans as MCP. A shared reference-template loader
removes drift between the two builds. Nothing provisions resources or executes
commands. The application operations API exposes only registered S3 and SMTP
diagnostics with separate configured indicators, bounded waits, coalesced
requests and a short cache. It never exposes raw provider errors, endpoints,
credentials or arbitrary network targets. Payment and notification delivery
verification remain separate acceptance work.

## Local operator access and audit increment

Optional server-configured, hashed tokens identify viewer, draft-editor and
live-operator roles with explicit project grants. The existing admin token
remains compatible. The console filters project discovery and rejects delegated
writes outside the assigned role; target applications still authorize their
own operator tokens. Local mutation requests record an append-only intent and
outcome without bodies or credentials. This is local access control, not a
shared-hosting deployment: no remote bind, SSO, dynamic grants, per-environment
role assignments or external immutable audit sink is enabled.

## Current engineering tracker

The following is an implementation inventory, not a production-readiness score.
A scoped feature may be implemented while the wider workstream remains partial.
All rows require CI acceptance on the latest head.

| Priority | Workstream | Current scope | Remaining acceptance |
| --- | --- | --- | --- |
| P0 | Capability discovery | Implemented catalog and live availability | Current release evidence |
| P0 | Readiness discovery | Implemented historical register viewer | Signed current evidence |
| P0 | Environment configuration | SDK and native drafts, target selection, revision review | Pipeline-enforced apply |
| P0 | Operator authorization | Local roles, environment grants, optional enterprise access-token introspection | Browser SSO, shared hosting, IdP acceptance |
| P0 | Adapter configuration | Reference plans and S3/SMTP/SES/SNS/database/Valkey diagnostics | Live credentials and provider delivery/payment acceptance |
| P0 | Typed operations | Fixed routes and actor grants | Additional domain-specific contracts |
| P0 | Audit and approvals | Local request ledger and assigned approval decisions | External audit sink and richer approval detail |
| P1 | MCP generation | Canonical scaffold and infrastructure previews | Reviewed filesystem apply and test evidence |
| P1 | AI | Opt-in live generation and transactional tenant budgets | Real provider acceptance, ambiguous reservation reconciliation |
| P1 | Billing | Quotas, plans, invoices, subscriptions, renewal pause and attempts | External subscription lifecycle and payment reconciliation |
| P1 | Notifications and workflows | Self-inbox, receipts, report submission/retry, outbox | External channel verification and additional workflow definitions |
| P1 | Quality | Artifact viewer, comparison and CI evidence manifest | Authenticated ingestion and signed provenance |
| P1 | Observability | Health, process metrics, telemetry stack previews | Remote trace queries |
| P1 | Search and realtime | Search fixture, configured realtime hub metrics, collaboration fixture | Live search/collaboration provider diagnostics |
| P1 | Governance | Legal holds, exact snapshot approval/deletion, evidence and projected exports | Full domain-specific data export |
| P2 | Frontend SDK and components | Package docs and interactive component fixtures | Broader component coverage |
| P2 | Validation | Fixed schema playground | Expanded schema examples |
| P2 | Infrastructure | Canonical AWS, Helm, Kubernetes and CI previews | Deployment evidence and approved pipeline |
| P2 | Plugins | Trusted registry lifecycle and browser-local example | Persistent host plugin control plane |
| P2 | Integration docs | Setup examples and catalog metadata | Broader API/reference documentation |

Runtime operations now advertise actor-specific mutation eligibility so the UI
does not offer quota writes, inbox writes, retries, reconciliation or legal hold
actions to read-only reviewers. Authorization remains enforced on every server
mutation; UI visibility is not a security boundary.

### Environment authorization

Delegated local operators can now be constrained to named environments, including
explicit shared/default grants. The SDK draft API and service proxy enforce
the restriction and the target list is filtered. Shared platform configuration
is still readable within assigned projects; native environment-specific
realm/gateway drafts and shared SSO remain separate work.

### Developer tooling and observability

Added package integration README discovery, AI budget/generation and
tenant-authorized search fixtures using the actual package implementations,
live process metrics from Starter telemetry and projected report, audit and
retention-evidence page exports. The AI and search fixtures are not live
provider tests. Remote trace queries, live AI execution with durable budgets,
and domain-specific data export/deletion approval remain outstanding.

### Native platform environment configuration

Named environments now have independent native Kingsman/Harbor configuration
drafts with optimistic revisions, metadata matching, validation, role-scoped
access and export. The shared configuration remains backwards compatible.
Runtime apply, promotion and deployment approvals remain outside this local
draft workflow.

### Quality comparison and billing quote

Quality imports now have SHA-256 byte digests and a browser-local baseline
comparison for like artifact formats. Digests identify content but do not
establish CI provenance. Billing exposes projected invoices and a read-only
fixed-period plan-change quote using actual tenant plan prices and the SDK
proration function; no subscription or provider state changes.

### Approved retention execution

The console supports persisted exact-snapshot retention requests, independent
reviewer approval/rejection, expiry, policy and record-fingerprint checks,
legal-hold fencing and atomic deletion/evidence. Only configured collections
are eligible. Existing direct SDK sweep behavior is unchanged for other hosts.

### Host-owned live AI

The durable Starter supports opt-in OpenAI generation through server-only
credentials, a host model allowlist, per-tenant monthly token accounting,
transactional reservations and idempotency fencing. Ambiguous calls retain
reservations; no prompt or result is persisted in the budget ledger. Set
SAPLINGS_CONSOLE_AI_API_KEY, SAPLINGS_CONSOLE_AI_MODELS and
SAPLINGS_CONSOLE_AI_MONTHLY_TOKENS together. Disabled by default. Actual
provider usage may exceed the conservative estimate; further calls are
blocked once budget is exhausted. Real-provider acceptance and operator
reconciliation of ambiguous reservations remain external requirements.

### Enterprise identity and runtime diagnostics

Optional server-configured OAuth token introspection validates active access
tokens with issuer, audience, expiry and explicit subject-to-project/environment
grants. Local access tokens remain supported. The console still binds to
loopback; browser authorization-code login, shared hosting, identity-provider
certification and external audit sink are not implied. Provider diagnostics
now include host-owned database, Valkey, SES account and SNS attribute checks.
Realtime exposes bounded process-level connection/configuration metrics when
the SDK hub is configured; it does not expose channels or event payloads.

### Billing and frontend lifecycle

Renewal schedules and attempt metadata are available as tenant-scoped views.
The pause operation uses the current next-due timestamp as a fence and records
a transactional history row; it stops future invoice issuance but does not
cancel existing charges or provider subscriptions. The trusted plugin registry
now exposes manifest listing, enable/disable and revocation fencing, with
browser-local component, plugin and collaboration fixtures. Dynamic untrusted
code installation and persisted host plugin management remain out of scope.

### Deployment review and automated evidence collection

Native platform revisions can be submitted for independent review. A SHA-256
digest binds the project, tenant, environment, revision and exact native
documents; changed revisions invalidate the current approval. Only the current
approved revision can be exported through the approved-export route. This
is a local review record, not a signed or enforced deployment pipeline gate.

CI now uploads an allowlisted evidence manifest with checkout commit,
run identity, byte counts, SHA-256 digests and explicit missing-artifact
states; the browser viewer parses it. Artifact ingestion remains manual and
the manifest is not a signature or release acceptance.

### Application adapter consolidation

GraphQL and Sharp adapters move into Node-only utils subpaths; the standalone
adapter-app workspace is retired. Historical evidence referring to the old
package is retained as historical evidence, not current inventory. Browser-safe
utils imports do not load either optional peer.

### Ambiguous AI budget reconciliation

Independent reviewers can conservatively settle aged reservations at the full reserved token amount, with an incident/evidence reference and idempotent tenant-transactional accounting. Unknown usage is never refunded; late confirmed higher usage increases the charged amount. Legacy reservations without timestamps or actor metadata remain blocked for manual review. This is not provider-billing reconciliation.

### Persistent plugin activation and live search diagnostics

Host-configured plugin catalogs now expose tenant-specific, revision-fenced activation metadata and transactional audit records. A host may check `sdk.operations.pluginEnabled` in its trusted registry authorization callback. The console never installs or invokes arbitrary code. Durable Starter accepts a validated `SAPLINGS_STARTER_PLUGIN_CATALOG` array of id/version/description objects. The search diagnostic performs a bounded tenant-store query and returns status only; it is not verification of every external search provider.

### Authenticated CI metadata and report snapshot

The admin-only quality workspace can fetch a fixed host-configured GitHub repository's exact run/commit and allowlisted artifact metadata over an authenticated API. It supports browser-local ZIP digest matching. This authenticates metadata transport, not signing or automatic extraction of artifact contents. Starter report exports now provide a bounded, transactional, tenant-specific snapshot with explicit field projection, SHA-256 content digest and audit record; unrestricted domain/PII exports are not enabled.
