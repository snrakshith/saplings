# Batch 12 — Production readiness and release evidence

Status: verification engineering underway; not production certified. Consolidated PR #126 against main includes all commits from PR #125.

| ID | Implemented | Remaining |
| --- | --- | --- |
| SIZA-12-01 | Git inventory regression checker, preserved path/rename mapping, expanded route regression cases | Actual end-to-end domain parity and behavior verification |
| SIZA-12-02 | Isolated PostgreSQL integration tests for CRM discovery receipt, tenant/RBAC/entitlement and WFM guard cases; existing domain and outbox tests retained | Run fresh real schemas, MongoDB and PostgreSQL integration, all domain cases, pagination/concurrency acceptance |
| SIZA-12-03 | Playwright smoke runner for navigation, integration screen and unauthenticated denial, optional admin receipts access | Authenticated operator/learner/customer journeys, accessibility and browser execution |
| SIZA-12-04 | Gateway encoded traversal checks, scoped child-service environment, negative policy tests and threat model below | SCA/SAST/DAST, upload/webhook/provider checks, retention, secret rotation and real identity verification |
| SIZA-12-05 | Gateway liveness/readiness, CMS and Business Suite database probes, Mongo connection probes, proxy timeout, runtime module build inclusion, lockfile inventory and release runner | Missing/fresh lockfiles, frozen installation/build results, structured telemetry, backup/restore drill and CI verification |
| SIZA-12-06 | Consolidated evidence and explicit release gate with mock/live boundaries | Complete reproducible evidence and sign-off before release |

## Evidence recorded on 2026-12-11

- GitHub recursive tree comparison: 519 original files in platforms/loki at main commit `4e069e3235ab2b99026dd39a450c1236437ac06c`; 454 byte-identical at direct mapped paths at the pre-readiness comparison, 60 changed at mapped paths, and five intentional renames (loki.mjs to siza.mjs, four LokiModule files to SizaModule). No missing original paths after applying the rename mapping. This is a file-inventory check, not functional parity.
- Local Node v22.16.0: 36 tests passed, 0 failed, 0 skipped. Includes 31 gateway route tests and 5 new policy tests. Exact six source/test blobs were copied from the branch and verified with git hash-object before execution. Source/test commit `65f442efaa959126e8c1372db9e02e8293721a88`; all six blobs match their GitHub hashes (domains 6d3c626, routes 09de0d9, release-policy c11e282, release-policy test 013bfa9, integration-policy 8321253, integration-policy test a42afa9).
- The new PostgreSQL tests, Playwright runner, TypeScript builds and dependency installs have not been run. Local git ls-remote fails with DNS resolution for github.com, so no full checkout. No workflow was dispatched and no database/schema/production service was mutated during verification.
- UI package-lock.json, CMS API package-lock.json and nested Business Suite pnpm-lock.yaml are missing from the checked tree. Do not claim a frozen, reproducible build until generated with the actual package managers, reviewed, committed and installed successfully.

## Threat model and trust boundaries

| Boundary / threat | Implemented control | Residual evidence required |
| --- | --- | --- |
| Tenant/role spoofing | Shared verified workspace membership; tenant predicates; source reauthorization; source scope check; disabled-domain denial | Two-tenant real identity tests, revocation and team/member isolation |
| Replay or concurrent mutations | Organization transaction lock, unique receipt, payload fingerprint, transaction audit/outbox | Database concurrency, cross-store crash recovery, bounded retention |
| Gateway path traversal | Reject decoded dot segments, encoded separators/double encoding and control characters; internal routes not mapped | Reverse proxy deployment tests and network-level service isolation |
| Secret leakage between domains | Strip scoped sibling database credentials and other domains' event/identity keys from child env | Full secret inventory; use dedicated least-privilege deployment identities, avoid unrelated inherited secrets |
| Untrusted content/PII | Versioned published snapshots, explicit consent mapping, minimum projected fields, no-store on new protected reads | File malware scan, retention/erasure, output escaping, consent withdrawal |
| External effects | Mock ad measurement; read-only payroll preview; no real money movement | Provider sandbox and live approval gates, quotas and reconciliation |
| Governance | Development-only loopback gate remains | Verified production identity before enabling |

## Operator verification runbook

1. Use a fresh dedicated test environment (never production). Install Node 22 and the root pinned pnpm version, run root frozen install and build the existing SDK/UI packages. Generate missing standalone lockfiles in a reviewed development commit before frozen installation; verify all lockfiles with `node scripts/check-lockfiles.mjs` from apps/siza.
2. Install standalone Siza dependencies. Provision isolated MongoDB databases and separate CMS/Business Suite PostgreSQL databases. Use the existing schema installation commands from SETUP and each domain README; record the exact schema/build versions. Never point db:push or fixture tests at production.
3. Configure SIZA_TEST_DATABASE_URL for disposable PostgreSQL integration fixtures, SIZA_TEST_BASE_URL for the built test gateway, and SIZA_TEST_ADMIN_TOKEN from a dedicated test organization. Do not paste tokens into PR comments or evidence. Start the gateway after building UI. Verify GET /healthz (process liveness) and GET /readyz (UI built, child processes present, configured core health probes). Auxiliary services not probed beyond child presence need individual health checks.
4. From apps/siza, run `npm run verify:release`. It executes inventory, gateway tests, root shared build, UI typecheck/build, Forms/Business Suite/CMS build and tests, LMS rules, lockfile inventory and browser smoke. A missing configuration or failed step returns a nonzero exit. This is not a substitute for full domain acceptance or independent security review. The existing root Playwright package must be installed and Chromium provisioned.
5. Backups: use deployment-managed encrypted PostgreSQL/MongoDB snapshots plus versioned asset backup; record versions, timestamps and restore targets. Restore into isolated databases and object storage, verify record counts, references, published snapshots, events and access controls, and measure RPO/RTO. No backup/restore drill has been performed. Do not copy production PII into test environments without authorization.
6. Restore CI, DevSecOps and Documentation Pages automatic triggers before release and execute full checks. Manual dispatch remains, but job-level event/ref conditions may skip some stages; inspect all stages explicitly. Record successful actual results, failed/skipped tests, dependency scan, SAST/DAST results, provider mock/live scope and remaining approvals.

## Release gate

100% development coverage means 72/72 work packages started, not completion or line/test coverage. All acceptance criteria across Batches 01–12 must be met before production readiness. Review all partial trackers; no external provider spend or payroll settlement, governance production exposure, or automatic handoff is authorized by this PR. No merge into main or release approval is implied.
