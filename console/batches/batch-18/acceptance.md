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
