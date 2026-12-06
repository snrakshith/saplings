# Batch 18 — team access and durable storage
Base d766629b6a2d4105221ae9a2f1a62898cda107ec. Scope: IDP-04-044,045,047,048,049,050 and IDP-05-009–017.
Team admin UI, scoped access review, invitation controls and one-time session rotation reuse existing routes and policies. Managed and configured (static and introspection subject-grant) evidence is scoped to team principals and the selected project, and excludes credentials. External IdP group membership is not queried.
SQLite migration ledger covers Batch 18 additive migration, preserves existing schema and refuses downgrade. Shared SQLite rate limit replaces process-only ingress limiter. Shared hosting validates required settings but deliberately refuses remote bind until production repository and remote ingress security are accepted. Keyring supports versioned ciphertext and explicit legacy key selection; do not discard legacy keys until old records expire.
No CI changes. Integration and tests follow in Batch 18 branch. No tracker closures.

Second implementation commit: host-injected PostgreSQL driver contract, transaction/migration runner, project/tenant/grant/release storage, atomic rate limit and encrypted async browser state. Browser auth accepts either synchronous SQLite or async durable state; provider introspection is rechecked before rotating the opaque session ID. No refresh token is introduced; expiry is unchanged. PostgreSQL adapter is not a complete replacement for the existing ConsoleStore, has separate tables, and is not selected in production startup; domain governance from other batches and data migration remain integration work. PostgreSQL rate windows need a scheduled retention cleanup in production. Shared mode is still fail-closed. Team browser script and native Vitest/PG contract added. No live PostgreSQL or Playwright runtime available here. 

## Executed verification
Node v22.16.0, real node:sqlite and AES-256-GCM, focused local harness (manually copied implementation logic with TS types stripped; full workspace not cloned): 4 tests passed, 0 failed.
- Additive migration, atomic rollback on failure, downgrade denial, original data preserved.
- Legacy AES-GCM payload decryption, versioned key rotation and wrong-key/scope rejection.
- Shared rate limit across two independent SQLite connections.
- Two worker threads racing session rotation: exactly one succeeds, old session cannot be replayed, replacement is consumed once.

Added compiled-store worker acceptance for invitation, session rotation and generic CAS (console/test/workers-batch18.mjs); not executed in workspace. Added UI role creation and public configured grant evidence. Native tests: pnpm exec vitest run tests/console-batch18.test.mjs tests/console-browser-state.test.mjs tests/console-browser-auth.test.mjs tests/console-developer-teams.test.mjs tests/console-developer-teams-api.test.mjs. After build: node console/test/workers-batch18.mjs and node console/test/browser-batch18.mjs. The live PostgreSQL contract accepts a host-supplied pool; run against disposable test DB only. No pg server or pnpm available and GitHub cloning DNS fails here. 
Remaining: all Console domain services still use SQLite; PostgreSQL repository uses separate schema and is not a full runtime replacement; shared hosting deliberately refuses remote bind; repository-native typecheck, Playwright and live PostgreSQL acceptance pending. SQLite migration ledger tracks Batch 18 additive migration only, not historical schema bootstrap. No tracker rows marked closed.

## PR #100 PostgreSQL platform governance follow-up

PR #100 1515799: typed async PlatformRepository boundary and PostgreSQL implementation for platform read/save/review/promotion submitted. Active Console routes remain on synchronous SQLite ConsoleStore; full repository contract adoption and single-source runtime cutover remain development.

PR #100 1515799: added PostgreSQL platform draft CAS, independent review, cross-environment promotion lineage and tenant-row locking, with disposable two-pool contract runner. Not selected in active runtime. Remaining domain migration, runtime driver, transactional grant/release/other service parity and production validation remain.

Run `console/test/postgres-platform-repository-contract.mjs` with two pools in a disposable database and canonical dev/test config fixtures after build. No production driver cutover or dual-write permitted. Current batch 1 historical Closed, 12 Verification pending, 2 Partial.

## PR #100 draft repository and control migration follow-up

PR #100 fbb8d8b, 3d7f3fe: active project, tenant, setup and platform API routes now depend on backend-neutral DraftRepository with SQLite adapter and matching PostgreSQL implementation; tracked async request drain. Remaining domains (grant/emergency authorization, release/catalog, audit, infrastructure and other services) still use SQLite. Full shared runtime contract adoption remains Partial.

PR #100 fbb8d8b, 5969978, 3d7f3fe: PostgreSQL draft CRUD/setup CAS/approval/promotion repository; schema v4 preserves prior migration SQL, reviewed offline grant/emergency/release/source/event migration with exact history reconciliation and config-digest binding. Legacy emergency grants fail closed in generic PG lookup. Two-pool and migration contract runners added, not executed. Actual PostgreSQL driver selection, emergency/release safety parity, remaining domain migration and single-source runtime cutover remain Partial.

The active application deliberately uses `sqliteDraftRepository(store)`; `postgresDraftRepository(pool)` must not be independently selected while other services share SQLite. From a frozen independently reviewed backup, run `inspectConsoleConfigMigration` and `importConsoleConfigSnapshot`, then `inspectConsoleControlMigration` and `importConsoleControlSnapshot` against a fresh disposable PostgreSQL target with the approved digest. The second stage reconciles the unchanged config target and preserves grant metadata, emergency requests, release metadata/source/event history. All original schema v1–v3 migration SQL preserved byte-for-byte. No cutover readiness flag becomes true. `console/test/postgres-draft-repository-contract.mjs` and `console/test/postgres-control-migration-contract.mjs` are opt-in disposable PG runners; not executed. Remaining: complete domain inventory, active repository/driver adoption, emergency auth semantics and release owner/archive safety, migration/cutover fencing and live concurrency/restore acceptance. Current batch 1 historical Closed, 12 Verification pending, 2 Partial.


