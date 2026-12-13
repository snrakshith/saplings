# Migration and engineering closure

## Source preservation

| Product | Original path | Copied path | Git tree |
| --- | --- | --- | --- |
| Siza | apps/siza | sap/reference/siza | a71cb919b4b56a0e0c1aaf8bcf14e94dbc3fa7a6 |
| Podium | platforms/podium | sap/reference/podium | c37ba46b54140246e4bdab5da92217c783f0fdda |
| Harbor | platforms/harbor | sap/reference/harbor | 0f531f26e8990caa9c782c7abfd1a25c37ae3f02 |
| Kingsman | platforms/kingsmen | sap/reference/kingsmen | 83d0a9c9d5f86b904225f19a676d13e648bc1a94 |
| Pigeon | platforms/kingsmen/pigeon | sap/reference/kingsmen/pigeon | 66432ce6e29f4cb227fe57e351e87d881aa80e2c |
| Pulse | platforms/pulse | sap/reference/pulse | e941c043e0a148bb1f1cf877181643e48ab4b69f |
| Kubera | platforms/kubera | sap/reference/kubera | e6d5de3bdcb85e2fc1bd2604a66fc48c7e3186bf |

Atlas remains at its original path and is not copied. The copies may include legacy relative imports, workspace declarations, and runtime-specific dependencies; they are not independently qualified.

## Closure tracker

| Track | State | Remaining work |
| --- | --- | --- |
| Foundation | Partial | Lockfile, typed contracts, integration tests with Mongo, CI isolation, browser tests |
| Shared identity | Planned | OIDC/session, tenant RBAC, permissions, tenant-scoped indexes and auditing |
| Siza | Partial | Config compatibility, DCS, CMS, Forma, LMS, TaskMaster, Vaulta, Content Studio, Web Builder, Business Suite; port child services to routers |
| Podium | Copied | Port web shell, project APIs, delivery workers, storage, persistence and templates; inventory SQLite/Postgres contracts |
| Harbor | Copied | Mount admin and gateway routers behind authorization; preserve streaming, metrics and wildcard precedence; migrate models |
| Kingsman | Copied | Replace existing datastore with Mongo repositories; migrate policies, identity and UI; enforce permissions across modules |
| Pigeon | Copied | Replace Drizzle/Postgres with Mongo, maintain outbox idempotency and provider semantics; port worker and UI |
| Pulse | Partial | Replace remaining SQLite queries, migrate flags, analytics, errors, experiments and SDK contracts; project credentials and identity |
| Kubera | Copied | Replace Drizzle/Postgres, preserve integer money, ledger integrity, webhook deduplication and transactional invariants; port workers and UI |
| Qualification | Planned | Inventory every route, screen, contract and worker; map old-to-new; run original/new parity, concurrency, security and migration tests |

For relational conversions, use explicit unique indexes, transactional boundaries (replica set where required), and reconcile counts and invariants before any data cutover. No live migrations are authorized. Do not mark a product complete until all routes, screens, permissions, workers and persistence behaviors are proven. Keep original source trees byte-identical; change only sap during this PR. Root CI may scan copied reference trees; confirm before merge and isolate only with an explicitly scoped follow-up if required.

Tests included for validation and module inventory; no claim of runtime build, integration, CI or production qualification.
