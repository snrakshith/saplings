# Batch 24 — engineering evidence

Branch-local implementation; canonical tracker remains unchanged pending actual acceptance. No CI investigation, workflow change, or live-provider assertion.

| Task | Implementation / submitted evidence |
| --- | --- |
| IDP-07-040 | Growth transactional referral claims; regression for duplicate canonical ID, self-referral, limit, tenant isolation. Host integration/verified identities required. |
| IDP-07-041 | Miner coupon telemetry report and Console table; not authoritative billing conversions. |
| IDP-07-042 | Versioned source/medium enums; 1–30 day last touch. |
| IDP-07-043 | Development fixture and deterministic test. |
| IDP-07-044 | Viewer/admin and tenant/project/environment regression; HTTP permission matrix not fully executed. |
| IDP-07-045 | UTC half-open boundary and empty buckets regression. |
| IDP-07-046 | 50,001-row sentinel returns 413; unindexed store fallback still reads all records before rejecting. |
| IDP-07-048 | Existing real Starter browser journey extended with seeded events, dashboard, campaign and funnel; experiment is already exercised by the same journey. |
| IDP-07-049 | BATCH_24_ANALYTICS_PRIVACY.md. |
| IDP-08-010 | Non-mutating schema validation API and compatibility test. |
| IDP-08-014 | Typed editor, precise field errors, server validation; browser acceptance outstanding. |
| IDP-08-016 | Package-level scoped comparison (keys/states only). Host must authorize both runtime contexts; no cross-runtime endpoint yet. |
| IDP-08-017 | Transactional target draft, provenance and separate approval in a shared authorized store; cross-runtime orchestration outstanding. |
| IDP-08-018 | Source and target revision fences and concurrent request regression. |
| IDP-08-019 | Durable UTC request with exact revision digest and distinct reviewer; no automatic execution or cancellation. |

Run targeted package regressions using the repository Vitest configuration and `tests/console-batch-24.test.mjs`. The existing Starter browser entry point is `templates/starter/frontend/test/starter-browser.mjs`; it requires built workspaces and Chromium. None of these commands has been executed against the complete workspace in the connector-only environment. Do not count the tasks as accepted based solely on committed code.

## Executed isolated verification

Node 22.16.0 / TypeScript 5.8.3: 5/5 independent local tests passed (one transactional SQLite referral test and four campaign-report scenarios: last touch and coupon conversion, window boundaries/expiry/empty results, event/coupon cardinality refusal, strict schema/event validation). Strict standalone TypeScript compilation passed for the Growth and campaign modules. Exact repository blob hashes were verified against local sources: Growth `4ed989df0acdf86a2d1b19d08f3289968e9abedf`, campaigns `80e7f5b5a52309d315427aba47ffd321bb387af4`, Miner validation `e4dd1a8323f11097fcaa772b3ef46b7e2667af95`, Miner types `578c94b95096c6f8776e695400d52f5a2f05836e`. These are isolated tests, not execution of the committed complete Vitest suite. Remote-config, full browser/runtime integration and HTTP permission acceptance remain unverified. Network DNS prevented checking out the repository in the local execution environment.
