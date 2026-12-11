# Saplings application templates

The canonical mature application lives in [starter/](starter/README.md). It owns the React UI, Express API, Kingsman session, Harbor, PostgreSQL, worker, provider, observability, Remote Config and Miner reference runtime. Category templates add their own domain logic and tests, not copies of the starter.

## Generate an application

```bash
sapling templates list
sapling create --template internal-enterprise-tools --name acme --path ./acme --confirm
```

Internal Enterprise Tools and API-as-a-Service default to the mature starter foundation. The API profile includes an author-only machine-key administration shell. Generate the original bounded API-only or web reference with `--foundation local`. Native mobile defaults to a persistent local JSON workspace, with feature-grouped TypeScript screens and an optional connected API. Native production authentication remains open. All generators use the same category source and monorepo layout. MCP accepts the optional `foundation` argument; the Developer Console previews the default. The starter source manifest deliberately excludes local credentials and compiled artifacts.

The starter-backed app adds a signed-in Application page and category API using the same SDK, session and datastore. It includes Docker Compose, migration, worker, provider and observability source. Local mode uses demo credentials; durable mode requires configured infrastructure and provider verification. Live payments, AI, production identity, native device builds and product-specific workflows still require application-level acceptance.

The canonical lowercase directory is `platforms/podium/templates/starter/`. The standalone project-management, white-label-saas, ai-saas, b2b-saas, b2c-saas, data-analytics-saas and enterprise-saas categories have been removed; the separate project-management starter scaffold remains available.

The generated mature app's `pnpm test` runs the category domain tests and the starter category API security/replay regression. The repository also builds a representative generated web app using its installed checkout dependencies. Clean installation from a registry and a deployment of the generated app remain separate acceptance gates.

## P0–P2 implemented reference paths

- Opt-in local and staging mock subscription, invoice, checkout and AI journeys; production refuses sandbox mode and simulation ledgers are isolated by tenant and actor.
- API profile uses SDK key creation, hashed secret verification, revocation, atomic default quotas and idempotent metering. Sign in as author to create a scoped key; send the bearer key to `/api/v1/usage` with a stable idempotency key for writes.
- Owner-managed category transitions and loaded-record status summaries, with category onboarding guidance. Request withdrawal is not approval; review decisions do not authorize external payments.
- Generated CI runs locked installation, domain/runtime tests, builds, dependency audit and secret scanning. Mature profiles include application Helm and the AWS OpenTofu baseline. Cloud deployment and native device tests are separate gates.

Run `SAPLINGS_SANDBOX=true pnpm dev` for simulated provider workflows; durable staging requires `SAPLINGS_DEPLOYMENT_ENVIRONMENT=staging SAPLINGS_SANDBOX=true pnpm stack:up`. Real credentials are never required by these simulations.
