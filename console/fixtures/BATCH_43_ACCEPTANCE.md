# Batch 43 — main-branch engineering reverification

Reviewed baseline: [6879b4fb366dfad1e34ceac45166f999d1cd0ced](https://github.com/snrakshith/saplings/commit/6879b4fb366dfad1e34ceac45166f999d1cd0ced). The batch tracker and checklist record 15 historical closures. This review does not replace those records with an unexecuted acceptance claim.

| Task | Current source / existing test evidence | Reverification |
| --- | --- | --- |
| IDP-08-003 | `templates/starter/backend/src/services/config-routes.ts`; `tests/product-services.test.mjs` | Submit transition and pending-read denial inspected; HTTP regression added |
| IDP-08-004 | `packages/remote-config/src/index.ts`; `tests/product-services.test.mjs` | Distinct-reviewer policy and 403 assertions inspected; HTTP regression added |
| IDP-08-005 | `packages/remote-config/src/index.ts`; `tests/product-services.test.mjs` | Reject transition preserves published revision; HTTP regression added |
| IDP-08-006 | `packages/remote-config/src/index.ts`; `tests/product-services.test.mjs` | Restore creates another draft; HTTP regression added |
| IDP-08-007 | `templates/starter/backend/src/services/config-routes.ts`; `tests/product-services.test.mjs` | Public ETag and conditional response inspected; real HTTP/browser-reader regression added |
| IDP-08-008 | `templates/starter/backend/src/services/config-routes.ts`; `tests/product-services.test.mjs` | Audience and tenant fences inspected; HTTP regression added |
| IDP-08-009 | `console/src/web/services/MinerExperiments.tsx`; `tests/product-services.test.mjs` | Draft and launch controls, post-launch immutability and allocation assertions inspected |
| IDP-09-001 | `console/src/web/catalog/InfrastructurePreview.tsx`; `packages/mcp/tests/regression.test.mjs` | Bundled Helm chart and bounded AWS plan assertions inspected |
| IDP-09-002 | `console/src/server/routes/infrastructure.ts`; `tests/console-infrastructure.test.mjs`; `tests/infra-lifecycle.test.mjs` | Scoped proposal and trusted Kubernetes target tests inspected |
| IDP-09-003 | `tests/console-infrastructure.test.mjs`; `tests/infra-lifecycle.test.mjs` | Separate approval and changed binding denial tests inspected |
| IDP-09-004 | `tests/console-infrastructure.test.mjs` | Approved mock execution and apply-count assertion inspected |
| IDP-09-005 | `console/src/server/infrastructure-store.ts`; `tests/infra-drift-monitor.test.mjs` | Append-only deployment history and latest scoped drift observation inspected |
| IDP-09-006 | `console/src/web/catalog/InfrastructureLifecycle.tsx`; `tests/infra-lifecycle.test.mjs`; `tests/console-infrastructure.test.mjs` | Rollback, interrupted execution and reconciliation controls/tests inspected |
| IDP-10-001 | `docs/CONSOLE_IDP_ENGINEERING_CHECKLIST.md` | Historical baseline only; fresh execution pending |
| IDP-10-002 | `console/test/browser.mjs`; checklist | Developer and customer acceptance script inspected; fresh browser execution pending |

New regression: `tests/console-batch-43-config-http.test.mjs` (commit 9bce493). It mounts the real starter config router and service with an in-memory store and fixture authentication principals. It covers review, public ETag revalidation using the actual browser reader, restoration, and private HTTP boundaries. This is an HTTP integration test, not a Playwright execution.

## Validation boundary

- No CI workflow changes, troubleshooting, reruns, or live deployment.
- No duplicate implementation or new dependency.
- Runtime validation was not performed: the available execution environment has no repository checkout, pnpm, or GitHub DNS access. The GitHub connector supports repository reads/writes, not test execution.
- Preserve the historical tracker status; current-revision acceptance is not certified.

For an existing built workspace with dependencies installed, run the new and related regression files:
```sh
pnpm exec vitest run --config vitest.config.mts tests/console-batch-43-config-http.test.mjs tests/product-services.test.mjs tests/config-governance.test.mjs tests/console-infrastructure.test.mjs tests/infra-lifecycle.test.mjs tests/infra-drift-monitor.test.mjs packages/mcp/tests/regression.test.mjs
```

For full acceptance, also execute the repository's required unit/integration suites and developer/customer browser acceptance under their documented prerequisites.
