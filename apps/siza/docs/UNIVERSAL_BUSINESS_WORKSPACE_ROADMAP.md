# Siza universal business workspace — product and engineering roadmap

Status: development started in all 12 batches (72/72 work packages). Scope: consolidated PR #126 against main; #125 is superseded and its entire ancestry is retained. Acceptance closure is tracked separately from code changes. Baseline: `54f83379a74e820f7b0a83295155b2a3d6dd798e`.

## Product intent

Siza is a single modular business workspace covering LMS, Support, CMS, Forms, Ads, CRM, Pre-sales, HRMS and Workforce Management (WFM). Ads means advertising campaign management, not an ad exchange. Pre-sales covers discovery through technical/commercial handoff. All existing Finance, Procurement, Revenue, Governance, Project, Product, Operations, Web Builder, Vaulta, Task Master and configuration capabilities remain. Do not fork a separate app or remove existing features.

## Baseline evidence

| Domain | Existing source / foundation | Gap to target |
| --- | --- | --- |
| LMS | `server/domains/lms`: course, chapter, section, enrollment and auth routes; `ui/domains/lms` course pages | Learner progress, assessment, certificates, operations and access checks |
| Support | Business Suite CareOS, SuccessOS, KnowledgeOS: tickets, customers, SLA policies, articles | Agent inbox, ticket lifecycle, portal, SLA execution |
| CMS | `server/domains/cms/apps/api`: models, entries, delivery, revisions, locales, assets, webhooks; existing CMS editor | Tenant isolation, editorial scheduling, delivery hardening |
| Forms | `server/domains/forma`: builder CRUD, publish, responses, stats; Forma UI | Protected admin access, versioned submissions, rules, integrations |
| Ads | ReachOS campaigns, audiences, content assets, marketing events, attribution records | Campaign execution, budgets, reporting, provider adapters |
| CRM | DealOS contacts, leads, opportunities, quotes, contracts | Typed relationships, pipeline, conversion, forecast |
| Pre-sales | DealOS opportunities, quotes, contracts | Dedicated discovery/demo/POC/RFP/proposal workflow |
| HRMS | PeopleOS and TalentOS employees, leave, reviews, training, hiring | Employee lifecycle, permissions, payroll interface |
| WFM | WorkforceOS capacity plans and resource assignments | Roster, shift, attendance, timesheets, demand planning |

Evidence files: `server/src/domains.mjs`, `ui/src/common/layout/index.tsx`, `ui/domains/business-suite/src/workspace-config.json`, `ui/domains/business-suite/src/App.tsx`, `server/domains/business-suite/apps/api/src/{index,business-routes,business-schema,schema}.ts`, LMS course routes/model, Forma form/response routes and CMS API index. Existing Business Suite v2 generic JSON data records and three generic CRUD routes are not evidence of finished domain transactions. LMS active course routes have commented-out admin middleware variants; CMS authentication uses role/id rather than an evidenced tenant claim; Forma route files need explicit admin-access verification. These are P0 gates, not verified runtime exploit findings. Existing v1/v2 schema definitions overlap; reconcile ownership before extending.

## Architecture and reuse

- One Siza shell and public gateway; add dedicated domain screens and typed domain services inside existing UI/server trees. Keep existing isolated process and database boundaries initially. Avoid a forced DB/Express rewrite. Business Suite owns Ads, CRM, Pre-sales, HRMS, WFM and Support, with dedicated modules and route contracts; existing LMS, CMS and Forms services retain ownership.
- Verified tenant membership, scoped permissions and canonical IDs at service boundaries. Use PostgreSQL typed records, constraints and transactions for new Business Suite operations; preserve existing MongoDB domain stores. No cross-database foreign keys; validate references via service contracts and events. Greenfield fresh-install schema is the baseline; no compatibility shims for external consumers. Retain historical docs.
- Evaluate existing `packages/kingsman`, `middleware`, `security`, `types`, `sdk`, `adapters`, `harbor`, `observability`, `miner`, `search`, `charts`, `data-grid`, `murphi-ui`, `uikit`, `testing` and `quality-*` before writing replacements. These packages exist in the repository; exact compatibility with standalone Siza must be verified. Use explicit package/build contracts, not deep private imports.
- Event envelopes: event ID, type/version, tenant ID, aggregate ID, actor, correlation ID, timestamp, minimal payload. Transactional outbox in owning datastore, durable consumer dedupe, retries and dead-letter handling. Do not expose private HR/customer data through shared search or events.
- Security: default deny, tenant-scoped reads and writes, audit sensitive transitions, signed uploads/webhooks, bounded data access, consent/retention, no real ad spend or payroll submission in mock tests. Governance dev-only restriction remains until verified authorization is implemented and tested.

