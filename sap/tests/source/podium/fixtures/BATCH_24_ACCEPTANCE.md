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


## PR #100 bounded reporting and cross-runtime comparison/promotion

- IDP-07-046: PR #100 b6f0869, 858c3fa: report event fallback and secondary report inputs require bounded pagination or indexed query; list-only stores fail 503 without list calls, 50,000 scanned-row cap refuses before fetching another page, invalid/repeated cursors and cancellation rejected. Six isolated exact executable reportRows checks passed with error/cancellation/storage doubles (zero list calls, 100 pages on overflow). SQLite-backed fixture regressions added, not executed; real indexed SQL query plan and HTTP/browser acceptance pending.
- IDP-08-016: PR #100 9ecd9bd, 858c3fa: Console cross-runtime comparison resolves two registered environment origins, independently authenticates both application operators and checks Console project/environment scope; Ed25519 source snapshot binds actor, project, tenant, document, destination and 30-second expiry. Target returns only field names/states and revision metadata, no raw values or signed snapshot. Five isolated actual Ed25519 signature cases passed with ConfigError stub; separate-runtime HTTP and Console routing regression added, unexecuted. Verification pending for the submitted trusted-runtime protocol.
- IDP-08-017: PR #100 9ecd9bd, 858c3fa: signed current-at-observation immutable source snapshot, digest and target latest/published CAS, upward-only promotion, schema/cohort checks, atomic target draft/provenance/idempotency receipt and independent target review; no automatic publication. Cross-database source-current observation is not atomic with target commit; source snapshot is intentionally pinned and short-lived. Signature tests passed, separate-runtime CAS/replay/approval integration tests submitted but not executed. Verification pending.

Runtime host configuration: use a distinct Ed25519 private signing key per trusted runtime in `SAPLINGS_CONFIG_RUNTIME_SIGNING_KEY`; target config `SAPLINGS_CONFIG_RUNTIME_TRUSTED_KEYS` maps explicitly trusted source environments to PEM public keys. Keys are host-managed, never caller supplied, and should be unique to the authorized runtime/trust domain; use the same authenticated actor identity across participating runtimes. Console requires explicitly registered distinct origins and both operator credentials, with HTTPS except loopback fixtures. POST `/api/projects/PROJECT/tenants/TENANT/services/config/KEY/cross-runtime` using `x-saplings-environment`, `x-saplings-operator` and `x-saplings-target-operator`. Compare request: `{operation:"compare",target:"production",requestId:"compare-1",expectedSource:null,expectedTarget:0,expectedPublished:null}`. Promote using the observed source revision/digest and target latest/published revision, a stable new requestId, and operation `promote`. A target draft is created and must be submitted and independently approved. On ambiguous outcome reconcile target history before retry. A source can advance after snapshot signing; this protocol imports the exact signed revision, not a distributed transaction. No keys or raw documents returned from the Console orchestration route. Run `tests/console-cross-runtime-config.test.mjs`, `tests/console-batch-24.test.mjs`, `tests/product-analytics.test.mjs` after build. List-only analytics report adapters fail explicitly; use indexed query plus bounded secondary pagination or bounded pagination for both. Batch 24: 15 Verification pending, 0 documented development.
