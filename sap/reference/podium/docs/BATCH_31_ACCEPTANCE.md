# Batch 31 acceptance evidence

Base: `6879b4fb366dfad1e34ceac45166f999d1cd0ced`. Scope: 15 assigned IDs only. No workflow changes or CI investigation.

| ID | Implementation evidence | Status |
| --- | --- | --- |
| IDP-11-037 | Search diagnostic helper blob `90fbbae7b8242520c17a4ae9cecc2baac330ed16`; empty, stale, error, timeout and absent-provider tests | Isolated helper: 5/5 passed; HTTP integration pending |
| IDP-11-038 | Host model/provider/availability catalog and UI filters | Verification pending |
| IDP-11-039 | Tenant-month confirmed tokens, mean latency and optional shared rate estimate | Verification pending; only instrumented usage, no historical backfill |
| IDP-11-040 | Existing AI reviewer permission, transactional CAS and budget ceiling | Verification pending |
| IDP-11-041 | Timeout fixture and retained ambiguous reservation | Verification pending |
| IDP-11-042 | Configured Anthropic/Gemini fallback, explicit model map, non-billable readiness, no reservation if no route, no retry after dispatch; mock HTTP regression | Verification pending |
| IDP-11-043 | Canonical fixed-limit preview and explicit UI acknowledgement | Verification pending |
| IDP-11-044 | Cross-project, nonexistent tenant, separate-tenant approval denial regression | Verification pending; project grants remain the outer access boundary |
| IDP-11-046 | Revoked adapter actions and plugin invocation denial regressions | Verification pending |
| IDP-11-047 | `console/test/browser-batch31.mjs` independent author/reviewer, healthy/failure/recovery/revocation browser scenario | Verification pending; not executed |
| IDP-11-048 | `console/BATCH_31_ADAPTER_ONBOARDING.md` | Document delivered; review pending |
| IDP-12-005 | Existing SAAS-034 creation retained; lifecycle version/archival controls | Verification pending |
| IDP-12-006 | Existing SAAS-045 creation retained; availability, redemption replay and exhausted/expired reactivation fencing | Verification pending |
| IDP-12-007 | New immutable plan ID and prior subscription reference preservation | Verification pending |
| IDP-12-008 | SDK canonical mapping lifecycle, subscription/schedule dependencies, explicit trusted external inventory policy and fail-closed recheck at apply | Verification pending |

## Reproduce

- `node --experimental-strip-types --test console/fixtures/batch-31-search.test.mjs`: isolated helper copied byte-for-byte from the branch (verified Git blob hash), Node 22.16.0, 5/5 assertions passed using equivalent Node test import paths.
- After building workspace dependencies, run the existing Vitest runner for `tests/console-batch-31-ai-search.test.mjs`, `tests/console-batch-31-commerce.test.mjs`, `tests/console-adapter-governance-api.test.mjs`, and `tests/console-plugin-lifecycle.test.mjs`.
- With a built Console and Playwright Chromium installed, run `node console/test/browser-batch31.mjs`.
- Full build, typecheck, SDK regression and browser acceptance were not executed: the local environment could not resolve GitHub to clone/install the workspace. No CI jobs were inspected or retried.

## Follow-up engineering

AI alternate provider settings are documented in `platforms/podium/templates/starter/.env.example`. Only explicitly approved logical-to-provider model mappings are eligible. Provider-level model-list readiness is not proof of generation access. No live keys or calls were used. The follow-up mock HTTP and mapping regression tests have been added but not executed.

## Design decisions and limits

The existing AI reviewer grant authorizes monthly budget revisions; the host's configured ceiling remains absolute. Readiness callbacks must be non-billable, and a fallback must accept the same model. No automatic retry is performed after provider dispatch. Unknown outcomes retain reservations for independent reconciliation. Optional shared host rates are `SAPLINGS_CONSOLE_AI_RATE_CURRENCY`, `SAPLINGS_CONSOLE_AI_INPUT_MICROS_PER_MILLION`, and `SAPLINGS_CONSOLE_AI_OUTPUT_MICROS_PER_MILLION`. Configure them only when the same rates apply to every allowed model/provider. Cost is an estimate of newly recorded usage, not a provider invoice.

Plan revisions retain the old commercial terms and ID, and superseded revisions cannot be reactivated. Archive is local soft archival, never deletion. The SDK exposes `managementPlanMapping` for canonical entitlement/provider dependency records with tenant isolation, CAS, audit and inactive-plan fencing. It does not change entitlement grants. The mapping editor remains Batch 32. Starter explicitly uses local authority because its payments are order-based and plans are SDK-owned. Other production hosts must explicitly select local authority or provide `services.planReferences` external inspector. The external inspector must enumerate every account bound to the tenant, return exact scope, complete inventory and reference count, and coordinate external mapping writes through the local registry. Timeout, malformed, incomplete, foreign and missing evidence block archival. Apply rechecks dependencies; this does not remotely archive provider objects. Live external inspection remains deployment-specific acceptance.

The batch assignment and canonical tracker are deliberately unchanged: the canonical checklist requires regenerating its HTML projection after each change, which could not be verified in this environment. Do not count these tasks as newly Closed until reproducible task-level acceptance and tracker synchronization.
