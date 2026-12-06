# Console source structure

The console is organized by business capability, rather than by delivery batch. The
implementation modules below are the canonical location for maintenance. Existing
flat import paths are compatibility entry points (re-exports only); do not add
business logic to them. New code should import the domain implementation directly.

```text
console/
  deploy/                         Helm and deployment assets
  fixtures/                       Mock providers and acceptance fixtures
  ops/                            Backup and production evidence tooling
  storage-broker/                  Native storage broker
  template-governance/             Template governance contracts
  test/                           Browser and engineering regression suites
  src/
    contracts.ts                   Shared API contracts
    environments.ts               Environment definitions
    onboarding/                   Shared onboarding domain
    server/
      app.ts                       HTTP composition root
      index.ts                     Runtime entry point
      adapters/                    Adapter governance and probes
      applications/                Application lifecycle and project governance
      customers/                   Customer accounts and runtime
      infrastructure/              Inventory, deployment and governance
      persistence/postgres/        PostgreSQL repositories and migrations
      discovery/                   Repository and starter discovery
      middleware/                  Access, authentication and policy
      routes/                      HTTP route handlers
      setup/                       Setup drafts and previews
      tenants/                     Tenant configuration
    web/
      app/                         Application shell
      catalog/
        adapters/
        design/
        developer/
        infrastructure/
        quality/
        scaffolding/
        teams/
      services/
        ai/
        analytics/
        commerce/
        configuration/
        notifications/
        operations/
        runtime/
        storage/
        support/
      forms/                       Shared form primitives
      gateway/                     Gateway administration
      identity/                    Identity administration
      onboarding/                  Setup and onboarding
      projects/                    Project administration
      tenants/                     Tenant administration
      styles/                      Shared styles
```

## Maintenance rules

- Preserve the existing route contracts, authentication, authorization, state
  transitions, persistence schema and runtime behavior.
- Keep application and server composition roots stable.
- Place capability-specific implementations in the owning domain; shared
  contracts and genuinely cross-domain utilities remain outside feature folders.
- Do not introduce new batch-numbered implementation directories.
- Keep legacy module entry points until their consumers, including compiled
  integration tests and external scripts, have been verified. They do not
  contain a second implementation.
- The existing fixture, operational, deployment, and build entry points are
  intentionally unchanged. Remaining flat server utilities and source-tested
  helpers can be evaluated independently once runtime regression evidence exists.

## Validation before merge

From the repository root, after installing dependencies and building workspace
dependencies:

```sh
pnpm --filter @saplings/console run typecheck
pnpm run build:console
pnpm run test:console:fixtures
pnpm --filter @saplings/console run test:engineering:node
pnpm --filter @saplings/console run test:engineering:integration-fixtures
pnpm --filter @saplings/console run test:storage-broker
node --experimental-strip-types --test console/test/batch-8-*.test.mjs
```

Run the existing browser and PostgreSQL contract suites using their established
environment setup. Compare API behavior and authorization with the main branch;
a structural change does not by itself prove runtime equivalence.
