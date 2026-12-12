# Targeted engineering closure — Batches 01, 03, 04, 05

Scope: 24 existing roadmap work packages only. Base `13d3cbbd8b991d6eedc891bdfe3511004478d64d`. All remain Partial until full acceptance; this iteration delivers targeted increments, not full closure.

| Work package | Implementation in this change | Remaining |
| --- | --- | --- |
| SIZA-01-01 / 01-02 | Validate membership provider response shape before domain authorization; add negative regression tests | Multi-organization identity, team RBAC, live realm and database/browser checks |
| SIZA-03-02 | Bounded staff and customer ticket pagination and status/priority filters; existing owner, queue, customer and tenant predicates preserved | Attachments, tags, integration acceptance |
| SIZA-04-02 | Version-fenced review rejection with transactional audit feedback and history screen | Preview links, approver revalidation, integration acceptance |
| SIZA-04-06 | Side-by-side historical/current content snapshots in editorial UI | SEO, templates, reports, field-level comparison, browser tests |
| SIZA-05-02 | Preserve prior publication snapshots in atomic revision-fenced publish; bounded history fails explicitly rather than evicting snapshots; authorized version listing; integration resolves exact recorded version | Scoped embeds, invitations, durable unbounded registry/retention policy, historical versions lost before this change cannot be recovered |
| SIZA-05-06 | Response list version filter and bounded pagination API/UI; historical question labels resolved from exact publication snapshot; indexes for scoped queries | Analytics/funnels, consent retention and acceptance |

The other work packages in these four batches remain unchanged. Existing support and CMS SDK integration retained. No changes to unrelated batches or automatic workflows.

Verification: Node v22.16.0 executed the existing identity regression test and two new membership tests against three hash-verified committed blobs (ed3fdced, fc8db585, f2aabc03): 3 passed, 0 failed. Fresh checkout unavailable (GitHub DNS resolution failed in local environment). Run `node --test server/test/workspace-membership-closure.test.mjs` from apps/siza and existing release/integration scripts in an isolated environment. PostgreSQL and MongoDB concurrency, provider configuration, builds, UI and release verification not performed. No item is marked Closed.

## Acceptance scenarios
- Malformed identity responses and disabled domains deny access; valid membership allows only authorized actions. Verify existing admin/editor/viewer payloads, including grant values, against real Business Suite /api/me.
- Staff/portal pagination and filters never return another tenant/customer ticket; verify stable ordering and changing result sets. No internal notes in portal.
- Reject an exact review revision with a comment; stale versions fail; audit insertion and status update roll back together; only current tenant can read feedback.
- Publish form v1, submit response, republish v2, resolve original v1 submission without using v2 consent settings. Ensure history is excluded from normal responses and public delivery; fail clearly at capacity; verify concurrent publish and denied cross-tenant requests. Archive remains a denial for integration lookup.

## Iteration 2 — Foundation, Support and CMS only

- SIZA-01-02: added admin-managed team CRUD and memberships, additive effective grants at current identity resolution, tenant predicates, audit records and UI. Disabling members clears team assignments. Direct grant and role/plan ceilings remain. Multi-org identity and fine-grained policies remain pending.
- SIZA-03-02/03/05/06: staff tags, audited priority escalation with private reason and shortened deadlines, scoped workload dashboard, authenticated customer article feedback. Attachments, ticket merging, business-hour SLA calendars, intake automation, category/invitation UI and historical analytics still pending.
- SIZA-04-02/05: authenticated saved-draft preview and durable signed CMS webhook jobs for create/update/publish, transactionally enqueued with content, stable delivery IDs, bounded retries, dead-letter list/replay and UI. At-least-once delivery; receivers must deduplicate by delivery ID and verify signature. External receiver verification, retention, scheduler reauthorization, reusable components, taxonomy, storage quota/variants and SEO remain pending.

Fresh schemas now include team/member, ticket tag/feedback and webhook delivery tables; apply only to dedicated development databases and run full integration tests before release. New helper tests cover grant merge, tag normalization and retry bounds. No full build, database integration, live provider or browser acceptance is claimed. Batch 05 and other batches were not modified by this iteration. All work package statuses remain Partial; no inflated closure metrics.

### Follow-up — business-hour SLA

SIZA-03-04 now includes administrator-configured IANA timezone, at least five working days and a minimum four-hour daily window, with DST-aware deadline calculations for new tickets and escalations. Existing tickets are not silently rescheduled. The SDK elapsed-time deadline remains the fallback. Calendar pause/resume, holidays, per-policy calendars and automatic escalation jobs remain outstanding. Team grants are included in the existing LMS member reference query to avoid inconsistent access checks; no LMS feature development was performed.

