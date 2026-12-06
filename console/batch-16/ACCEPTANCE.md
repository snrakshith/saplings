# Batch 16 acceptance evidence
Base: d766629b6a2d4105221ae9a2f1a62898cda107ec, current PR #61 head at start. No CI workflow, lockfile, dependency manifest or canonical tracker changes. Isolated branch; review shared Console entry points during consolidation.

| Task | Evidence and disposition |
|---|---|
| IDP-03-038 | Scoped authenticated route API and UI; fixture inventory tested; live provider and HTTP/UI acceptance pending. |
| IDP-03-039 | Canonical Harbor validator, pure dry run; SQLite test passed. |
| IDP-03-040 | Exact digest/revision, independent approval and immutable acceptance; SQLite test passed; live activation pending. |
| IDP-03-041 | Prior revision restored as new independently approved audited revision; SQLite test passed; live rollback pending. |
| IDP-03-042 | Bounded revision-scoped redacted route aggregates tested; trusted event callback available, live ingestion not wired. |
| IDP-03-043 | Canonical offboarding status API and workspace implemented; SDK/HTTP/browser execution pending. |
| IDP-03-044 | Independent approval via SDK, transactional local legal hold guard and destructive-step checks; test added, execution pending. |
| IDP-03-045 | Identical managed provisioning retry/concurrency test added; SDK workspace execution pending. |
| IDP-03-046 | Different settings collision regression added; SDK workspace execution pending. |
| IDP-03-047 | Suspension matrix for wildcard service access, API key and capability execution added; SDK workspace execution pending. |
| IDP-03-048 | Viewer/foreign project/foreign environment HTTP denial regression added; execution pending. |
| IDP-03-049 | Browser scenario for draft/provision/suspend/reactivate/history added; execution pending. |
| IDP-03-050 | Logical vs physical lifecycle SOP documented. |
| IDP-04-013 | RS256 ID token, issuer, audience, nonce, expiry, subject validation tested; browser flow wired; integrated login test pending. |
| IDP-04-014 | Exact trusted discovery metadata and size limits tested; real IdP acceptance pending. |

Local execution: Node v22.16.0, 9/9 passed (5 OIDC, 4 SQLite Harbor). Exact tested source hashes: oidc-verification.ts 4a5d25c5013cf7efddacb7d11e5cfc63bf7212b3; harbor-runtime.ts 9feafcb17cb561f4afcd6fb2db947edfe9278105; canonical Harbor config.ts 32dbcd84d5dbdd6ac1c5aaf7bde3b23754c2d6ee. Tests ran with equivalent node:test imports and local ESM shims for package resolution and InputError. No full workspace build, SDK integration or Playwright execution; GitHub DNS resolution failed in the local environment and pnpm/workspace packages are unavailable. Mock policy revisions are not actual gateway activation. Live providers must own authorization, exact scope, validated response and runtime activation; no live Harbor provider delivered. Diagnostics callback requires trusted revision-bound events; no live collection configured. No canonical task closure claimed.

## PR #100 live traffic follow-up

PR #100 b6971ce: actual Starter Harbor Gateway onEvent collects bounded redacted 60-minute service/route metrics tied to loaded config digest and running instance; scoped authenticated inspection and Console display wired. Per-instance volatile metrics, not a cluster aggregator or policy activation. New regression submitted; HTTP and deployed gateway acceptance pending.

Uses the live inspection contract documented in Batch 15; no new live gateway policy activation or aggregate across instances. Current batch 1 historical Closed, 14 Verification pending. No fresh runtime test executed.