## Batch roadmap and closure tracker

72 planned engineering work packages across 12 batches (6 each). Each row includes implementation scope and acceptance evidence; initially Planned; Batches 01–04 have implementation evidence in [Batch 01](BATCH_01_FOUNDATION.md), [Batch 02](BATCH_02_LMS.md), [Batch 03](BATCH_03_SUPPORT.md) and [Batch 04](BATCH_04_CMS.md). Batches 05–10 are tracked in [Batches 05–10](BATCHES_05_10_BUSINESS_DOMAINS.md). Batches 11–12 are tracked in [Cross-domain integration](BATCH_11_INTEGRATIONS.md) and [Production readiness](BATCH_12_RELEASE_READINESS.md). Automated CI, DevSecOps and Documentation Pages triggers are temporarily paused; this does not waive the acceptance criteria. P0 = security/core prerequisites; P1 = business-complete workflows; P2 = optional advanced/provider-specific functionality. A mixed-priority batch ships P0 gates before dependent P1/P2 work. Batch 01 and security/build checks in Batch 12 are continuous prerequisites; Batches 02–10 can be developed independently after foundation, with Batch 11 integration as contracts stabilize. Mock providers are not live verification.

### Batch 01 — Shared foundation (P0)

| ID | Work package | Scope and acceptance criteria | Status |
| --- | --- | --- | --- |
| SIZA-01-01 | Identity and organization | Use verified identity and tenant membership across all nine domains; deny invalid or cross-tenant access, including LMS/CMS/Form administration. | Partial — additional implementation; integration acceptance pending |
| SIZA-01-02 | Permission model | Define domain action scopes and record ownership; negative tests cover employee private data, support queues, drafts and sales records. | Partial — additional implementation; integration acceptance pending |
| SIZA-01-03 | Workspace navigation | Add nine domain entry points with deep links, entitlement-aware navigation and shared loading/error/empty states; retain all existing routes. | Partial — additional implementation; integration acceptance pending |
| SIZA-01-04 | Business data contracts | Establish canonical customer, contact, employee, campaign and content references; typed schemas, tenant-scoped FKs or validated service references; reconcile v1/v2 duplicate table mappings. | Partial — additional implementation; integration acceptance pending |
| SIZA-01-05 | Workflow and event foundation | Add durable outbox, typed events, idempotent consumers, retry and replay; demonstrate duplicate delivery has one effect. | Partial — additional implementation; integration acceptance pending |
| SIZA-01-06 | Shared services | Integrate existing notification, file, search, audit, reporting and UI primitives through adapters; authorization applies to exports and signed links. | Partial — additional implementation; integration acceptance pending |

### Batch 02 — LMS (P0/P1)

