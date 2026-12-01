# __SAPLINGS_APP_NAME__

Saplings project-management development reference. The React UI connects to a loopback Node API.
Token-authenticated fixtures, SDK tenant/RBAC checks, project creation/listing, audit history,
a local subscription trial and in-app notification delivery are wired. The demo uses volatile
storage, cannot run in production, and does not collect payments.

## Workflow

1. Review docs/capability-evidence.json and exact-version declarations.
2. Wire the supplied Kingsman authorizer and PostgreSQL runtime factory to your host configuration.
3. Extend the existing project routes with domain-specific resource policies; use an Idempotency-Key for project creation.
4. Integrate billing plans, entitlements, provider subscription lifecycle and verified idempotent webhooks.
5. Connect the frontend form, grid and dashboard to authenticated endpoints. Keep tokens out of logs.
6. List tenant-filtered audit events and deliver notifications through durable workers.
7. Run Vitest/Playwright, source and dependency scanning, and negative tenant tests.
8. Adapt the bundled AWS, Helm and Kubernetes references; validate plans and obtain approval before apply.

Use the MCP tools configure_auth, configure_gateway, configure_billing, generate_quality_config,
generate_pipeline, generate_aws_infra, generate_helm_chart and generate_kubernetes to obtain
the canonical reference files. These are previews, not configured production resources.

## Local smoke

Run npm install and npm test in backend, then set PROJECT_DEMO_OWNER_TOKEN and
PROJECT_DEMO_VIEWER_TOKEN to distinct securely generated random values of at least 32 characters.
Run npm start in backend and npm install / npm run dev in frontend. Sign in with one of the
configured tokens; the owner and viewer belong to separate tenants. Do not expose the demo externally.
Verify npm versions exist before installing. No generated command executes automatically.

## Durable integration path

The generated `backend/durable-runtime.mjs` composes the existing DrizzleStore and Kingsman verifier with the same HTTP routes. It is a host-wired factory, not a production launch script. Apply the adapter SQL migrations using a separate owner role; provision a non-owner, non-BYPASSRLS runtime role and enable TLS on the database connection. The factory checks runtime role and forced RLS via `store.health()` before exposing a server. It has no fallback to memory. Supply a configured Kingsman identity, explicit realm/tenant, audience, client ID and dedicated access scope, plus a trusted current membership lookup returning only the supported application permissions. Missing, revoked, wrongly scoped or unauthorized credentials fail closed. For multiple realms, route through a trusted host configuration rather than accepting tenant headers.

The factory requires a trusted tenant-bound plan resolver. By default, the shared in-app inbox adapter persists notifications in PostgreSQL, isolates recipients within each tenant, and retains the latest 100 messages per recipient (oldest is evicted on insertion). The local fixture uses the same adapter with an in-memory store. For external delivery, prefer the optional durable outbox described below, or supply both a custom notification adapter and its tenant-bound inbox callback. Without the optional outbox, this bounded reference inbox is not a guaranteed delivery service; review retention, privacy and delivery semantics before release. One-time payment processing and object storage are disabled; optional recurring billing is described below. Before binding the HTTP server, configure trusted TLS ingress, pre-authentication IP limits, security headers, request limits, monitoring exporters, retention, durable provider operations and deployment evidence. The `/health` route is liveness only; use `/ready` for the SDK database readiness check. Close the runtime on shutdown; repeated close calls share the same promise. Never use the development fixture for production.

## Request policy and instrumentation

Both supplied runtime launch paths use the SDK StoreRateState: 120 authenticated requests per actor and 1,200 per tenant per 60-second window. PostgreSQL shares the counters across replicas; the development store is process-local. A failed counter operation returns 503, and a limit returns 429 with Retry-After. Ingress must still constrain unauthenticated traffic and direct API access. The production worker prunes one bounded page of expired rate windows or alert cooldowns per tick, rotating across all security shards. It rechecks expiry transactionally so renewed windows are preserved. Monitor cleanup lag and size; tune worker throughput to traffic.

For POST /api/projects, pass a stable Idempotency-Key (1–128 ASCII letters, digits, dots, underscores, colons or hyphens). The resource, audit event and saved result commit in a single store transaction. Replays recheck permission; a different normalized name with the same key conflicts. The browser retains the key while retrying the same pending name; clients must persist their own keys across reloads if required. The durable runtime requires a key for every project creation; only the loopback development fixture supports legacy keyless clients. Opt in to response payload compaction using the host option responseRetentionDays (1–3650). The worker retains key fingerprints permanently, and late retries return 409 rather than repeating a mutation. Legal holds prevent compaction; older receipts without operation metadata remain untouched. Default is no compaction. Clients must reconcile an expired response instead of inventing a new key.

