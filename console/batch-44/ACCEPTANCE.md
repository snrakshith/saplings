# Batch 44 — follow-up acceptance audit

The canonical tracker records historical closure; it does not certify the current branch. This note records a separate assessment. No workflows were edited or debugged.

## Changes and local checks

- IDP-11-003: binding map and required values must have the correct runtime types; reference-only syntax retained. 13 isolated Node checks passed against adapter-plan.ts (blob c1db01652ec7bcd0be4592ad70ecb4d8713156c1).
- IDP-10-009: request must specify exact run, commit and attempt; attempt endpoint and job SHA checked; inconsistent inventories and foreign artifact metadata rejected. 14 isolated mock-HTTP checks passed against github-evidence.ts (blob 6edd3c9922ff924d105fc37cc2d80f8e80c4de7f). Run-scoped artifacts remain explicitly unverified for attempt provenance; full closure requires authenticated attempt-specific artifact proof, not merely matching an archive digest.
- IDP-10-010: 12 isolated parser checks passed against quality-contracts evidence.ts (blob 1c8a88c96dbf340a7bc8b7d6cc8343d68d9a2f87), including UTF-8 byte bounds and invalid manifest rows.
- IDP-12-002 / IDP-12-003: 16 isolated SDK checks passed against BillingService (blob f17973d4458a9be18d681e2d6c2cf83254e353f5) and InMemoryStore (blob 1845c8944e5247cd62243b59e57d048ffa0dd448), with fixture authorization, audit and runtime primitives. Includes 180 interleaved records across four pages, quota-only rows, overage, tenant separation, legacy revision zero, concurrent writes and stale revision rejection. This is not durable-provider or API/browser integration evidence.

55 local checks passed. Source blobs were hash-matched before execution. The monorepo Vitest, TypeScript build and browser suites were not executed: the local runner cannot resolve github.com and pnpm is absent.

## Remaining acceptance

| Task | Status | Required evidence |
| --- | --- | --- |
| IDP-10-003 | Verification pending | Browser identity suite |
| IDP-10-004 | Verification pending | Generated application suite |
| IDP-10-005 | Verification pending | Mock payment recovery suite |
| IDP-10-006 | Verification pending | Offline recovery suite |
| IDP-10-007 | Verification pending | Platform policy suite |
| IDP-10-008 | Verification pending | Local concurrency benchmark |
| IDP-10-009 | Partial | Authenticated artifact-attempt provenance |
| IDP-10-010 | Isolated parser verified | Full repository regression suite still unexecuted |
| IDP-10-051 | Narrow tracker check verified previously | Canonical Markdown and HTML match; batch snapshots may differ |
| IDP-11-002 | Verification pending | Canonical adapter catalog and browser rendering |
| IDP-11-003 | Isolated validation verified | Full repository regression suite still unexecuted |
| IDP-11-004 | Narrow export contract verified | Browser download acceptance still unexecuted |
| IDP-12-001 | Verification pending | Registry-driven API authorization |
| IDP-12-002 | SDK fixture verified | Durable provider and API/UI integration |
| IDP-12-003 | SDK fixture verified | Durable provider and API/UI integration |

## Reproduction on a checkout with dependencies

Run the existing build prerequisites, then:

```sh
pnpm exec vitest run --config vitest.config.mts tests/console-github-evidence.test.mjs tests/console-evidence-manifest.test.mjs tests/console-quality-evidence.test.mjs tests/console-developer-tools.test.mjs tests/console-catalog.test.mjs tests/console-operations.test.mjs
node scripts/console-browser-acceptance.mjs
pnpm run test:load:local
node docs/generate-console-idp-checklist.mjs --check
```

Entitlement mutation now requires expectedRevision (null for absence, 0 for legacy explicit rows); old boolean-state requests must be migrated. Evidence requests now require the explicit attempt query parameter. Neither API change was exercised against the full application in the isolated runner.