| ID | Work package | Scope and acceptance criteria | Status |
| --- | --- | --- | --- |
| SIZA-02-01 | Course authoring | Extend course/section CRUD with media, prerequisites, drafts, preview and publishing approval; learners cannot read unauthorized drafts. | Partial — initial implementation; acceptance pending |
| SIZA-02-02 | Learning catalog and enrollment | Catalog, categories, search, cohorts, assignments and enrollment approval; duplicate enrollment prevented. | Partial — initial implementation; acceptance pending |
| SIZA-02-03 | Learner experience | Player, bookmarks, resume, lesson completion and persisted progress; refresh restores accurate state. | Partial — initial implementation; acceptance pending |
| SIZA-02-04 | Assessments | Question banks, quizzes, attempt limits, grading and feedback; scores calculated server-side. | Partial — initial implementation; acceptance pending |
| SIZA-02-05 | Certification | Completion rules, certificates, expiry and recertification; certificates issued only for verified completion. | Partial — initial implementation; acceptance pending |
| SIZA-02-06 | Learning operations | Instructor dashboard, attendance, learning reports, HR training sync and notifications; managers see authorized employees only. | Partial — initial implementation; acceptance pending |

### Batch 03 — Support system (P0/P1)

| ID | Work package | Scope and acceptance criteria | Status |
| --- | --- | --- | --- |
| SIZA-03-01 | Helpdesk intake | Portal, email and form intake, deduplication, customer/contact linking; untrusted payloads validated. | Partial — initial domain implementation; acceptance pending |
| SIZA-03-02 | Ticket workspace | Threaded replies, internal notes, attachments, tags, queues, assignments and search; internal notes hidden from customers. | Partial — initial domain implementation; acceptance pending |
| SIZA-03-03 | Ticket lifecycle | Typed statuses, transitions, reopen, merge and escalation with audited changes; invalid transitions rejected. | Partial — initial domain implementation; acceptance pending |
| SIZA-03-04 | SLA engine | Business hours, first response/resolution clocks, pause rules and escalations; deterministic timezone tests. | Partial — initial domain implementation; acceptance pending |
| SIZA-03-05 | Self-service | Knowledge articles, categories, search, feedback and authenticated customer portal; unpublished content private. | Partial — initial domain implementation; acceptance pending |
| SIZA-03-06 | Support analytics | Backlog, response time, resolution, CSAT, agent workload and automation rules; metrics reconcile with ticket events. | Partial — initial domain implementation; acceptance pending |

### Batch 04 — CMS (P0/P1)

| ID | Work package | Scope and acceptance criteria | Status |
| --- | --- | --- | --- |
| SIZA-04-01 | Content modeling | Typed fields, relationships, reusable components and validation; schema constraints enforced on writes. | Partial — initial domain implementation; acceptance pending |
| SIZA-04-02 | Editorial workflow | Draft/review/approve/publish/schedule/unpublish with role checks, preview and immutable revisions. | Partial — initial domain implementation; acceptance pending |
| SIZA-04-03 | Content organization | Locales, taxonomy, folders, bulk operations and full-text search; locale fallback explicit. | Partial — initial domain implementation; acceptance pending |
| SIZA-04-04 | Asset library | Use existing object storage patterns, upload limits, metadata, variants and signed access; verify object ownership. | Partial — initial domain implementation; acceptance pending |
| SIZA-04-05 | Delivery and integration | Tenant-bound public delivery, pagination, cache invalidation and signed webhook delivery; no draft leakage. | Partial — initial domain implementation; acceptance pending |
| SIZA-04-06 | Content operations | SEO metadata, reusable templates, content calendar, revision compare/restore and publication reports. | Partial — initial domain implementation; acceptance pending |

### Batch 05 — Forms (P0/P1)

| ID | Work package | Scope and acceptance criteria | Status |
| --- | --- | --- | --- |
| SIZA-05-01 | Builder expansion | Sections, reusable templates, conditional branching, calculations and validation; reject cycles and invalid schemas. | Partial — domain implementation; acceptance pending |
| SIZA-05-02 | Publication and access | Versioned publication, public/private/embed modes, scheduling, expiry and access controls; drafts not public. | Partial — domain implementation; acceptance pending |
| SIZA-05-03 | Response lifecycle | Server-validated submissions, autosave, edit policy, deduplication and spam controls; replay safe. | Partial — domain implementation; acceptance pending |
| SIZA-05-04 | Advanced inputs | File upload, rating, matrix, date/time, signature capture and accessibility; signed file access and validation. | Partial — domain implementation; acceptance pending |
| SIZA-05-05 | Automation | Approval flows, notifications, signed webhooks, CRM lead and support ticket creation; retry without duplicates. | Partial — domain implementation; acceptance pending |
| SIZA-05-06 | Analytics and exports | Funnels, completion, drop-off, response filters, CSV exports and consent/retention controls; export permission tests. | Partial — domain implementation; acceptance pending |

