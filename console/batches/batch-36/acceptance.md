# Batch 36 acceptance record

Base: main at 6879b4fb366dfad1e34ceac45166f999d1cd0ced. Scope: 14 actionable engineering tasks plus one externally blocked staging acceptance task. This record describes committed implementation and planned acceptance checks, **not passing test results**.

| Task | Implementation and acceptance evidence to execute |
| --- | --- |
| IDP-12-095 | Scoped public/internal comments, idempotency and validation; SDK regression test |
| IDP-12-096 | Configured elapsed SLA and registered durable escalation marker; overdue, duplicate and terminal-state regression |
| IDP-12-097 | Customer-owned ticket status and public-only comments; HTTP and browser scope checks |
| IDP-12-098 | Process-local tenant presence counters; realtime hub regression |
| IDP-12-099 | Bounded disconnect reason counts; cross-tenant and repeated-close regression |
| IDP-12-100 | Scoped collaboration conflict telemetry and trusted host provider; stale-write and denial regression |
| IDP-12-101 | Session-only customer offline preference queue and health view |
| IDP-12-102 | Bounded ordinal replay trace and stable-key retry diagnostics |
| IDP-12-103 | Explicit revision conflict preview and compare-and-set resubmission |
| IDP-12-104 | Lost acknowledgement and conflict recovery console browser scenarios; IndexedDB ordered replay browser scenario |
| IDP-12-105 | Separate single-audience auth and cross-portal rejection tests |
| IDP-12-106 | Scoped team, billing-owner checks, foreign mutation/review denial and fixture-backed HTTP tests |
| IDP-12-107 | Customer preference, team/billing review and application ticket browser journey |
| IDP-12-108 | [SaaS operations runbook](SAAS_OPERATIONS_RUNBOOK.md) |
| IDP-01-050 | **External blocked** — real staging environment required; runbook specifies acceptance evidence |

## Reproduce

After normal workspace dependency installation and package builds, run:

```sh
pnpm exec vitest run tests/console-batch-36.test.mjs tests/console-customer-auth.test.mjs tests/console-operations.test.mjs
pnpm --filter @saplings/console build
node console/test/browser.mjs
node tests/offline-browser.mjs
```

Use an installed Playwright Chromium; set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH if the repository's local convention requires it.

## Limitations / acceptance status

- Tests and workspace typecheck were not run in the editing environment: repository checkout could not resolve GitHub and workspace dependencies were unavailable. No CI pipelines were examined, edited or manually rerun.
- Realtime and collaboration diagnostics are process-local, not aggregated across replicas. Collaboration requires an explicit application diagnostic binding.
- Customer application records require the host to bind the canonical SDK account provider. Fixture host wiring is included. Billing and membership review requests do not change financial or membership state directly.
- Offline customer UI queue is session-only and limited to one preference change; durable IndexedDB replay is separately covered by a browser scenario. No offline payment or membership mutation.
- SLA escalation is a durable marker and audit event, manually queued by an authorized operator; no external notification is claimed.
- Exact single-audience tokens are required; providers issuing multi-audience tokens must issue dedicated tokens for each portal.
- Canonical checklist and generated HTML are unchanged pending verification. No acceptance item is claimed passed and no live staging evidence is fabricated.