Both runtime paths use the existing Saplings HTTP instrumentation with bounded route names, generated request IDs, status, duration, and structured logs. Tokens, raw URLs and request bodies are not logged. Configure a host OpenTelemetry SDK and exporter before opening the durable runtime to collect metrics and traces; instrumentation alone does not provision a collector.

## Browser sign-in

The durable runtime accepts an optional browser configuration with origin (exact HTTPS public
origin), encryptionKey (32-byte Buffer from the secret manager, shared by replicas) and
clientSecret (confidential Kingsman client credential). Register origin + /api/auth/callback
as the exact redirect URI and enable Authorization Code with S256 PKCE and the application
scope. Configure the Kingsman issuer browser login handler separately. The app uses server-side
code exchange and verifies the access token through the existing authorizer; the ID token is
not used. HttpOnly Secure host-only cookies carry opaque handles, not tokens. One-time flow
records and encrypted short-lived access tokens reside in the tenant store. Cookie-authenticated
mutations require the exact Origin. Logout deletes the shared session and attempts access-token
revocation. Optional refreshSessionSeconds (1–28800) enables encrypted rotating refresh tokens with a fixed maximum browser lifetime. The issuer must enable refresh grants. A durable single-use claim prevents concurrent replicas from rotating the same token; an ambiguous refresh fails closed and requires sign-in, not blind retries. Logout revokes access and refresh tokens. Set issuerSessionLogout=true only when the application is authorized to end the entire Kingsman issuer session across clients. The confidential-client-bound revokeClientSession method revokes the verified token's session, not a caller-supplied session ID. The issuer's browser cookie/UI cleanup remains host-owned; the server-side SSO session is invalidated. Rotate the encryption key by
invalidating existing sessions. Schedule expiry cleanup of project-browser-flows and
project-browser-sessions, and rate-limit login/callback at ingress. Without browser configuration,
the durable API remains bearer-only and the frontend does not offer demo token entry.

## Same-origin TLS ingress

The generated deploy/nginx.conf serves the built React files and proxies API calls to the private
api:3000 service, requires TLS certificates mounted at /run/project, adds security headers and
bounds unauthenticated requests before authentication. Callback access logging is disabled.
For EKS, keep the API service private, use a restrictive NetworkPolicy, and enforce a trusted
client-IP policy at the load balancer. Nginx limits are per edge replica; use an AWS WAF or other
shared edge policy for fleet-wide abuse controls. Mount trusted certificates, never commit keys.
Validate this config against the chosen container and run a TLS and load smoke test before release.

## Durable notification delivery

Set externalDelivery to a trusted async callback to enable external delivery alongside the in-app
inbox. The inbox insertion and outbox event are written in the same tenant transaction. Run
runtime.deliveryTick() in an independent worker process with the same database, identity and
configuration. The SDK relays outbox events into leased durable jobs, retries with backoff and
marks exhausted jobs dead. Monitor pending, relayed and dead events; use the SDK operator-only
requeue service for reviewed failures. The callback receives tenantId, recipientId, body,
idempotencyKey and AbortSignal. It must resolve the verified contact and notification preferences
from trusted tenant records, honor cancellation and deduplicate by the stable delivery key.
External effects are at-least-once, not exactly-once. The inbox status describes local persistence,
not external delivery. Set retention and privacy policies for the outbox and job payloads.
The external callback is optional; no external messages are sent by the default runtime.

## Opt-in Stripe recurring billing

Configure recurringBilling with a secret-manager token callback, a trusted tenant/customer
mandate resolver, the Stripe webhook signing secret and an intervalDays value (fixed days,
not calendar-month billing). This activates the existing SDK StripeRecurringGateway and
StripeRecurringWebhook; one-time payment orders remain disabled. Provision paid plans and
obtain verified off-session consent in a separate hosted payment-method setup flow. No card
data enters this application. An authorized billing administrator can enable a recurring
schedule after creating a trial, or cancel it. Plan prices and customer identity come from
trusted tenant records. A cancellation stops future attempts; an in-flight charge may still
settle and requires reconciliation.

Register POST /api/webhooks/stripe for the configured Stripe account and tenant. The raw-body
signature is checked by the SDK before reconciliation, and events are deduplicated. Webhooks
wake verified provider polling; they never mark invoices paid from payloads alone. Run
runtime.billingTick({ scheduleAfter, attemptAfter }, signal) in a supervised worker and persist
or rotate returned cursors. Track errors, pending attempts, requires_action and exhausted
retries. Do not activate live billing without sandbox verification, mandate onboarding,
customer communication, tax/pricing policies, and operator approval. The default remains off.

## Production launcher and worker