### Batch 06 — Ads (P0/P1/P2)

| ID | Work package | Scope and acceptance criteria | Status |
| --- | --- | --- | --- |
| SIZA-06-01 | Campaign hierarchy | Advertiser accounts, campaigns, ad groups, ads, creatives, objectives and validated lifecycle states. | Partial — domain implementation; acceptance pending |
| SIZA-06-02 | Audience and targeting | Segments, exclusions, placement rules, consent and audience eligibility; no sensitive-data targeting by default. | Partial — domain implementation; acceptance pending |
| SIZA-06-03 | Budget and approvals | Currency-aware budgets, schedules, pacing and approval gates; no spend without explicit approval. | Partial — domain implementation; acceptance pending |
| SIZA-06-04 | Creative workflow | CMS-backed assets, variants, preview, landing-page links and review history. | Partial — domain implementation; acceptance pending |
| SIZA-06-05 | Measurement | Impressions/clicks/conversions, UTM attribution, cost metrics and reporting; dedupe event ingestion. | Partial — domain implementation; acceptance pending |
| SIZA-06-06 | Provider integration | Mock adapter first; explicit credentials, quotas, reconciliation and pause switch for external networks; no live campaign/spend by default. | Partial — domain implementation; acceptance pending |

### Batch 07 — CRM (P0/P1)

| ID | Work package | Scope and acceptance criteria | Status |
| --- | --- | --- | --- |
| SIZA-07-01 | Customer and account records | Companies, contacts, relationships, ownership, custom fields and duplicate merge with audit. | Partial — domain implementation; acceptance pending |
| SIZA-07-02 | Lead management | Capture, qualification, scoring, routing, source tracking and convert-to-opportunity; conversion atomic and replay safe. | Partial — domain implementation; acceptance pending |
| SIZA-07-03 | Sales pipeline | Configurable stages, kanban, opportunity detail, activity timeline and stage constraints. | Partial — domain implementation; acceptance pending |
| SIZA-07-04 | Sales engagement | Tasks, reminders, meetings, email logging and templates; consent and scoped visibility enforced. | Partial — domain implementation; acceptance pending |
| SIZA-07-05 | Revenue workflow | Products, price books, quotes, approval, contracts, won/lost and customer handoff; consistent currency math. | Partial — domain implementation; acceptance pending |
| SIZA-07-06 | CRM intelligence | Forecast, funnel conversion, weighted pipeline, territory/team dashboards and controlled import/export. | Partial — domain implementation; acceptance pending |

### Batch 08 — Pre-sales (P0/P1)

| ID | Work package | Scope and acceptance criteria | Status |
| --- | --- | --- | --- |
| SIZA-08-01 | Discovery and qualification | Requirements, stakeholders, use cases, qualification checklist and opportunity link. | Partial — domain implementation; acceptance pending |
| SIZA-08-02 | Demo management | Demo requests, scheduling, owners, templates and outcome tracking; prevent double booking. | Partial — domain implementation; acceptance pending |
| SIZA-08-03 | Solution workspace | Architecture/design documents, solution catalog, technical fit, estimates and review workflow. | Partial — domain implementation; acceptance pending |
| SIZA-08-04 | RFP and RFI | Questionnaires, response library, deadlines, evidence, versioning and approval. | Partial — domain implementation; acceptance pending |
| SIZA-08-05 | POC and evaluation | Success criteria, trial plan, milestones, risk register, feedback and sign-off. | Partial — domain implementation; acceptance pending |
| SIZA-08-06 | Proposal and sales handoff | Versioned proposals, commercial review, acceptance, CRM stage update and delivery handoff; audited one-time transition. | Partial — domain implementation; acceptance pending |

