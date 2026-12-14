# SAP unified application — source-first consolidation proposal

**Scope:** PR #149 against main. Greenfield; no downstream compatibility obligation. Preserve original platforms and Atlas exactly as they are; no live data migration or production deployment.

## Decision
One React application, one Express process, one MongoDB connection/database, seven independently owned product modules. Copy existing components, controllers, business rules, contracts, styles and tests first; adapt boundaries instead of recreating features. Existing SAP-native implementation must not be overwritten with incompatible legacy code. One shared identity, session, API client, navigation, validation, audit and job infrastructure. No old runtime proxy, separate database or embedded legacy app.

## Canonical structure
```text
sap/
  ui/app, ui/components, ui/modules/{siza,podium,harbor,kingsman,pigeon,pulse,kubera}
  server/app, server/db, server/identity, server/modules/{siza,podium,harbor,kingsman,pigeon,pulse,kubera}
  shared/                 # common contracts; product-specific reusable logic
  templates/              # inert Podium-generated application sources
  tests/                  # native tests plus source fixtures to adapt
  scripts/                # SAP scripts plus source tools to adapt
  docs/                   # proposal, tracker, original source documents and manifests
  package.json, package-lock.json, tsconfig.json, vite.config.mjs
```
The relocation places original code under each product's `_source/` subdirectory rather than overwriting already qualified native files. This is temporary within the intended UI/server/shared folders, not a separately installable workspace. Those files are not runnable SAP functionality yet. Move the original implementation out of _source as its imports/dependencies are adapted; reuse an existing native implementation only after behavior comparison. Delete duplicates only with evidence and update the source manifest to record original SHA, adapted destination, replacement or test evidence. Never import from _source or original platform roots in active code. Original copied docs, tests and template payloads are verification inputs, not extra server entrypoints. Keep security scans on all source.

## Migration procedure per capability
1. Map original route, UI component, business rule, data schema, dependencies and tests to canonical target paths.
2. Copy or move existing reusable source, replace root layout/client/router with SAP shared primitives; preserve behavior and accessibility.
3. Replace legacy persistence with MongoDB collections scoped by authenticated tenant, unique indexes, optimistic revisions and transactions for cross-record invariants. Validate input at API boundaries, deny unauthorized operations and audit mutations.
4. Register native routes and screens, consolidate duplicate shared functionality only after comparison; no old listeners, demo credentials, independent auth or SQL runtime.
5. Port original tests and add role, tenant, conflict, failure and browser coverage. Mock external providers explicitly and label live qualification separately. Remove the temporary copy only after evidence and provenance are recorded.
6. Run SAP qualification and repository CI/DevSecOps. Do not mark a batch complete on copied file counts, mock alone, or unexecuted tests.

## Product responsibility and interoperation
Siza owns business workflows; Podium developer projects/templates/delivery; Harbor API gateway/policies; Kingsman identity and access; Pigeon notifications; Pulse analytics and experiments; Kubera commerce and billing. Share identity/tenant and audit through server services, use transactional outbox for durable cross-product effects; use service interfaces instead of internal HTTP calls. Provider-specific credentials stay in secret management; no network side effects enabled by copying.

## Engineering batches
| ID | Scope | Dependency |
| --- | --- | --- |
| C01 | Canonical folders, source provenance, exhaustive registry and migration guard | None |
| C02 | Siza original functional parity | C01 |
| C03 | Podium original functional parity | C01 |
| C04 | Harbor gateway and policy parity | C01 |
| C05 | Kingsman and Pigeon identity/delivery parity | C01 |
| C06 | Pulse analytics/experiment parity | C01 |
| C07 | Kubera commerce/billing parity | C01 |
| C08 | Cross-domain closure, duplicate removal, security and qualification | C02–C07 |
Independent batches may be implemented in parallel with clear collection and shared-contract ownership. Coordinate shared-service changes centrally.

## Definition of done
No unadapted _source code remains unless specifically documented as a non-runtime retained artifact; original functionality mapped and qualified with tests; only one runtime entry point each for UI and API; one Mongo authority; all modules registered; no hidden compatibility imports or duplicate services; source manifests and tracker updated; originals unchanged; required CI, security and SAP gates pass. Separate local/mock qualification from live provider verification. Production release remains explicitly blocked until deployment and external provider gates pass.

See [execution tracker](SAP-CONSOLIDATION-TRACKER.md) and [historical migration](MIGRATION.md).