Run npm run start:production or npm run worker with NODE_ENV=production,
PROJECT_HOST_MODULE set to an absolute read-only module path, and OTEL_EXPORTER_OTLP_ENDPOINT
set to your trusted collector. The host module default export is an async function returning
openDurableProjectRuntime options (databaseUrl, authorization, planForTenant, and optional browser,
recurringBilling, externalDelivery) plus optional close(). The module owns identity initialization,
verified membership, secrets and provider configuration; do not accept it from a request.
The launcher never starts the demo fixture. API listens on 3000; worker exposes only health and
readiness on 3001. The supervised worker runs outbox, billing and bounded expired-session cleanup.
SIGTERM drains the runtime and flushes OpenTelemetry logs, traces and metrics. Worker cursors
rotate in memory; restart safely replays SDK idempotent state transitions. Use one dedicated
worker initially and review throughput and lease behavior before scaling. Configure collector
TLS/credentials and alerts for worker failures and stale readiness. The telemetry module uses
the same Saplings instrumentation as the rest of the repository.

Generate and review package-lock.json in both backend and frontend after the exact package
versions are published or provided from your private registry. Build the API from backend/
and the edge using deploy/edge.Dockerfile from the application root. Pin approved image digests
and scan both containers. Supply the host module and certificates at runtime, not in image layers.

## Kubernetes and AWS deployment reference

The generated deploy/kubernetes.yaml defines separate API, worker and TLS edge deployments,
internal ClusterIP services, private API/worker ingress policies, readiness/liveness probes,
resource limits, non-root containers and disruption budgets. Review and render into a dedicated
namespace. Replace example.invalid images with reviewed ECR image digests. Create the runtime
Secret through your approved secrets delivery process, the project-host ConfigMap from reviewed
non-secret module source, and the project-edge-tls Secret with a trusted certificate. ConfigMap
changes require a controlled rollout. Do not put credentials in the host source. Use a distinct
least-privilege database runtime role and a separately approved migration job. Enable EKS network
policy enforcement; the reference restricts ingress only, so add destination-specific egress
policy or security groups for RDS, identity, telemetry and approved providers. The services do
not create a public load balancer. Attach an approved AWS ingress/NLB, DNS and WAF or equivalent
edge controls; review client-IP preservation and TLS termination. For multi-AZ deployments add
zone spread/affinity according to actual capacity. Run server-side dry-run and rollout tests.
The optional AWS reference supplies VPC/EKS/RDS/Valkey foundations; no infrastructure is applied.

Import deploy/grafana-dashboard.json and deploy/observability-rules.yaml into the existing
collector/Prometheus/Grafana reference stack. The expressions assume standard OTLP-to-Prometheus
metric and label translation; verify names/units in the actual collector, configure routing and
thresholds, and exercise alerts before promotion. Restrict dashboard/collector access. The API
and worker never include tenant IDs, secrets, tokens or request bodies in metric dimensions.

The optional deploy/egress-policy.example.yaml restricts API/worker and edge egress.
Replace documentation-only CIDRs with the approved database and HTTPS egress destinations,
and validate actual DNS/collector labels and ports. Use a trusted egress proxy or FQDN-aware
network policy for dynamic provider addresses; do not allow unrestricted outbound traffic.
The optional AWS reference can attach a regional WAF to an existing ALB via project_alb_arn.
Do not apply either reference without staging connectivity and load validation.

For email/SMS, compose createVerifiedNotificationDelivery from backend/notification-delivery.mjs
with the existing Saplings AwsNotificationsAdapter (or another approved adapter) and a host
resolveContact callback. The callback must resolve the current tenant and recipient, verified
address, channel and consent at delivery time. Absent, unverified or opted-out contacts are
suppressed. Adapter acceptance is not proof of recipient delivery. SES/SNS do not guarantee
deduplication by the application delivery key; duplicates remain possible after ambiguous sends.
Use workload identity and provider timeouts, verify sending identities and sandbox restrictions,
and review delivery, bounce and complaint operations before activation.

### Hosted payment mandate setup

Optional recurringBilling.onboarding (origin, customerForTenant and allowLive=false)
enables Stripe-hosted Checkout setup. The trusted host must bind an existing Stripe customer
to the configured tenant; the browser never selects the customer or payment method. The
billing administrator reviews exact amount (minor currency units), currency and billing interval,
records consent, and completes card setup at Stripe. The return route verifies the Checkout
Session and successful off-session SetupIntent using server-side provider reads; schedule
activation requires a matching consent receipt. Setup itself does not create a charge.
The optional flow defaults to test credentials. Review customer terms, mandate revocation,
regional compliance, webhook delivery, and sandbox evidence before approving live use.
Ambiguous setup creation fails closed; review the provider before creating another attempt.

Use deploy/ACCEPTANCE.md and the optional deploy acceptance-browser test for staging
promotion. The script requires explicit disposable-staging confirmation and two separately
authenticated browser states. No live environment is touched by generation or default CI.
