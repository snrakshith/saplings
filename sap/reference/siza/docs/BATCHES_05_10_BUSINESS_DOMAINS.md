# Batches 05–10 — Business domain implementation

PR #126 is now the consolidated PR against main. PR #125 was closed as superseded after verifying all its commits are ancestors of #126; the original branch remains. These are initial/extended implementations, not acceptance closure. All 36 work packages have partial code coverage; no production readiness certification is claimed.

| ID | Implemented | Remaining development / acceptance |
| --- | --- | --- |
| 05-01 | Section labels, forward-only conditional question graph, server-side schema and answer validation, builder controls | Template library, calculated fields, richer branch operators |
| 05-02 | Versioned publication snapshot, private/public/embed access modes, open/close windows, republish UI | Immutable historical publication registry, scoped embed origins, invitation workflow |
| 05-03 | Validated submissions, unique request key and payload fingerprint, authenticated single-response constraint, rate limits | Server-side autosave, editing policy, stronger abuse controls |
| 05-04 | Existing rating/date inputs hardened, number and checkbox normalization, labels | File, matrix, time and signature inputs, accessibility testing |
| 05-05 | Existing durable publication/submission events retained | Approval automation, external webhook and lead/ticket routing |
| 05-06 | Existing response stats, bounded permissioned CSV export, formula-injection protection, stable question IDs | Funnel/drop-off measurement, advanced filters, consent/retention lifecycle |
| 06-01 | Advertiser accounts, ad groups, ads, creatives, typed campaign contracts and SDK state transitions | Full hierarchy editor and network-specific objectives |
| 06-02 | Audience rules, exclusions, placement, explicit consent flag | Eligibility evaluation, consent evidence, sensitive-targeting prevention across providers |
| 06-03 | Integer minor-unit budgets, currency, schedule, admin-only mock launch, simulated cost cap | Multi-level budget approval, pacing, reconciliation |
| 06-04 | Creative records, CMS reference validation, HTTPS landing links | Variants, preview, approval history |
| 06-05 | Mock impression/click/conversion ingestion with request dedupe, bounded report | UTM attribution, conversion identity and derived metrics UI |
| 06-06 | Mock-only local operation, no provider spend call | Real provider adapter, credentials, reconciliation and pause controls |
| 07-01 | Companies, typed contacts and ownership, reference checks | Duplicate merge, relationship graph and custom field editor |
| 07-02 | Typed lead score/source, qualification transitions, transactional one-time lead conversion | Routing rules, automated scoring, intake channels |
| 07-03 | Typed opportunity amounts/currency/probability, stage constraints, existing list UI | Configurable stages, kanban, richer details |
| 07-04 | Sales activity records for tasks, meetings, calls and email logs | Reminders, actual email integration, consent enforcement |
| 07-05 | Price books, quote approval states, proposal handoff with terms matching | Contract workflow, product lines and billing/customer onboarding handoff |
| 07-06 | Weighted pipeline forecast per currency and stage, existing protected exports | Import workflow, team dashboards and historical trends |
| 08-01 | Discovery records with opportunity, requirements, stakeholders, qualification | Structured qualification checklist and review |
| 08-02 | Demo records with presenter/date and overlap guard | Calendar integration, template library, reminders |
| 08-03 | Solution design, CMS reference, fit and currency estimate | Architecture document editor, solution catalog |
| 08-04 | RFP response records, question/answer, deadline and evidence URL | Questionnaire import, reusable library, approvals/versioning |
| 08-05 | Evaluation criteria, milestone, risk and outcome records | Structured milestones, feedback and sign-off workflows |
| 08-06 | Proposal version field, guarded approval and atomic one-time CRM won handoff | Immutable proposal history, delivery/customer handoff and acceptance evidence |
| 09-01 | Existing employee records and privacy, department records | Org chart, employment lifecycle and manager/self-service access |
| 09-02 | Existing jobs/candidates/interviews/offers, typed onboarding checklists | Interview panels, scorecards, secure documents |
| 09-03 | Annual calendar-day leave policy, approval guard, overlapping leave and balance checks, usage summary | Holiday/workday accrual, manager approval, attendance policy |
| 09-04 | Employee goals and skill records with private HR access | Review-cycle workflow, manager reporting and LMS synchronization |
| 09-05 | Restricted compensation records in integer minor units and approval states | Salary history policy, pay components, approved time export, payroll adapter; statutory calculation deferred |
| 09-06 | Private HR case records, existing employee privacy | Employee self-service, profile change, offboarding and people analytics |
| 10-01 | Existing capacity plans/resource assignments, employee availability and reference checks | Capacity calculations, skill matching, contractor lifecycle |
| 10-02 | Shift templates and shifts, explicit timezone offsets, overlap guard, approval status | Recurring rosters, publish/notification workflow |
| 10-03 | Typed time entries within approved shifts, overlap and break validation, approval | Clock-in/out, corrections, offline replay, immutable event history |
| 10-04 | Typed timesheet records, time interval/minute bounds and approval states | Reconcile entries, locked payroll export, cost-center allocation |
| 10-05 | Coverage requirement and shortfall report against approved shifts | Demand forecasting, skill-aware optimization, overtime thresholds |
| 10-06 | Shift swap request and field assignment records | Apply approved swaps, dispatch, absences and utilization dashboards |

