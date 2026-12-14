# Console source structure

The console is organized by business capability, rather than by delivery batch. The
implementation modules below are the canonical location for maintenance. Existing
flat import paths are temporary compatibility entry points (re-exports only).
Use canonical domain implementations and remove wrappers after internal callers migrate.
See [layout closure](LAYOUT-CLOSURE.md) for the repository-wide reconciliation procedure.

```text
platforms/podium/
  docs/                           Architecture and acceptance records
  templates/                      Application templates and starter/scaffold library
  deploy/                         Helm and deployment assets
  tools/
    backup/                      Database snapshot and recovery tooling
    identity/                    Host-only native configuration export
    acceptance/                  Live acceptance and production evidence
      production-evidence/
  runtime/
    storage/                     Independently deployable native storage broker
    flow/                        Preserved delivery runtime integration input
    altair/                      Preserved data runtime integration input
  shared/
    templates/                   Build-independent template governance and contracts
  tests/                          Browser and engineering regression suites
    fixtures/                     Mock providers and acceptance fixtures
  src/
    contracts.ts                   Shared API contracts
    environments.ts               Environment definitions
    onboarding/                   Shared onboarding domain
    server/
      app.ts                       HTTP composition root
      index.ts                     Runtime entry point
      adapters/                    Adapter governance and probes
      catalog/                     Component catalog, discovery and reference feedback
      governance/                  Access policy, managed grants and resource ownership
      teams/                       Developer teams and team scorecards
      settings/                    Personal settings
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
      app/                         Stable application and console composition roots
        auth/                      Console unlock and sign-in UI
        navigation/                Sidebar, navigation groups and branding
        overview/                  Platform overview and directory/reference search
        workspace/                 Project/environment scope resolution
        organizations/             Organization administration
        governance/                Access preview, managed grants and console audit
        settings/                  User preferences and sessions
        customer/                  Customer-facing portal and runtime controls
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
        runtime/                   Harbor runtime management
      identity/                    Identity administration
        runtime/                   Kingsman runtime administration and redirects
      onboarding/                  Setup and onboarding
      projects/                    Project administration
      tenants/                     Tenant administration and tenant creation
        workspace/                 Tenant shell, loading and shared tool navigation
        configuration/             Native configuration, environment drafts and promotion
        runtime/                   Runtime directory, inspection and tenant lifecycle
      components/                  Shared feature-level presentation primitives
      styles/                      Shared styles, including sidebar layout
```

The previous `ops/`, `storage-broker/` and `template-governance/`
paths contain compatibility entry points only. Migrate all internal CLI invocations and imports to the canonical locations before
removing the compatibility paths. No external compatibility requirement exists. The storage
broker is independent of the console HTTP process; template governance stays
outside the TypeScript output tree so both emitted server code and source tests
can load the same ESM implementation. Standalone Node test suites use the
`.suite.mjs` suffix; the old `.test.mjs` paths preserve existing discovery without
running a second copy of the same suite.

## Maintenance rules

- Preserve the existing route contracts, authentication, authorization, state
  transitions, persistence schema and runtime behavior.
- Keep application and server composition roots stable.
- Place capability-specific implementations in the owning domain; shared
  contracts and genuinely cross-domain utilities remain outside feature folders.
- Do not introduce new batch-numbered implementation directories.
- Remove legacy module entry points once their internal callers, including compiled
  integration tests and operational scripts, have been migrated. They do not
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
node --experimental-strip-types --test platforms/podium/tests/batch-8-*.test.mjs
```

Run the existing browser and PostgreSQL contract suites using their established
environment setup. Compare API behavior and authorization with the main branch;
a structural change does not by itself prove runtime equivalence.

## Finding a feature quickly

| Feature | Canonical frontend location | Backend location |
| --- | --- | --- |
| Sidebar | `src/web/app/navigation/` | Application composition and existing policy |
| Workspace scope | `src/web/app/workspace/`, `src/web/tenants/workspace/` | Existing project and tenant routes |
| Kingsman | `src/web/identity/` | Existing identity and tenant routes |
| Harbor | `src/web/gateway/` | Existing Harbor runtime and tenant routes |
| Environments | `src/web/tenants/configuration/` | `src/server/tenants/` |
| Guardian | `src/web/catalog/quality/` | Existing security evidence and scorecard routes |
| Teams | `src/web/catalog/teams/`, `src/web/app/organizations/` | `src/server/teams/` |
| Access and grants | `src/web/app/governance/` | `src/server/governance/` |
| Catalog | `src/web/catalog/` | `src/server/catalog/` |
| User settings | `src/web/app/settings/` | `src/server/settings/` |
| Customer portal | `src/web/app/customer/` | `src/server/customers/` |
| Remote Config, Miner, Operations | `src/web/services/` | Existing application service routes |

Sidebar and tenant tab destinations share one typed navigation registry. The
sidebar does not grant authorization. The top-level workspace selection remains
the source of truth for project, tenant and environment. Compatibility entry
points remain only during the internal migration; do not add new aliases.

The current reorganization moves 43 frontend modules and 12 server modules
into capability folders. HTTP route registration, database migrations, build
entry points, operational scripts and the existing independent storage/template
packages are unchanged. Some server root modules remain intentionally stable.

## Template ownership

The canonical template source is `platforms/podium/templates/`. Its internal scaffold layout and public package names are unchanged. The repository-root `templates` symbolic link is a temporary internal migration path, not a second source tree. Keep independent runtime, deployment, fixture and test entry points stable until their consumers are verified.

## Delivery and data consolidation

See [engineering roadmap](FLOW-ALTAIR-ROADMAP.md). The scoped discovery API and tenant tabs use the existing Podium authorization and project/tenant/environment selection. The relocated runtimes are not wired for live operations; independent workers remain a required boundary.


For Flow/Altair consolidation, use the canonical request types and scoped SDK under `@saplings/types/delivery` and `@saplings/sdk/delivery`. The old standalone execution trees have been retired under the greenfield decision; original documentation is preserved in [historical references](reference/README.md). No standalone clients or legacy data migration are required. Run `pnpm run verify:podium-delivery-parity` from the root to verify the workspace boundary and build/regressions.