### Batch 09 — HRMS (P0/P1/P2)

| ID | Work package | Scope and acceptance criteria | Status |
| --- | --- | --- | --- |
| SIZA-09-01 | Employee system of record | Directory, employee profile, org chart, departments, employment lifecycle and field-level privacy. | Partial — domain implementation; acceptance pending |
| SIZA-09-02 | Recruitment and onboarding | Jobs, applicants, interview panels, scorecards, offers, onboarding checklist and secure document handling. | Partial — domain implementation; acceptance pending |
| SIZA-09-03 | Leave and attendance policy | Entitlements, holiday calendars, accrual rules, requests and manager approval; no duplicate accrual. | Partial — domain implementation; acceptance pending |
| SIZA-09-04 | Performance and skills | Goals, review cycles, feedback, skills matrix and learning assignments with scoped manager access. | Partial — domain implementation; acceptance pending |
| SIZA-09-05 | Compensation and payroll interface | Salary history, pay components, approved time exports and payroll adapter boundaries; restrict sensitive fields; statutory calculation deferred pending jurisdiction validation. | Partial — domain implementation; acceptance pending |
| SIZA-09-06 | Employee self-service | Profile change requests, documents, offboarding, HR case requests and people analytics; retention and offboarding revocation tests. | Partial — domain implementation; acceptance pending |

### Batch 10 — Workforce management (P0/P1)

| ID | Work package | Scope and acceptance criteria | Status |
| --- | --- | --- | --- |
| SIZA-10-01 | Resource and skills planning | Employee/contractor availability, skill requirements, capacity and project assignments; use HRMS identity. | Partial — domain implementation; acceptance pending |
| SIZA-10-02 | Shift scheduling | Templates, rosters, availability, timezone-aware scheduling and overlap checks; approval/publish lifecycle. | Partial — domain implementation; acceptance pending |
| SIZA-10-03 | Time and attendance | Clock-in/out, breaks, corrections, approval and immutable history; handle offline replay and DST. | Partial — domain implementation; acceptance pending |
| SIZA-10-04 | Timesheets | Project/cost-center allocation, submit/approve/reject/lock and payroll export; no duplicate payment/export effects. | Partial — domain implementation; acceptance pending |
| SIZA-10-05 | Workforce optimization | Demand forecasts, coverage warnings, overtime thresholds and suggested assignments; human confirmation required. | Partial — domain implementation; acceptance pending |
| SIZA-10-06 | Field operations | Task dispatch, shift swaps, absence handling, manager dashboard and utilization reporting; audit approvals. | Partial — domain implementation; acceptance pending |

### Batch 11 — Cross-domain workflows (P1)

| ID | Work package | Scope and acceptance criteria | Status |
| --- | --- | --- | --- |
| SIZA-11-01 | Ads to CRM | Campaign and UTM events plus form submission create a deduplicated, consent-aware CRM lead. | Partial — implementation and verification tooling; acceptance pending |
| SIZA-11-02 | CRM to pre-sales | Qualified opportunity triggers discovery/POC; approved proposal updates CRM and creates handoff. | Partial — implementation and verification tooling; acceptance pending |
| SIZA-11-03 | CRM to support | Closed-won customer record enables onboarding and support context without exposing sales-private data. | Partial — implementation and verification tooling; acceptance pending |
| SIZA-11-04 | HRMS to LMS | Employee onboarding assigns courses; completion returns verified training status. | Partial — implementation and verification tooling; acceptance pending |
| SIZA-11-05 | HRMS to WFM | Approved leave and employee availability update roster constraints; approved timesheets feed payroll interface. | Partial — implementation and verification tooling; acceptance pending |
| SIZA-11-06 | CMS/Forms to Support and Ads | Published knowledge content powers helpdesk; approved assets feed campaigns; form intake links to ticket/lead through typed events. | Partial — implementation and verification tooling; acceptance pending |

