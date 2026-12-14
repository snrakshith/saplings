# Batch 23 — product intelligence engineering evidence

Base: `d766629b6a2d4105221ae9a2f1a62898cda107ec`. Scope: Batch 23 only. No CI troubleshooting, workflow changes, or live provider claims.

| ID | Engineering evidence / remaining acceptance |
| --- | --- |
| IDP-07-024 | Canonical funnel comparison and accessible overall/step drop-off meters; browser acceptance outstanding. |
| IDP-07-025 | Up to four existing scoped cohorts with overlapping-cohort caveat; API and browser verification outstanding. |
| IDP-07-027 | Canonical Commerce.revenue integration uses separately authorized billing read; lifetime open/paid invoice totals per currency, not cash or net revenue. API/browser verification outstanding. |
| IDP-07-028 | Scoped aggregate-only in-process cache, 15-second TTL, 128-entry cap and transactionally committed mutation tokens across instances. Cohort and retention-edge queries bypass cache; HTTP no-store retained. Requires all writers on new version. |
| IDP-07-029 | Four-second report budget, 50,000-row scan caps, abort propagation from Console through runtime, explicit Cancel action, and PostgreSQL transaction-local three-second statement timeout. Non-cooperative custom drivers may finish an in-flight storage call; no immediate native PG cancel claim. |
| IDP-07-030 | New comparison/export projections contain no raw subjects. Trend breakdowns require an explicitly configured bounded public enum; unapproved values collapse to null. Starter applies five-distinct-subject suppression to breakdowns and segmented reports, including comparison complements, product metrics and experiment cells. Suppression is not differential privacy or a complete differencing defense. |
| IDP-07-031 | Owner-authorized dashboard export projects saved widgets and UTC timestamp; regression test submitted, not executed. |
| IDP-07-032 | Existing Operations job panel schedules the registered starter report; no new UI change, verification outstanding. |
| IDP-07-033 | Real Starter registered report handler + SDK durable scheduler fixture exercises due date, snapshot, completed job and replay; fixture not executed. |
| IDP-07-034 | Existing Operations job panel retries eligible starter.report jobs; no new UI change, verification outstanding. |
| IDP-07-035 | Descriptive sample size and limitations displayed; no statistical inference claim. |
| IDP-07-036 | Unknown variant explicitly rejected; duplicate exposure remains an idempotent no-op by existing API contract. |
| IDP-07-037 | Authorized runtime aggregate export and UI download; verification outstanding. |
| IDP-07-038 | Canonical transition policy reused by tenant-transactional campaign management; authenticated Miner API and Console management UI added. Scope/revision/state tests submitted. |
| IDP-07-039 | Persisted revision-checked policy, consent and expiry, transactional unique claim/counter reservation via canonical eligibility logic; management API/UI. Host must authenticate referral provenance, and reward delivery is separate. |

Regression tests: `tests/console-batch-23.test.mjs` and `console/fixtures/batch-23-report.test.mjs`. The full checkout and dependencies were unavailable in this session; tests have not been executed. Do not mark the canonical rows closed without acceptance. Batch plan is a pinned snapshot and is intentionally unchanged.
