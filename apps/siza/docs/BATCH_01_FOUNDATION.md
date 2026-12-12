# Batch 01 foundation implementation

Status: additional foundation development is implemented; acceptance is incomplete. Batch 02 development has started in parallel using these contracts. Do not mark Batch 01 closed or treat Batch 02 as production-ready.

| ID | Implemented | Remaining acceptance / development |
| --- | --- | --- |
| SIZA-01-01 | Kingsman delegated introspection adapter verifies current membership, issuer, exact audience and expiry; local HS256 explicitly dev-only; membership provisioning/disable API and UI; Forms, LMS and both CMS editors use one membership authority; database plan entitlements checked per request | Live delegated client/realm configuration, browser sign-in and revocation verification, multi-organization selection (currently one local membership per subject) |
| SIZA-01-02 | Domain grants, HR private-field projection, CRM/support owner fences and administrative assignment, tenant-scoped LMS courses/enrollment, Forms admin/response access, CMS composite tenant keys, revisions/assets/webhooks, shared default-deny identity adapter; entitlement denial applies even to admins | HTTP/database negative tests on real domain stores, queue/team membership model, fine-grained HR policies, auxiliary platform services not yet unified |
| SIZA-01-03 | Nine domain entries, separate PreSales navigation using existing quotes/contracts, deep links, admin member UI and shared inbox, permission-filtered Business Suite catalog; organization plan/domain entitlement checks on sidebar and APIs | Live subscription-provider synchronization and browser/accessibility tests; dedicated discovery/demo/RFP capabilities belong to Batch 08 |
| SIZA-01-04 | Canonical v1/v2 access, same-tenant and same-owner reference checks, extended reference list, owner assignment and CMS composite foreign keys; published CMS, Forms and LMS references resolved through fixed authenticated owning-service routes; SDK bounded JSON validation | Full domain-specific typed business schemas, schema installation and integration verification |
| SIZA-01-05 | Durable Business Suite outbox, transactional audit, SDK canonical inbox writer through same-transaction narrow Store adapter, idempotent receipt, bounded retries and tenant-admin replay; LMS, CMS and Forms lifecycle producers persist source events, authenticated ingress deduplicates them | All domain event coverage and actual integration results |
| SIZA-01-06 | Shared membership adapter, SDK notification writer and reporting-window primitive, authorized bounded Business Suite search/report/export, tenant-bound CMS signed URLs, SDK data-exchange validation, UIkit debounce connected to server search | Harbor/SDK governed storage adapter, shared search index and full reporting/notification UX; export and signed URL integration tests |

## Local setup / operational contract

- Fresh databases only. Root monorepo dependencies and SDK build are now required for Siza: use root `pnpm install --frozen-lockfile` and `pnpm run build` before the existing standalone Siza installation. Run Business Suite and Content Studio `db:push` against their own fresh PostgreSQL databases. Mongo collections now require tenant IDs for CMS editor, Forms and LMS. Existing unowned development data is not exposed; no migration is introduced.
- Production: configure SIZA_IDENTITY_ISSUER, SIZA_IDENTITY_AUDIENCE, SIZA_IDENTITY_INTROSPECTION_URL, SIZA_IDENTITY_CLIENT_ID and SIZA_IDENTITY_CLIENT_SECRET on Business Suite. Kingsman requires an explicitly delegated introspection client, exact audience client, and current organization membership metadata. Do not reuse a refresh token or ID token. Use TLS. The local HS256 path requires SIZA_ALLOW_LOCAL_IDENTITY=1, a strong JWT_SECRET and non-production NODE_ENV. Configure the trusted issuer first; bootstrap the first local organization and admin via a trusted administrative database process. Subsequent editor/viewer provisioning and disabling use the workspace members UI or /api/workspace/members. Role/grants are read from the local database, not client-supplied claims. One organization per local subject is currently supported.
- Connect the workspace access token through the shell. CMS local bootstrap/login is retired (410); CMS uses workspace credentials. Published CMS delivery requires organizationId query parameter; the SDK delivery helper is updated. LMS course access uses the workspace identity; existing local LMS account endpoints remain legacy and do not grant course access. Learner enrollment is self-only; instructor assignment and authorized delegation are subsequent domain work.
- Forms public submission and published-only access remain unauthenticated. CMS webhooks require operator-configured exact HTTPS destination allowlist SIZA_CMS_WEBHOOK_URLS and do not follow redirects. Signed CMS asset keys are tenant-prefixed and ownership checked.
- Non-admin users receive domain read/write grants; hrms-private grants additional restricted HR resources and fields; crm-all/support-all permit all records within their tenant subject to ordinary domain permission. Pre-sales can use presales grants for quotes/contracts; export requires both resource read and export read. The record owner is assigned by the server and can be changed only by an admin to an active member in the same organization.
- Business Suite supports /api/v2/:resource/search?q=, /report?start=&end= (UTC milliseconds, max 31 days), /export (JSON, bounded to 1000 rows), and /:id/owner (PATCH). Export authorization and record filtering use the normal resource policy.
- The durable worker runs the SDK canonical sendInAppNotification writer inside the outbox transaction, using a restricted PostgreSQL Store projection. Duplicate receipt and notification IDs remain unique; eight unsuccessful attempts mark dead-letter; admins may replay an undelivered event only within their tenant. LMS course publication/enrollment/certification, CMS publication, and Forms publication/submission now emit source-persisted events. Each source retries up to eight times and retains exhausted events for operator recovery. Central ingress is loopback-only and validates a distinct HMAC key per source, event type, tenant membership, and event identity. Source replay is now available through the workspace recovery UI. Forms deletion archives the form and retains embedded events. Events are minimal notifications, not full HR workflow synchronization.