## Implementation and reuse

Existing Business Suite canonical tables are retained. 29 additional resource types extend the shared navigation/configuration and typed API. Dedicated domain actions live under /business-suite/api/domain. Core routes continue to use the shared organization, entitlement, ownership, reference checks, transactional audit and outbox. Legacy mutation endpoints for contracted resources are directed to v2 instead of bypassing validation.

Forms keeps draft and published snapshots separate; submissions include publication version and a request key. Private access uses the shared workspace membership service. Single submission requires an authenticated identity, not an unverified email address. Existing public embed mode is public, not an origin-restricted credential. CSV export is limited to 1000 responses and requires export permission. Public submissions are not a proof of identity or consent.

SDK reuse: growth.transitionCampaign, reporting.reportingWindow, data-exchange.previewImport; existing SDK notification processing and UIkit debounced search remain in use. The SDK is built at the root before standalone service startup.

Dedicated operations:
- POST /crm/leads/:id/convert, GET /crm/forecast
- POST /ads/campaigns/:id/measure, GET /ads/campaigns/:id/report (mock only)
- POST /presales/proposals/:id/handoff (administrator with CRM and pre-sales access, matching commercial terms, opportunity in negotiation)
- GET /hrms/leave-summary (private HR scope)
- GET /wfm/coverage (skill requirements are not evaluated)

Schedule and leave guards serialize typed writes using the organization row; this is a conservative correctness-first design, not a high-throughput scheduler. Time entries require approved shifts. Timesheet minutes are manually supplied, not reconciled payroll facts. Swap requests do not apply changes to shifts. Do not run real provider operations, send money, or calculate statutory payroll using these records.

## Verification

The new TypeScript tests cover Forms branching/validation and business lifecycle/data contracts. They are committed but not executed: the local environment cannot resolve github.com, so a fresh clone/install/build and database/browser integration were unavailable. Automatic CI, DevSecOps and Documentation Pages triggers remain paused; restore before release. Verify fresh PostgreSQL/MongoDB schema installation, TypeScript builds, all UI actions, authorization and concurrency, replay, mock budget caps, and calendar/time-zone boundaries before marking any work package closed. Existing Batches 01–04 acceptance gaps are unchanged.

## Targeted closure iteration

See [closure evidence](CLOSURE_BATCHES_01_03_04_05.md) for SIZA-05-02 bounded publication history and SIZA-05-06 response filtering. These are incremental changes; full acceptance remains pending and status counts are unchanged.