The first three helper tests were run on Node 22.16.0 against the hash-verified committed blobs 94d97694 and f25d43e1 (3 passed). The expanded suite was then run against exact committed blobs b44a6c68 and 168eb134: **4 passed, 0 failed, 0 skipped** (Node 22.16.0). Full builds and databases remain unverified. Calendar computation is bounded but minute-based; performance under concurrent requests and long deadlines needs verification.

## Iteration 3 — additional functional closure

- SIZA-01-04: canonical knowledge category reference validation; wider typed contracts remain.
- SIZA-01-06: recipient-scoped notification read-state API; shared storage/search and inbox UI remain.
- SIZA-03-03: audited duplicate merge with deterministic row locking, same customer/owner/queue/tenant only; original messages retained and combined in target; merged assignment and reopen locked, chains denied. Full database/browser acceptance outstanding.
- SIZA-03-05: published category filtering and navigation; invitation flow outstanding.
- SIZA-04-02: scheduled publish checks current local approver role and entitlement via purpose-separated HMAC using existing CMS event key, denied approval returns to review, outages defer. External identity revocation, cross-store race and preview links remain.

New fields require isolated schema setup. Tests added, execution evidence tracked separately. All work packages remain Partial; no changes to Batch 05 or CI triggers.

### Iteration 3 CMS operations follow-up

- SIZA-04-01: tenant-scoped immutable reusable component registry; schemas snapshot into models at creation; operator UI. Reference lifecycle and integration verification remain.
- SIZA-04-04: transaction-serialized per-tenant asset reservation quota and usage API/UI. Default 1 GiB; configurable via SIZA_CMS_ASSET_QUOTA_BYTES. Pending uploads count conservatively; expiry/release, Harbor, variants and object storage verification remain.
- SIZA-04-06: current publication-state report over entry creation window, grouped by model and locale; UI. SEO, templates and browser acceptance remain.
- New schemas require isolated database setup. No full closure or build/DB/UI verification claim.

### Iteration 3 verification and inbox UI

Connected the existing workspace sidebar inbox to the recipient-scoped mark-read API, unread count and refresh; the SDK notification Store projection now reports persisted read state. Node v22.16.0 ran `node --test server/test/approval-check.test.mjs server/domains/business-suite/apps/api/src/support-rules.test.mjs` from an isolated copy of four exact committed blobs (a24a115a, 9443d18e, 37d2ae83d, 9a6a2f4b), with **4 passed, 0 failed, 0 skipped** (three new tests plus one existing). The local full checkout remains blocked: `git ls-remote` could not resolve github.com. No TypeScript build, actual database or browser checks were run. All three batches remain Partial; remaining development includes multi-organization membership, live subscription synchronization, wider typed schemas, domain event coverage, shared governed storage/search, automated intake, attachments, SLA pauses/holidays, invitations, analytics automation, CMS taxonomy, variants, SEO/templates and external provider verification. All original acceptance criteria remain in force.

## Iteration 4 — support and foundation

- SIZA-01-02: reject unknown authorization domains and malformed grants even for administrators; retain role/entitlement checks.
- SIZA-03-01: priority-to-queue routing rules with administrator controls; applies to new authenticated staff/customer tickets when no explicit queue is supplied. External email transport remains pending.
- SIZA-03-02: persistent limited-size attachments with per-ticket and tenant quotas, exact base64 validation, allowed TXT/PNG/JPEG types, idempotent request IDs, separate internal/customer visibility and download-only responses. This bounded PostgreSQL implementation is not the final Harbor provider or malware scanner; other file types and large files remain pending.
- SIZA-03-06: scoped daily creation cohorts and response SLA summary UI. Historical state snapshots and automation remain pending.
New schema setup and DB/browser integration still required. No statuses advanced to Closed without original acceptance evidence.

### Iteration 4 — CMS operations and event coverage

- SIZA-01-05: transactional source events for CMS create/update/unpublish/archive and corresponding signed ingress allowlist; publish retains its existing path. Other source domains and event coverage remain pending.
- SIZA-04-02: token-free authenticated preview deep links; normal CMS authorization still required; no public bearer share link.
- SIZA-04-03: internal folder/tag metadata, bounded bulk replacement, tenant/model filtering and opt-in singleton published locale fallback (no ambiguous collection matching).
- SIZA-04-05: unpublish/archive events persisted in the same transaction, signed webhook queue preserved; administrator bounded pruning of successful deliveries older than 30 days, never pending or dead letters.
- SIZA-04-06: validated immutable content templates with UI and API; creating from a template revalidates references. SEO metadata and deeper template lifecycle remain.
Database migration/schema push and runtime checks still required. No other batches or CI triggers changed.

