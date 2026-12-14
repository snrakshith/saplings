# Saplings Starter

The [reference configurations and walkthroughs](examples/README.md) are maintained alongside the scaffold library, not as a separate root application. For a new application, prefer MCP `list_scaffolds` and `create_application`. The [canonical scaffold library](scaffolds/README.md) supplies the generated source, while this durable Starter is the runnable integration reference and CI fixture for the shared SDK and providers. Do not fork its internal demo workflows as production business logic.

Use these applications as the starting point for a Saplings project. The starter pairs a React and TypeScript frontend using Murphi UI and UI Core tokens with an Express API using the Saplings SDK. The developer console discovers the project in development.

## Shared infrastructure capability

After building workspace dependencies, use `pnpm infra:plan infra/workload.example.json` to preview a generic HTTP workload. Replace the illustrative image digest and adapt the health path and port to your application first. The command emits a plan, not a deployment. The durable Starter Helm workflow uses the shared chart at `packages/infra/helm/saplings-app` in the checkout. Generated applications receive their own chart from that canonical asset; migration, bootstrap and worker implementation remain application-owned. See [`@saplings/infra`](../../../../packages/infra/README.md).

## Run your first app

Fork or clone the repository. Use the Node version in `.node-version` and pnpm 10.11.0. Run these commands from the checkout:

