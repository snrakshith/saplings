# Batch 31 acceptance evidence

Base: `6879b4fb366dfad1e34ceac45166f999d1cd0ced`. Scope: 15 assigned IDs only. No workflow changes or CI investigation.

| ID | Implementation evidence | Status |
| --- | --- | --- |
| IDP-11-037 | Search diagnostic helper blob `90fbbae7b8242520c17a4ae9cecc2baac330ed16`; empty, stale, error, timeout and absent-provider tests | Isolated helper: 5/5 passed; HTTP integration pending |
| IDP-11-038 | Host model/provider/availability catalog and UI filters | Verification pending |
| IDP-11-039 | Tenant-month confirmed tokens, mean latency and optional shared rate estimate | Verification pending; only instrumented usage, no historical backfill |
| IDP-11-040 | Existing AI reviewer permission, transactional CAS and budget ceiling | Verification pending |
| IDP-11-041 | Timeout fixture and retained ambiguous reservation | Verification pending |
| IDP-11-042 | Compatible host-injected pre-dispatch fallback; no retry after dispatch | Partial: default deployment has no configured alternate provider |
| IDP-11-043 | Canonical fixed-limit preview and explicit UI acknowledgement | Verification pending |
| IDP-11-044 | Cross-project, nonexistent tenant, separate-tenant approval denial regression | Verification pending; project grants remain the outer access boundary |
| IDP-11-046 | Revoked adapter actions and plugin invocation denial regressions | Verification pending |
| IDP-11-047 | `console/test/browser-batch31.mjs` independent author/reviewer, healthy/failure/recovery/revocation browser scenario | Verification pending; not executed |
| IDP-11-048 | `console/BATCH_31_ADAPTER_ONBOARDING.md` | Document delivered; review pending |
| IDP-12-005 | Existing SAAS-034 creation retained; lifecycle version/archival controls | Verification pending |
| IDP-12-006 | Existing SAAS-045 creation retained; availability, redemption replay and exhausted/expired reactivation fencing | Verification pending |
| IDP-12-007 | New immutable plan ID and prior subscription reference preservation | Verification pending |
| IDP-12-008 | Transactional local subscription/schedule and registered mapping preflight | Partial: external mappings and canonical entitlement mapping integration not proven |

## Reproduce

- `node --experimental-strip-types --test console/fixtures/batch-31-search.test.mjs`: isolated helper copied byte-for-byte from the branch (verified Git blob hash), Node 22.16.0, 5/5 assertions passed using equivalent Node test import paths.
- After building workspace dependencies, run the existing Vitest runner for `tests/console-batch-31-ai-search.test.mjs`, `tests/console-batch-31-commerce.test.mjs`, `tests/console-adapter-governance-api.test.mjs`, and `tests/console-plugin-lifecycle.test.mjs`.
- With a built Console and Playwright Chromium installed, run `node console/test/browser-batch31.mjs`.
- Full build, typecheck, SDK regression and browser acceptance were not executed: the local environment could not resolve GitHub to clone/install the workspace. No CI jobs were inspected or retried.

## Design decisions and limits

The existing AI reviewer grant authorizes monthly budget revisions; the host's configured ceiling remains absolute. Readiness callbacks must be non-billable, and a fallback must accept the same model. No automatic retry is performed after provider dispatch. Unknown outcomes retain reservations for independent reconciliation. Optional shared host rates are `SAPLINGS_CONSOLE_AI_RATE_CURRENCY`, `SAPLINGS_CONSOLE_AI_INPUT_MICROS_PER_MILLION`, and `SAPLINGS_CONSOLE_AI_OUTPUT_MICROS_PER_MILLION`. Configure them only when the same rates apply to every allowed model/provider. Cost is an estimate of newly recorded usage, not a provider invoice.

Plan revisions retain the old commercial terms and ID, and superseded revisions cannot be reactivated. Archive is local soft archival, never deletion. The preflight checks locally registered `plan-entitlement-mappings` and `provider-plan-mappings` plus subscription and schedule state; these mapping collections are reserved for integration and do not prove the absence of external references. The canonical mapping editor is assigned to Batch 32. Live provider mappings must be independently reconciled before operational archival.

The batch assignment and canonical tracker are deliberately unchanged: the canonical checklist requires regenerating its HTML projection after each change, which could not be verified in this environment. Do not count these tasks as newly Closed until reproducible task-level acceptance and tracker synchronization.
