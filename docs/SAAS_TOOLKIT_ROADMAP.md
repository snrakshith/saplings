> **Historical planning baseline:** this document preserves the original roadmap and acceptance rationale, not the current engineering status. The current workspace inventory and implementation/evidence owners are linked from [docs/README.md](README.md). Use the [ADK delivery plan](ADK_DELIVERY_PLAN.md) for the original workstream IDs.

# SaaS toolkit improvement roadmap

This is a delivery backlog for the repository-level assessment of commit
`a0edee89`. A catalog entry or package export is not proof of production
readiness. The [readiness register](GAPS_AND_IMPROVEMENTS.md) and
[release validation](RELEASE_VALIDATION.md) remain the source for current
release blockers and evidence; the tasks below do not close those gates.

## Existing building blocks and package boundaries

The assessed baseline contained 28 publishable packages, including
`@saplings/adapters`, `@saplings/hooks`, `@saplings/observability`,
`@saplings/sdk/miner`, `@saplings/remote-config`, and `@saplings/realtime`.
The utility package already exposes a bounded JSON HTTP client, and the
Starter already uses React Query, routing, error boundaries and session
handling. These are starting points, not complete replacements for a typed
API client or full React SDK. Extend existing packages first; introduce a new
package only when it has a clear public contract, independent dependencies
or runtime, and an actual consumer.

## P0: secure and validate the foundation

- **SDK and tenant isolation:** design bounded, database-backed resource
  listing that preserves authorization, visibility, ordering and pagination.
  Compare behavior against the current implementation, and test two tenants
  on PostgreSQL under concurrent load before replacing it.
- **Identity and gateway:** validate Kingsman's OIDC flows, credential
  migration, signing-key rotation and revocation in the target deployment.
  Review Harbor's principal-header trust boundary and verify signed assertions
  in every consuming service before depending on them.
- **Release security:** pin CI actions to commit SHAs, require a frozen lockfile,
  and keep automation updates reviewable. Validate trusted npm publishing and
  provenance in the actual npm organization. Add enforced SAST, dependency,
  container and IaC scans only with maintained tools and actionable policy.
- **Testing and coverage:** establish measured per-package baselines, then
  ratchet thresholds. Add negative cross-tenant and privilege-escalation tests
  against production-representative roles and configurations.
- **Operations:** test backup restore and point-in-time recovery against agreed
  objectives. Audit PostgreSQL write serialization and transaction callers
  before narrowing locks. Validate staging rollout, TLS, access controls,
  observability and incident runbooks.
- **Infrastructure:** define the supported deployment topology and threat
  model before shipping reusable OpenTofu modules or production Helm charts.
  A template cannot substitute for account-specific security review.

## P1: developer productivity

- Define and test the browser, native and Node client contracts, typed errors,
  cancellation, authorization, versioning and compatibility. Assess whether
  `@saplings/utils/http` should evolve or a separate client is warranted.
- Design React authentication, permission, tenancy and flag bindings around
  real application use cases; avoid duplicating `@saplings/hooks`. Document
  server rendering, cache isolation and sign-out behavior.
- Evaluate forms, localization, grids, charts and state against existing
  ecosystem libraries before maintaining bespoke packages. Establish
  accessibility, RTL, performance and support requirements.
- Improve the existing CLI, console and Starter with a reproducible generation
  and upgrade path, a compatibility matrix and tested end-to-end examples.
- Expand observability, realtime, configuration, analytics, adapters and UI
  using their existing packages; include privacy, live-provider and device
  tests where applicable.

## P2: platform expansion

Assess collaboration, search, document generation, AI, offline synchronization,
and external integrations against concrete applications and operational costs.
For each, specify the contract, permissions, tenant boundary, persistence,
failure recovery, provider dependencies and ownership before adding a package.
Plan billing, entitlements, notifications, workflows, event contracts,
governance and administration as capabilities of their existing owners first.

## Acceptance and sequencing

Each delivery should identify an owner, supported runtimes, threat model,
backward compatibility, tests, operational evidence and documentation. Ship
independent, reviewable changes in the order above; keep unsupported features
explicitly marked and retain open production gates until their evidence is
reviewed. A security audit, recovery drill and production-equivalent testing
require external systems and cannot be completed by source changes alone.