### Batch 12 — Verification and release (P0/P1)

| ID | Work package | Scope and acceptance criteria | Status |
| --- | --- | --- | --- |
| SIZA-12-01 | Regression and parity | Inventory prior routes, assets and docs; run existing gateway tests plus end-to-end domain workflows. | Partial — implementation and verification tooling; acceptance pending |
| SIZA-12-02 | Database and API verification | Fresh-install schemas, constraints, pagination, concurrency, idempotency, tenant and RBAC integration tests for every batch. | Partial — implementation and verification tooling; acceptance pending |
| SIZA-12-03 | UI verification | Playwright coverage for admin/operator/end-user journeys, navigation and accessibility; no placeholder actions. | Partial — implementation and verification tooling; acceptance pending |
| SIZA-12-04 | Security and privacy | Threat model, negative access tests, upload/webhook validation, secret handling, retention and SCA/SAST; governance remains dev-only until identity gate closes. | Partial — implementation and verification tooling; acceptance pending |
| SIZA-12-05 | Build and operations | Reproducible lockfiles, builds, health checks, structured telemetry, backup/restore and CI coverage for standalone Siza. | Partial — implementation and verification tooling; acceptance pending |
| SIZA-12-06 | Release evidence | Record tests, provider mock/live boundaries, unresolved blockers and docs; no completion status without reproducible evidence. | Partial — implementation and verification tooling; acceptance pending |

## Metrics and definition of done

| Metric | Baseline |
| --- | ---: |
| Batches | 12 |
| Planned work packages | 72 |
| Implemented and verified | 0 |
| Partial | 72 |
| Planned, not yet started | 0 |

These metrics track new roadmap work, not total existing Siza maturity. A row closes only with working UI where applicable, typed API and persistence, authorization and negative tests, automated unit/integration/browser evidence, operational docs and passing relevant CI. Use Partial, Implemented / verification pending, Blocked or Closed with links to evidence. Never count a schema or static form alone as complete.

External dependencies: ad provider credentials and platform approvals, mail/webhook infrastructure, production identity setup, storage and databases, payroll jurisdiction and provider verification. Local mocks should unblock development but must not be represented as live integrations. No new production exposure of Governance is authorized.

## Consolidated development coverage

72 of 72 planned work packages now have implementation or verification tooling started (100% development coverage). This is not 100% completed functionality, 100% test coverage, or a release approval. All 72 remain partial until their individual acceptance criteria and residual development priorities are satisfied. Batches 11–12 add six integration work packages and six release-readiness work packages. The locally verified dependency-free suite passed 36/36 tests at commit `65f442efaa959126e8c1372db9e02e8293721a88`. Full build, database and browser results are not available. See the individual trackers for evidence and remaining work.

## Targeted closure iteration

See [closure evidence](CLOSURE_BATCHES_01_03_04_05.md) for Batches 01, 03, 04 and 05 targeted implementation. These are incremental changes; full acceptance remains pending and status counts are unchanged.

## Targeted closure iteration 2

See [closure evidence](CLOSURE_BATCHES_01_03_04_05.md#iteration-2--foundation-support-and-cms-only). Remaining acceptance and development stay open.

## Targeted closure iteration 3

See [closure tracker](CLOSURE_BATCHES_01_03_04_05.md#iteration-3--additional-functional-closure) for implementation increments and residual requirements. Work package acceptance remains open.

## Targeted closure iteration 4

See [closure tracker](CLOSURE_BATCHES_01_03_04_05.md#iteration-4--verification-and-residual-closure) for verified test evidence and outstanding development. Original acceptance criteria remain unchanged.

## Targeted closure iteration 5

See [closure gates and acceptance evidence](CLOSURE_BATCHES_01_03_04_05.md#iteration-5--remaining-closure-gates). The tracker distinguishes implementation from verified closure; original criteria are unchanged.
