# Batch 14 — acceptance and integration

Base: 88d5067ad09962412bf9fa2e6307f4590eb182d0. Tasks: IDP-02-027,028,029,030,034,035,036,037,039,040,042,043,044,045,047. No CI, lockfile or canonical tracker changes.

Implementation:
- Archive preflight checks exact non-archived application bindings (including active operations) and active component consumers of the last published version. Explicit transaction guard and database trigger recheck on write. Component-level dependency links are not version pins; the last-version rule is conservative.
- Existing event history gets insert-replace/update/delete triggers; bounded revision cursor validated at store boundary.
- Catalog filters support existing team and published release version. Draft versions are not exposed through component filtering. Existing reverse pagination and missing/archived risk projection are reused and tested.
- Host-owned GitHub evidence refresh verifies immutable repository ID and exact commit, then requests license at that ref; unrecognized license is unknown. Failed refresh does not overwrite the last successful evidence. Configure SAPLINGS_CONSOLE_CATALOG_REPOSITORIES as JSON [{project,component,id,name}] and SAPLINGS_CONSOLE_CATALOG_GITHUB_TOKEN on server; optionally reuse Batch 13 release host environment configuration. No request URL or credential accepted.
- Ownership summary uses the existing team detail access policy; inaccessible/missing is unavailable. Reads are audited without storing membership payload.
- Release profile uses the existing virtual scaffold catalog, not arbitrary text. Release archive UI shows blockers before submission.

Executed: 2 isolated JavaScript policy cases passed (exact commit/allowlist and license projection). Additionally, 4 Node 22 node:test cases using real node:sqlite passed with the exact archive helper logic copied into a local JS module (type annotations removed, InputError shim, minimal schema fixture). Tests cover exact app/project scoping and active operations, last published release protection, update/delete/replace history denial, bounded output. Repository-native Vitest, full schema integration and browser scenario are committed but not executed: direct GitHub clone fails DNS and workspace dependencies are not installed in runtime. No task is marked closed. Real GitHub calls are not made.

Coordinator: PR head at base does not contain Batch 13. Reconcile overlapping software-releases.ts, routes/software-releases.ts, operator-policy.ts and SoftwareReleases.tsx with Batch 13. Keep archive safety installation after schemas, explicit archive guard in Batch 13 change() transaction, and archive-preflight route authorized for operators. Update browser/native release setup to perform Batch 13 repository association review before publish when integrated. Preserve Batch 13 visibility and signing rules. Current native tests target the actual Batch 14 base; no integration with Batch 13 is claimed.

Run after workspace build:
- pnpm exec vitest run tests/console-batch14.test.mjs tests/console-batch14-archive-safety.test.mjs tests/console-release-persistence.test.mjs tests/console-catalog-components.test.mjs tests/console-software-releases.test.mjs
- pnpm --filter @saplings/console typecheck
- node console/test/browser-batch14.mjs

Remaining: actual browser navigation, HTTP ownership access/audit, database concurrency and restart acceptance, and live repository license behavior need native verification; exact release references from external systems not tracked in Console remain outside the guard.

Follow-up: ownership HTTP/audit regression added; SQL history replacement guard verified in local SQLite. Total 7 executed focused cases passed; native test suite remains pending.

A two-worker Node 22 SQLite test with independent connections and a synchronized start passed (one successful CAS transaction, one stale revision rejection, one publish event). The test uses a minimal fixture schema and the existing CAS transaction pattern; it is not the full release store. Added a separate compiled-store worker regression in console/test/release-publish-workers-batch14.mjs (run after build; not executed here). When integrating Batch 13, supply trusted repository proposal/review before publishing and update expected revision in this regression.
