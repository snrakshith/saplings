# Batch 26 engineering evidence

No CI workflows changed or investigated. The feature branch contains implementation and submitted tests, not verified production closure.

- IDP-08-046: fail-closed browser-reader and failed authoritative transaction regression tests; failed publication remains explicit.
- IDP-08-047: real RemoteConfig React component + actual package engine via scoped browser fixture (console/test/browser-batch26.mjs); full deployed console/service integration remains unverified.
- IDP-08-048: CONFIGURATION_RELEASE_SOP.md.
- IDP-09-007: bounded inventory accumulation in existing workspace; live/direct AWS credential integration remains.
- IDP-09-008: status projection regression tests with redaction and stale/unavailable observations; live Infisical acceptance remains.
- IDP-09-009–014, 016: scoped binding, immutable artifact linkage, preflight, redacted plan counts, review and expiry; console routes/UI and SQLite CAS. Existing non-governed deployments are backward compatible; opt-in governance requires artifact input. Rollback/remediation for governed deployments still require fresh artifact linkage before approval; do not bypass the guard.
- IDP-09-015: fixed local OpenTofu executable/args, private plan storage, digest verification and timeout, or fixed host broker commands. Broker and real provider tests outstanding.
- IDP-09-030–031: metadata-only reference catalog with exact target/revision and independent review. Catalog is not an Infisical secret CRUD API.

Run console build/typecheck and node --test console/fixtures/batch-26-governance.test.mjs from repository root after building packages. Run targeted Vitest config-governance tests separately and node console/test/browser-batch26.mjs with workspace dependencies and Playwright Chromium installed. Tests are not executed in this connector session. Plan state recovery, bounded plan retention, and atomic release linkage across proposal persistence remain follow-up hardening; no Closed status claimed.