### Iteration 4 — verification and residual closure

Node v22.16.0: exact Git blob hashes 2f3471eaca11a75d02e7e293a86670b1525fc07c and a871fbb5b682cb1fb6313930a5ab46f704c13fda matched isolated local files. Ran node --test on support-attachment.test.mjs: 2 passed, 0 failed. New TypeScript policy test has not run. Local git ls-remote returned Could not resolve host: github.com; pnpm not installed in this execution environment. Full dependency build, migrations, database integration, provider and browser tests remain unexecuted.

| Batch | Residual functional work |
| --- | --- |
| 01 | Multi-organization membership, auxiliary domain authorization, subscription sync, typed contracts, other domain events, shared Harbor storage/search |
| 03 | External email ingestion, Harbor/large attachment provider and malware scanning, merge integration, SLA pause/holiday/auto-escalation, verified customer invitations, historical analytics automation |
| 04 | Component reference lifecycle, external identity revocation, collection translation matching, asset reservation expiry/variants/Harbor, receiver-side signature verification, SEO metadata |

All 18 targeted packages remain Partial. Iteration 4 advanced nine distinct work packages (01-02, 01-05, 03-01, 03-02, 03-06, 04-02, 04-03, 04-05, 04-06); counts represent implementation increments, not acceptance. No Batch 05 feature changes or CI trigger changes.
## Iteration 5 — SLA lifecycle

SIZA-03-04: persisted per-ticket calendar snapshots, local-date holidays, explicit audited pause/resume with remaining business time, rejection of already-breached pauses, and a bounded automatic overdue escalation worker with atomic audit and owner notification event. Active paused tickets excluded from overdue reports; paused merges and resolution blocked until resume. Existing tickets lacking snapshots use elapsed-time semantics on pause/resume; new tickets snapshot the current calendar. Manual escalation tightens outstanding deadlines from escalation time rather than recomputing from original creation. No live schema or runtime verification yet. New schema columns require migration/isolated schema push before launch. Tests cover the working-time arithmetic; worker concurrency and HTTP/browser acceptance require PostgreSQL and the application build.

### Iteration 5 — CMS editorial lifecycle

SIZA-04-03: immutable tenant/model translation group identity; creation can reference an existing entry as translation source; one active variant per locale (database unique index); published collection fallback requires an explicit translation group. Legacy entries get a group on first translation; no bulk automatic inference of historical relationships. SIZA-04-06: validated SEO title/description/canonical/noIndex draft metadata, versioned revision snapshots, optimistic editor version fence, restore and publish snapshots, public delivery exposes published SEO only. Integrated editor and translation-source UI. Existing API consumers can omit the optional expected revision for compatibility. Full database/HTTP/browser verification outstanding.

### Iteration 5 — subscription entitlement synchronization

SIZA-01-03: trusted billing bridge ingress with a dedicated HMAC secret, timestamp verification via SDK WebhookService, strict event identity and monotonically increasing per-organization revision, transaction/organization row lock, idempotent current-event retry, stale/conflicting revision rejection, plan-to-domain mapping from operator configuration, SDK evaluatePlanEntitlement, atomic organization entitlement update and audit, admin status UI. Suspended/canceled subscriptions produce no enabled domain entitlements. Existing local plan settings remain until first verified event; no billing credentials or vendor-specific event mapping supplied. Set SIZA_BILLING_SYNC_SECRET (>=32 characters) and SIZA_BILLING_PLAN_DOMAINS (JSON mapping plan keys to arrays of known base domains) only on Business Suite. POST /business-suite/api/workspace/billing-sync with JSON fields in canonical order eventId, organizationId, revision, planKey, state; sign JSON.stringify(parsed envelope) with SDK WebhookService and x-sapling-timestamp/x-sapling-signature headers. Source billing bridge must independently verify provider events and persist its authoritative revision; this is not a direct payment-provider webhook or proof of live synchronization. Schema setup, TypeScript tests, database replay/concurrency and provider acceptance remain outstanding.

### Iteration 5 — acceptance evidence