## PR #100 managed grant repository follow-up

- IDP-05-010: PR #100 e52c7aa: backend-neutral ManagedGrantRepository now used by managed/emergency grant routes and asynchronous authentication boundary; tracked in-flight request drain. Active SQLite remains selected, other release/catalog, audit, infrastructure and domain contracts still require adoption. Partial.
- IDP-05-011: PR #100 e52c7aa, da070b1: PostgreSQL managed/emergency grant adapter with serialized capacity, independent approval, atomic redemption/revocation, scoped auth and legacy emergency denial; disposable two-pool grant contract wired, not executed. Release owner/archive safety parity, remaining domain migration, driver selection and single-source runtime cutover remain Partial.

Run existing disposable PostgreSQL acceptance entrypoint with mode `grants`. Active Console remains SQLite; generic legacy grant API does not confer emergency authorization. No mixed-runtime deployment or production credentials.


## PR #100 release repository and PostgreSQL coordination follow-up

- IDP-05-010: PR #100 7defff6, 5f63d0f: backend-neutral async ReleaseRepository adopted by release API routes; PostgreSQL adapter covers create/source/list/history/publication/archive preflight and transitions. Existing SQLite selection remains. Team/catalog/application, audit, infrastructure and other active services still need equivalent durable boundaries and runtime wiring. Partial.
- IDP-05-011: PR #100 7defff6, 5f63d0f, aeca876, 2a71c25: PostgreSQL release repository with project-serialized ownership/reference checks, independent publisher, source integrity, immutable event trigger, staged release reference projection import bound to unchanged config/control snapshots; database-clock coordination contracts. Corrected unquoted reserved WINDOW in schema v1/v2 and new v6, preserving v3-v5 SQL; legacy digest mismatch fails closed. Schema v7. Actual PostgreSQL tests, all-writer authoritative reference cutover, remaining domain migration, production driver and startup selection remain Partial.

After config and control imports from the same independently reviewed frozen SQLite backup, run `templates/starter/backend/test/console-release-references-migrate.mjs inspect SNAPSHOT`, independently review the digest, then use `rehearse SNAPSHOT REVIEWED_DIGEST` with the existing disposable DB opt-in. The five safety projections are staged only; do not manually flip authority to authoritative or use a partial production backend. Run existing disposable `console-postgres.mjs` modes `releases` and `coordination`; release fixture history intentionally remains append-only in its dedicated DB. Schema versions 1 and 2 correct the reserved WINDOW identifier quoting in the previously unexecuted PostgreSQL bootstrap; prior ledger digests are not rewritten or silently accepted. Versions 3–5 unchanged; v6 adds coordination and v7 enforces release-event immutability. No live database execution. Current Batch 18: 1 historical Closed, 12 Verification pending, 2 Partial.


## PR #100 audit repository follow-up

- IDP-05-010: PR #100 f49943a: active Console audit middleware and audit query now use async AuditRepository; shared ingress budget is injectable, tracked request drain covers asynchronous audit outcomes; durable audit delivery uses an independent repository contract. Existing SQLite backend remains default. Team/catalog/application, infrastructure and other domain contracts plus unified runtime composition remain Partial.
- IDP-05-011: PR #100 f49943a: additive PostgreSQL schema v8 (prior v1-v7 unchanged), transaction-ordered append-only audit repository, filtered audit reads and CAS delivery checkpoint, sink replay contract; two-pool disposable acceptance runner submitted, not executed. Historical audit migration, remaining domain parity, production driver and startup selection remain Partial.

Schema v8 adds a transactional sequence counter (avoids out-of-order commit gaps), immutable audit rows and CAS delivery cursors. Run disposable `console-postgres.mjs audit` after workspace build. No actual PostgreSQL execution or migration/cutover; historical audit rows/checkpoints and all remaining domains must migrate before runtime selection. Batch 18 remains 1 historical Closed, 12 Verification pending, 2 Partial.


## PR #100 audit migration and asynchronous team/catalog contracts

- PR #100 bd464d1: team and catalog routes now await typed repository contracts and use tracked request work; catalog ownership audit uses the injected authoritative audit repository. PostgreSQL team/catalog implementations, application and other domain parity and unified runtime composition remain Partial.
- PR #100 675a42a, 418962e: reviewed offline audit snapshot import preserves contiguous historical IDs, delivery checkpoints, sequence and sink retry identity; empty-target and replay reconciliation, bounded snapshots and disposable acceptance contract submitted. No PostgreSQL execution. Other domain migration, production driver and single-source runtime selection remain Partial.

Use the same frozen SQLite backup as the other reviewed migration stages. From the Starter backend, run `node test/console-audit-migrate.mjs inspect SNAPSHOT` and independently review the digest; use `rehearse SNAPSHOT REVIEWED_DIGEST` only against an empty dedicated disposable PostgreSQL database with the existing opt-in. Run `node test/console-postgres.mjs audit-migration` in a fresh disposable database after building Console. Audit delivery resumes at the imported cursor; a changed target rejects replay. No source mutation, production activation or workspace acceptance.