```sh
cd templates/starter
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev` builds the Saplings dependencies and starts the API on port 3000 and Vite on port 5173. Open the [dashboard](http://localhost:5173/dashboard). In another terminal, from `starter/`, run `pnpm console` and unlock the [Developer Console](http://127.0.0.1:4178) with the token printed in that terminal. The local project is discovered automatically.

## Project layout

| Path inside `platforms/podium/templates/starter/` | What belongs there |
| --- | --- |
| `package.json` | Commands for development, builds, browser verification, the Console, and Docker Compose |
| `backend/src/config/` | Project identity, tenant, Kingsman realm, and Harbor routing policy for both profiles |
| `backend/src/http/`, `backend/src/features/` | Request policy and application routes such as the workspace profile |
| `backend/src/platform/`, `backend/src/services/` | Harbor and the HTTP adapters for Miner and Remote Config |
| `backend/src/deployment/` | PostgreSQL, provider adapters, worker, migrations, and telemetry |
| `frontend/src/app/`, `frontend/src/app/layouts/` | Router, lazy page registry, shared providers, error boundary, header, sidebar, content area, and footer |
| `frontend/src/features/`, `frontend/src/lib/`, `frontend/src/core/` | React feature screens, shared JSON client, and server-confirmed telemetry consent |
| `deploy/` | Dockerfiles, reverse proxy, and Compose settings |
| `scripts/`, `.env.example` | Local setup commands and the durable environment contract |

Set your project and tenant names in [the Saplings configuration](backend/src/config/project.ts). Local mode uses in-memory data and issues temporary author, reviewer, and member tokens in the API terminal. Durable mode runs the same app using PostgreSQL and Kingsman.

## Configure Kingsman and Harbor

The local SDK, Console discovery manifest, and durable app share typed platform definitions in `backend/src/config/kingsman.ts` and `backend/src/config/harbor.ts`. The durable profile uses production security checks in both staging and production. Kingsman derives the issuer and login redirect from `APP_ORIGIN`. Harbor derives its upstream and allowlist from the API's bound loopback port.

| Setting | Use |
| --- | --- |
| `SAPLINGS_REALM_NAME` | Overrides the default realm name derived from the project and tenant. Choose it before provisioning accounts because Kingsman stores users and sessions under the realm. |
| `SAPLINGS_OIDC_CLIENT_ID` | Sets the application client in the default policy and selects the operator client when supplying a realm file. Defaults to `starter-web` locally and `starter-console` in the durable profile. |
| `SAPLINGS_KINGSMAN_CONFIG_FILE` | Replaces the durable realm definition with a Kingsman RealmConfig JSON file. Its issuer must match `APP_ORIGIN/realms/<metadata.name>`. Keep production policy, disabled registration, brute-force protection, and an enabled public S256 client with the `APP_ORIGIN/login` redirect. |
| `SAPLINGS_HARBOR_CONFIG_FILE` | Replaces the durable gateway definition with a Harbor GatewayConfig JSON or YAML file. Target `127.0.0.1:<API port>` and route `GET /api/starter/catalog` to `/internal/api/starter/catalog`. Startup reads the catalog through the gateway before reporting readiness. |

To start custom files from the working defaults, run `pnpm build` in `starter/`, then print the deployment policies. Set the origin, port, realm, and client values for your deployment first.

```sh
node --input-type=module -e 'import { realmConfig } from "./backend/dist/config/kingsman.js"; console.log(JSON.stringify(realmConfig(new URL(process.env.APP_ORIGIN)), null, 2))'
node --input-type=module -e 'import { gatewayConfig } from "./backend/dist/config/harbor.js"; console.log(JSON.stringify(gatewayConfig(Number(process.env.PORT ?? 3000), "durable").config, null, 2))'
```

In Compose, mount the realm file read-only into bootstrap, the API, and the worker. Mount the gateway file into the API. Use paths inside the containers for the settings. Keep the signing key in its existing secret mount. The API route and access inventory is in the [backend guide](backend/README.md).

## Follow the Saplings packages through the app

| Package | Code and behavior you can try |
| --- | --- |
| [Middleware](../../../../packages/middleware/README.md) | Every API response gets an `X-Request-ID`. The profile requires server-verified identity before validating the request. |
| [Validations](../../../../packages/validations/README.md) | Workspace profile writes normalize a valid display name and reject unsupported fields or interests. |
| [Utils](../../../../packages/utils/README.md) | The profile route deduplicates interests before saving the member's preferences. |
| [Security](../../../../packages/security/README.md) | The API runs Defender preflight checks before body parsing. Durable requests are checked against the configured origin. |
| [Harbor](../../../../packages/harbor/README.md) | The durable SDK Catalog routes through an allowlisted loopback gateway and sends `X-Saplings-Gateway: harbor`. The local dashboard runs a separate Harbor route check. |
| [Hooks](../../../../packages/hooks/README.md) | React uses `useAsync` to load data and save the profile and `useDebounce` to search the SDK Catalog. |

Sign in on **Identity** and save a **Workspace profile** from **Settings** or the dashboard to exercise the request pipeline. Each save records a `profile.updated` audit event in the same transaction. Authors and reviewers can read recent events on **Activity**. The appearance setting stays in the browser across sessions. The local profile resets with the API process and the durable profile persists in PostgreSQL. For protected routes, the application retains ownership of the Kingsman session and Console bearer token.

## Onboarding and runtime coverage

| Area | Developer Console | Starter workflow |
| --- | --- | --- |
| Kingsman | Issuer, OIDC clients, advanced realm configuration | Read the actual issuer, keys, and clients |
| Harbor | Services, upstreams, routes, and advanced gateway configuration | Route a real request to the API through Harbor |
| Project and workspace | Workspace and project setup draft | Create and link workspace and project records |
| Feature flags | Rollout settings and SDK preview | Evaluate a flag for the configured subject |
| Product analytics | Event settings and SDK preview | Record and count a product event |
| Remote Config | Draft, review, publish, and restore JSON | Read a public welcome message and signed-in workspace settings |
| Miner | Saved reports, cohorts, targeted flags, and A/B experiments | Capture consented browser and server events, record exposure and conversion, and inspect results |
| File storage and media | Storage backend and test file draft | Upload and download a file with its media type |
| Payments | Provider, webhook, and credential reference | Create and replay an order through the local adapter |
| Billing and subscriptions | Plan, currency, entitlement, and quota | Create a plan, meter usage, and verify the entitlement |
| Notifications and webhooks | Channel, endpoint, and signing-secret reference | Send locally, sign a payload, and verify its signature |
| Workflows and background jobs | Job type, retry settings, and SDK example | Enqueue and process a registered job |
| Audit and activity | Audit review settings and SDK example | Write and read a tenant audit event |
| Data management and governance | Collection, retention settings, and SDK example | Import, export, and inspect the current legal hold |
| Provider operations | Driver kind, target, and idempotency key | Submit and reconcile with a local driver |

The eleven SDK setup areas each have a saved draft, an SDK integration example, and a staging checklist. The browser tests exercise all eleven domain forms and both platform editors. The starter also renders the full SDK feature catalog with its actions and runtime notes. The local dashboard runs thirteen guided checks. Remote Config and Miner have separate end-to-end flows. The catalog documents lower-level operations and provider-specific capabilities for applications to integrate as needed.

The starter workflows run on loopback against bounded local test data. The payment and notification checks use local adapters. The provider operation uses a local driver. The Identity screen links to OIDC metadata verification. The durable profile uses Kingsman to sign in with accounts stored in PostgreSQL. Provider callbacks and media transforms depend on the providers you configure. Use your application’s real authorization and persistence when adapting the routes.

## Try Remote Config and Miner

Open **Saplings Starter → Local workspace → Remote Config** in the console. Use the **Starter author token** printed in the API terminal to connect. Select `welcome`, edit the JSON to `{"message":"Welcome to your project"}`, save, and submit for review. Approval publishes that exact revision. Use the **Starter reviewer token** with **Switch operator** for a separate reviewer. A rejected draft can be revised. Restoring a published revision creates a new draft that goes through the same review.

Open [Remote Config and Miner](http://localhost:5173/services) in the starter to read the published welcome message. The `workspace` document has the same JSON shape and requires sign-in with the starter member token. The page revalidates every 30 seconds and clears signed-in settings on sign-out. Development defaults to a single operator. Start the API with `SAPLINGS_CONFIG_REVIEW=distinct-reviewer pnpm run dev:api` to require a separate reviewer locally.

In the console's **Miner** tab, connect with the author token. Save the default `starter-banner` feature flag. Select it in the `onboarding` experiment, then save and launch the experiment. In the starter, allow analytics, record a browser event, sign in with the member token, and record a server event. **Run experiment journey** evaluates the assignment and records exposure followed by `starter.completed`. Open **View results** in the console for variant exposure and conversion counts. Save a trend report for `starter.viewed` to see the browser event, or use funnels and retention to inspect a sequence. Use **Evaluate flag** in the starter to check the flag on its own.

## Run the durable stack

Install Docker with Compose v2 and OpenSSL. From `starter/`, run:

```bash
pnpm stack:prepare
pnpm stack:up
```

Open [the HTTPS starter](https://localhost:8443). Trust the generated development certificate `.starter/tls-cert.pem` in your local browser. The preparation command writes development-only secrets with restricted permissions and preserves existing files. It gives each checkout a separate Compose project and database volume. Set `STARTER_DB_PORT` in `.starter/compose.env` if your machine already uses port 5432. Read the local accounts from `.starter/accounts.json`. Sign in as **member** and queue a dashboard report to count consented visits from the last 24 hours. The dashboard shows the result from the worker. Visit **Services** to read config and send consented events. PostgreSQL persists the job, its result, sessions, config, and Miner data across API or worker restarts.

For the Console, start it in a separate terminal with the durable service target and the local certificate:

```bash
export NODE_EXTRA_CA_CERTS="$PWD/.starter/tls-cert.pem"
SAPLINGS_SERVICE_ORIGIN=https://localhost:8443 pnpm console
```

Use the project and tenant keys from `backend/src/config/project.ts` when adding or importing their workspace in the Console. Local discovery is only available in the local profile. Sign in to the durable Starter as **author**, choose **Create operator token** on the Identity page, and connect the console with that token. Repeat with **reviewer** for approval. By default, tokens expire after five minutes. They are revoked with the sign-in session. If you need author and reviewer sessions concurrently, use separate browser profiles.

To stop the local stack and preserve its data, run `pnpm stack:down`.

## Deploy the same application

- Use `SAPLINGS_STARTER_PROFILE=durable` and `NODE_ENV=production`. Set `APP_ORIGIN` to the public HTTPS origin. Terminate HTTPS at the web proxy and keep the API and database on a private network. Preserve the incoming Host when forwarding to the API. Restrict direct access to the API and its metrics.
- Supply a stable RSA PEM through `SAPLINGS_SIGNING_KEY_FILE` and a stable 32-byte hex `SAPLINGS_VISITOR_SECRET` from your secret manager. Use your deployment certificate, signing key, and account data. Local files generated in `.starter/` are development credentials.
- Run `node dist/deployment/migrate.js` in the API image with `SAPLINGS_MIGRATION_DATABASE_URL` for the database owner and `DATABASE_URL` for the `saplings_starter_runtime` role. The owner applies the Drizzle migrations and grants the scoped runtime role table access. Provision the runtime role separately if the migration account cannot create roles. Only supply the runtime URL to the API and worker. The API and worker verify that RLS is forced and that the runtime database role cannot bypass it.
- Run `node dist/deployment/bootstrap.js` with the runtime settings and `SAPLINGS_BOOTSTRAP_FILE` pointing to a protected JSON array of `{ "username", "email", "password", "role" }` accounts. Roles are `member`, `author`, or `reviewer`. Use unique users for author and reviewer. The bootstrap command skips matching accounts and leaves existing passwords intact. Remove the bootstrap file from the runtime environment after provisioning.
- Run `node dist/server.js` for the API and `node dist/worker.js` from the same image. Use `/health` for liveness and `/ready` for readiness. The worker processes the project’s jobs and runs Miner retention cleanup. The provider settings below connect the durable API to AWS or Cashfree. Use a provider sandbox and verify the deployed integration before accepting live traffic.

## Try local providers and observability

Start the same durable Starter with its provider and observability overlays:

```bash
pnpm stack:prepare
pnpm stack:up --providers --observability
```

- Sign in at [the Starter](https://localhost:8443) and open **Providers**. Upload, read, and delete a text object through the S3 adapter. Send a test message and read it in [Mailpit](http://127.0.0.1:8025). The provider overlay uses an S3 emulator, a local SMTP inbox, and Valkey-backed rate limits. It runs with the staging scope and preserves separate Remote Config and Miner data from the production scope.
- Queue a report from **Capabilities** and open [Grafana](http://127.0.0.1:3300). Sign in as `admin` using `GRAFANA_ADMIN_PASSWORD` from `.starter/compose.env` (run preparation again for an existing checkout). Open the shared Starter HTTP dashboard or, in Explore, choose **Tempo** for traces, **Loki** for structured logs, or **Prometheus** for metrics. Look for services `saplings-starter-api` and `saplings-starter-worker`. API responses carry an `X-Trace-Id` when tracing is enabled. The report worker continues the producer trace and logs the same trace ID. Prometheus receives `starter_http_requests_total` and `starter_worker_jobs_total`.
- Run `pnpm stack:down --providers --observability` to stop both overlays. The Grafana and Mailpit ports bind to loopback. The all-in-one telemetry stack is for local use. Point `OTEL_EXPORTER_OTLP_ENDPOINT` at your managed/private collector for deployments. OTLP uses HTTP/protobuf and accepts exporter headers through `OTEL_EXPORTER_OTLP_HEADERS`. The API also exposes its private `/metrics` endpoint.

## Connect deployed providers

| Integration | Settings and behavior |
| --- | --- |
| AWS object storage | Supply `AWS_REGION`, `S3_BUCKET`, and your workload's AWS credentials. Set `S3_KMS_KEY_ID` for a KMS-backed bucket. Upload, read, and delete use user-owned keys under a tenant namespace. AWS-hosted buckets can issue 60-second signed download links. |
| AWS notifications | Set `STARTER_NOTIFICATIONS=aws` and `SES_FROM` to a verified sender. The SDK adapter supports SES email and SNS SMS. The Starter sends a fixed email only to the signed-in account. Configure AWS sandbox permissions and sending limits before delivery. |
| Cashfree Checkout | Set `CASHFREE_CLIENT_ID`, `CASHFREE_CLIENT_SECRET`, `CASHFREE_ENVIRONMENT`, `STARTER_CHECKOUT_AMOUNT_MINOR` (INR paise), and a stable `SAPLING_ENCRYPTION_KEY` (32 bytes in Base64). Use `SAPLINGS_DEPLOYMENT_ENVIRONMENT=staging` with sandbox credentials. Register the HTTPS app domain and subscribe to success webhooks at `/api/webhooks/cashfree`. The Starter opens hosted checkout, verifies the raw callback, then reconciles verified provider status before displaying capture. Test with a sandbox merchant before enabling production credentials. |
| Durable rate limits | Set `VALKEY_URL` to a private TLS endpoint. PostgreSQL is the shared rate-limit store when Valkey is unset. |

Use separate databases, buckets, and credentials for staging and production. Managed object storage and email delivery require cloud IAM permissions. The app owns recipient and object access rules. Keep the provider credentials, signer, and encryption key in your deployment secret manager.

## Verify

From `starter/`, install Playwright Chromium with `pnpm exec playwright install chromium`, then run `pnpm verify`. The launcher builds the needed workspace packages and runs the local Chromium journey and Cashfree contract test. PR CI also runs the durable stack and checks Harbor routing, authenticated profile persistence, provider workflows, and telemetry.


## Frontend navigation and telemetry

The frontend uses React Router and loads feature pages on demand. The top-level `Providers` component owns the router, theme, TanStack Query client, session, locale, and error boundary. The session provider shares and invalidates request state after identity changes; `RequireSession` demonstrates a protected UI state on Activity and the profile-based Get started page. Projects can extend the onboarding page with their own requirements. Add routes in `frontend/src/app/routes.ts`; client navigation improves the experience but does not authorize requests. Server-side authorization remains mandatory.

Browser diagnostics are gated by the server-confirmed Miner analytics consent; the default is no collection. `VITE_TELEMETRY_URL` is an optional destination, and application owners should review the data and privacy policy before enabling it. Backend request instrumentation comes from `@saplings/observability`. For a local collector and Grafana, see `platforms/podium/templates/starter/examples/observability/README.md`.

The Settings page includes a small English/Spanish navigation example using `@saplings/utils/i18n`. It demonstrates locale persistence and fallback; application pages still need their own translations and review.

## Category applications

The starter exposes an optional typed category route and reusable signed-in category page. The canonical reference has no category configured; the generator supplies one static definition and registers the page. The route uses the same verified browser session, origin guard, SDK resource and audit transaction, and durable store as the starter. Each record is scoped to its owner inside the verified tenant. Reviewers are read-only. No arbitrary plugin path or request-supplied tenant is accepted.

## Mock providers and machine API

The generated Application page can exercise mock subscriptions, checkout and AI when SAPLINGS_SANDBOX=true is explicitly enabled in local development or durable staging. The sandbox uses a separate actor-derived ledger and does not register a mock gateway in the production payment runtime. The API category enables an author-only key administration route and scoped metering API; other categories do not enable it. Generated workspaces include the runtime tests and application Helm reference.