Durable billing event receipts now preserve event identities across later revisions; duplicate events never reactivate a canceled subscription. Added PostgreSQL-backed HTTP/concurrency tests for signed billing synchronization and the actual SLA worker (isolated schema, opt-in SIZA_TEST_DATABASE_URL, wired into API test script). They have not been run because no test database or dependency installation is available. Executed the focused dependency-free suites on Node 22.16.0 against exact Git blobs c95ea34c978dea6cff47ba5b5f6bbe01f12c0ffe, 6bfdf8c5edd311215bb14bb141a59792e423ae0c, 7ac7240b5f2de43c56a3966b0dea7716ba057a80 and abf8a2505c52e6aef4f0e992f88b22c679b32fd5: **7 passed, 0 failed, 0 skipped** (2 new, 5 existing). Full checkout still fails DNS, pnpm/dependencies and PostgreSQL unavailable; no full build or live UI/DB/provider acceptance. All original closure conditions remain intact.

### Iteration 5 — reference lifecycle integrity

CMS create, draft updates, template creation, publish, archive and unpublish now serialize on a tenant reference-graph transaction lock. Publication validates relation targets are currently published; unpublish rejects incoming published relations; archive also rejects incoming active draft/template references. Checks inspect declared direct and component-nested relation fields against draft and published snapshots, not unrelated text, and exclude other tenants. Historical revision restoration revalidates current targets. Existing cyclic/unpublished references require editorial remediation before publication; no destructive cleanup performed. Added opt-in PostgreSQL integration test and CMS test command. These database-dependent changes remain unverified in this environment.

### Iteration 5 — remaining closure gates

The release verification script now invokes the CMS package test command, including the reference lifecycle database test. Template deletion is tenant/model scoped, serialized and audited so an obsolete template dependency can be removed by an authorized editor. No pipeline triggers modified.

| Package | Current functional state | Remaining development / evidence |
| --- | --- | --- |
| SIZA-01-01 | Existing verified single-organization membership | Multi-organization membership and safe switching across every domain; live identity revocation |
| SIZA-01-02 | Domain and team access controls | Fine-grained and auxiliary domain authorization; negative DB/browser tests |
| SIZA-01-03 | SDK-backed, signed, versioned billing bridge ingestion and entitlement status | Actual verified provider bridge, configuration, DB/HTTP/browser acceptance |
| SIZA-01-04 | Canonical references and existing typed contracts | Remaining typed business contracts and integration evidence |
| SIZA-01-05 | Outbox, receipts, CMS lifecycle events | Remaining source domain event coverage and runtime evidence |
| SIZA-01-06 | Inbox, read state, bounded scoped search/export | Shared governed Harbor storage and search integration |
| SIZA-03-01 | Authenticated intake and routing | Verified external email ingestion |
| SIZA-03-02 | Ticket messages, tags, assignment, limited attachments | Harbor-backed uploads and malware scanning |
| SIZA-03-03 | Transactional merge and lifecycle fences | DB concurrency and browser acceptance |
| SIZA-03-04 | SLA policy snapshot, holidays, pause/resume and automatic escalation | Full DB/HTTP/browser acceptance and calendar performance tests |
| SIZA-03-05 | Portal, published knowledge, categories and CSAT | Verified invitations |
| SIZA-03-06 | Workload and creation cohorts | Historical snapshots and automation |
| SIZA-04-01 | Typed fields, immutable components, reference lifecycle checks | DB/HTTP/browser acceptance, cyclic/legacy content remediation |
| SIZA-04-02 | Editorial revision fences, preview links, local approver rechecks | External identity revalidation and runtime acceptance |
| SIZA-04-03 | Tags, folders, bulk actions, translation groups and fallback | DB/HTTP/browser acceptance and legacy translation mapping |
| SIZA-04-04 | Asset reservation quota and scoped signed S3 operations | Reservation expiry, Harbor, variants and provider verification |
| SIZA-04-05 | Durable signed delivery, retries, replay and pruning | Receiver-side signature/replay verification and runtime evidence |
| SIZA-04-06 | Templates, versioned SEO metadata and reports | DB/HTTP/browser acceptance |

All 18 packages remain Partial per original criteria. Development for SLA lifecycle, CMS reference integrity, collection translation matching and SEO is substantially advanced, but cannot be certified as complete without integrated verification. Actual remaining functionality still exists in other packages. No fake provider completion, status promotion or unverified release claim. Apply schemas only to disposable development/test databases using documented db:push; review a migration plan before production rollout. As of commit 392a46e, GitHub Actions returned zero runs. Full checkout blocked by DNS, no dependency installation or test DB available. 
