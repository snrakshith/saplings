# Batch 23 — product intelligence engineering evidence

Base: `d766629b6a2d4105221ae9a2f1a62898cda107ec`. Scope: Batch 23 only. No CI troubleshooting, workflow changes, or live provider claims.

| ID | Engineering evidence / remaining acceptance |
| --- | --- |
| IDP-07-024 | Canonical funnel comparison and accessible overall/step drop-off meters; browser acceptance outstanding. |
| IDP-07-025 | Up to four existing scoped cohorts with overlapping-cohort caveat; API and browser verification outstanding. |
| IDP-07-027 | Canonical Commerce.revenue integration uses separately authorized billing read; lifetime open/paid invoice totals per currency, not cash or net revenue. API/browser verification outstanding. |
| IDP-07-028 | Private no-store at runtime and Console proxy; no persistent cache is used to avoid stale erasure and permission evidence. Scoped cache keys/invalidation remain outstanding. |
| IDP-07-029 | Open: real cooperative storage cancellation and bounded deadline not implemented. Existing proxy timeout is not query cancellation. |
| IDP-07-030 | New comparison/export projections contain no raw subjects. Trend breakdowns require an explicitly configured bounded public enum; unapproved values collapse to null. Minimum cohort size policy remains outstanding. |
| IDP-07-031 | Owner-authorized dashboard export projects saved widgets and UTC timestamp; regression test submitted, not executed. |
| IDP-07-032 | Existing Operations job panel schedules the registered starter report; no new UI change, verification outstanding. |
| IDP-07-033 | Real Starter registered report handler + SDK durable scheduler fixture exercises due date, snapshot, completed job and replay; fixture not executed. |
| IDP-07-034 | Existing Operations job panel retries eligible starter.report jobs; no new UI change, verification outstanding. |
| IDP-07-035 | Descriptive sample size and limitations displayed; no statistical inference claim. |
| IDP-07-036 | Unknown variant explicitly rejected; duplicate exposure remains an idempotent no-op by existing API contract. |
| IDP-07-037 | Authorized runtime aggregate export and UI download; verification outstanding. |
| IDP-07-038 | Canonical pure revision-fenced transition policy added; durable scoped persistence and UI not implemented. |
| IDP-07-039 | Canonical referral eligibility + limits policy added; durable scoped policy management and atomic claim reservation outstanding. |

Regression tests: `tests/console-batch-23.test.mjs` and `console/fixtures/batch-23-report.test.mjs`. The full checkout and dependencies were unavailable in this session; tests have not been executed. Do not mark the canonical rows closed without acceptance. Batch plan is a pinned snapshot and is intentionally unchanged.
