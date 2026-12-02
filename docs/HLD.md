# Saplings architecture — current overview

The current baseline is the merged source of 2 December 2026 (see [documentation guide](README.md)). The SDK is an in-process, tenant-aware library, not a hosted SaaS control plane.

```mermaid
flowchart TD
  Dev[Developer or AI agent] --> MCP[MCP and CLI]
  MCP --> Scaffold[Canonical starter scaffolds]
  Dev --> Console[Developer Console]
  Console --> Draft[Local revisioned drafts and reviews]
  Console --> API[Allowlisted application API]
  Scaffold --> App[Host application]
  API --> App
  App --> SDK[Saplings SDK]
  SDK --> Identity[Kingsman]
  SDK --> Gateway[Harbor]
  SDK --> Domain[Domain services and capability registry]
  Domain --> Store[Host-owned transactional store]
  Domain --> Workers[Jobs and outbox workers]
  Domain --> Adapters[Provider adapters]
  App --> Telemetry[Observability]
  CI[CI and release checks] --> Evidence[Source-bound evidence]
  Evidence --> Console
```

- The host owns application authentication, resource authorization, runtime state, credentials and deployment. Kingsman and Harbor are reusable packages.
- PostgreSQL and Valkey are durable deployment dependencies when selected; external side effects require idempotency and reconciliation.
- MCP and CLI are discovery and scaffolding entry points; [Starter](../starter/README.md) is the runnable reference and [scaffolds](../starter/scaffolds/README.md) are canonical profiles.
- The [Console](../console/README.md) supports discovery, drafts, local reviews and bounded application operations. It does not replace an approved deployment pipeline or own production data.
- The [package inventory](technical-specifications/package-inventory.json) lists current workspace manifests, not production certification. [Ownership](architecture/FEATURE_OWNERSHIP_V017.md) covers the original 182 feature IDs; additional toolkit packages have separate contracts.

See [LLD](LLD.md), [configuration](CONFIGURATION_REFERENCE.md), [security](SECURITY_DESIGN.md), and [release validation](RELEASE_VALIDATION.md).

## Historical v0.3 architecture baseline

```mermaid
flowchart TD
 App[Node / Express application] --> SDK[Single Sapling SDK + config]
 SDK --> Policy[Trusted context / Defender / authorization]
 SDK --> Registry[182 feature operation registry]
 Registry --> Domain[Accounts / Billing / Data / Analytics / Automation / Collaboration]
 Domain --> Store[Store contract: transaction and pagination]
 Store --> PG[Postgres + Drizzle]
 Policy --> Rate[Valkey or transaction-backed state]
 Registry --> Adapter[Explicit provider adapters]
 Adapter --> Services[Identity / Payments / Storage / Notifications / External services]
 Domain --> Jobs[Leased worker / Outbox records]
 SDK --> Scanner[Static / passive / trusted report scanner]
 Scanner --> Reports[JSON / SARIF]
```

SDK remains an in-process library; do not treat it as a deployed cloud control plane. Separate API and worker processes and reuse the same configuration. PostgreSQL is a shared state dependency. Valkey limits burst load on DB. Optional provider adapters isolate external service credentials and calls. Use application-specific domain schemas and resource-level access control, not only generic records. Generic store page uses ordered ID cursor; legacy list and reference analytics still use collection reads. Split high-volume analytics, search, queue and audit storage into dedicated providers as scale grows.


## v0.3 release additions

See [provider matrix](PROVIDER_MATRIX.md), [test plan](TEST_PLAN.md), and [release gates](GAPS_AND_IMPROVEMENTS.md) for current implementation, validation and limitations.

## v0.9.0 additions
See [engineering assessment and APIs](technical-specifications/ENGINEERING_090.md) for provider workflows, domain policies, retention, Stripe reconciliation, realtime ACK and quotas.