## Verification / Batch 02 entry gate

On 2026-12-11, the dependency-free Node tests copied from PR head `5bf73251612da5d45eaa435515268a989cabe100` passed: `workspace-identity.test.mjs` and `learning-rules.test.mjs` (2 tests, 0 failures). This was not a complete checkout or build. GitHub DNS/network was unavailable in the local execution environment. New TypeScript and datastore tests remain unexecuted. Automatic workflow triggers are paused at the user's request; preserve manual dispatch and all jobs. Re-enable and execute the full checks before release.

Organization `plan_key` and `enabled_domains` are operator-managed entitlement configuration (default workspace domains). This is not a live billing subscription integration. Domain grants cannot bypass disabled plan domains. Configure distinct `SIZA_EVENT_KEY_LMS`, `SIZA_EVENT_KEY_CMS`, and `SIZA_EVENT_KEY_FORMA` values of at least 32 characters in the trusted launcher environment; do not commit secrets. The gateway distributes each source key only to that source and Business Suite. Source records remain queued when secrets are unavailable.

CI contains gateway, shared identity, policy, introspection and PostgreSQL outbox checks. The introspection test uses a mocked provider, not a live realm. Run the relevant application dependency installs, fresh schema pushes, builds, and HTTP/browser negative tests before closure. Test that a revoked member cannot access LMS/CMS/Forms; users cannot fetch or mutate records of another organization; non-owner agents cannot see CRM/support rows; published delivery and signed asset URLs respect the correct tenant; private HR fields never appear in search/export. The existing auxiliary platform APIs (configuration, DCS, Vaulta, Task Master, Web Builder) retain their previous boundaries and must not be assumed production-ready. Governance remains local-development-only.

Batch 02 implementation now uses these contracts in a development environment, but the safe-release prerequisite remains actual passing identity/tenant integration and browser evidence. No production closure is claimed.

## Batches 01–04 iteration

Implemented tenant-scoped source dead-letter listing and replay for Business Suite, LMS, CMS and Forms, with an administrator recovery screen. Added support queue membership and assignment checks, and retained pending events on archived Forms records. Full integration verification, generalized teams, live subscription synchronization, multi-organization membership and shared governed storage remain pending.

## Targeted closure iteration

See [closure evidence](CLOSURE_BATCHES_01_03_04_05.md) for SIZA-01-01 / 01-02 membership claim validation. These are incremental changes; full acceptance remains pending and status counts are unchanged.

## Targeted closure iteration 2

See [closure evidence](CLOSURE_BATCHES_01_03_04_05.md#iteration-2--foundation-support-and-cms-only). Remaining acceptance and development stay open.

## Targeted closure iteration 3

See [closure tracker](CLOSURE_BATCHES_01_03_04_05.md#iteration-3--additional-functional-closure) for implementation increments and residual requirements. Work package acceptance remains open.

## Targeted closure iteration 4

See [closure tracker](CLOSURE_BATCHES_01_03_04_05.md#iteration-4--verification-and-residual-closure) for verified test evidence and outstanding development. Original acceptance criteria remain unchanged.

## Targeted closure iteration 5

See [closure gates and acceptance evidence](CLOSURE_BATCHES_01_03_04_05.md#iteration-5--remaining-closure-gates). The tracker distinguishes implementation from verified closure; original criteria are unchanged.
