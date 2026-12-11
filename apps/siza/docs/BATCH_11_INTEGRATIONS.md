# Batch 11 — Cross-domain integration

Status: partial development across all six work packages. Consolidated PR #126 against main. No live external spend, payment, payroll settlement or automatic marketing outreach is enabled.

| ID | Implemented in this iteration | Remaining development and acceptance |
| --- | --- | --- |
| SIZA-11-01 | Forms/Ads to CRM: administrator selects response, name question, campaign and UTM source; owning service verifies tenant, exact publication version and explicit configured Yes/No consent; atomic contact, lead, marketing event and receipt | Automatic event-driven routing, verified UTM capture, contact merge, consent withdrawal/retention and provider attribution |
| SIZA-11-02 | CRM to pre-sales: eligible opportunity creates one discovery record with requirements/stakeholders/qualification; prior approved proposal handoff retained | Automatic trigger, POC creation and downstream delivery handoff; end-to-end verification |
| SIZA-11-03 | CRM to support: won opportunity and linked contact create or reuse a unique matching customer and initiate onboarding; only name/email/company copied, no private sales notes | Customer invitation/portal grant, support-context links, duplicate customer merge and automatic trigger |
| SIZA-11-04 | HRMS to LMS: explicit active employee/member link with matching email, course enrollment request, revision-bound assignment and completion sync from valid LMS certificate | Automatic onboarding rules, assignment scheduling, revocation/recertification reconciliation, offboarding, cross-store saga retry and browser verification |
| SIZA-11-05 | HRMS to WFM: active employee and explicit availability required for shifts; approved leave blocks conflicting shifts and vice versa; timesheets must reconcile completed entries before approval/completion; read-only payroll preview | Local time-zone/holiday policy, availability changes after approval, corrections, shift-swap application, idempotent payroll export adapter and statutory processing |
| SIZA-11-06 | CMS to support: published snapshot becomes a knowledge draft, not an automatically published article. Forms to support maps only selected fields into one ticket/thread. Existing CMS content references in creative records retained | Auto routing, knowledge update/unpublish synchronization, governed asset verification, configurable SLA routing, webhooks and retries |

## Administration and APIs

Use `/workspace/integrations`; API prefix `/business-suite/api/integrations`. All mutations require an authenticated workspace administrator plus enabled source and destination domains. The private HR grant gate is included for training and payroll. Source services recheck identity and tenant; all URLs are fixed loopback routes, no user-supplied hosts. Business Suite locks the organization row and records one integration receipt, audit entry and outbox event in the same PostgreSQL transaction for each local handoff. The canonical payload fingerprint rejects changed replays. LMS is a cross-store exception: assignment uses an idempotent MongoDB pending-enrollment operation before the PostgreSQL receipt, so retries can reconcile a lost acknowledgment, but there is no distributed transaction. Existing instructor approval and paid-course policy remain intact.

| Operation | Path and method |
| --- | --- |
| Form lead | POST /forms/lead |
| Discovery | POST /crm/discovery |
| Customer onboarding | POST /crm/customer |
| Employee/member mapping | POST /hrms/member-link |
| Learning assignment | POST /hrms/training |
| Learning completion sync | POST /hrms/training/:id/sync |
| Form ticket | POST /forms/ticket |
| CMS knowledge draft | POST /cms/knowledge |
| Payroll time preview | GET /hrms/payroll-preview?start=ISO&end=ISO |
| Integration receipts | GET /receipts |

Form builder must configure a mandatory, unconditional Yes/No question explicitly asking permission for the proposed marketing contact and enable email collection. Only affirmative responses qualify; an unverified public email is not identity verification. A response whose original publication snapshot is unavailable is rejected, not reconstructed from a later draft. UTM values entered by an operator are labeled as such. The ticket route uses default elapsed SLA deadlines and creates an unassigned staff ticket; automatic routing and policy-specific SLA remain pending. Knowledge publishing remains an explicit action; source updates do not automatically alter imported knowledge.

HRMS member links require matching active local employee/member email and unique member/employee mapping. LMS requires a published course and currently authorized target member; completion checks the exact course revision, enrollment, learning completion and current valid certificate. Completion is a point-in-time snapshot, not permanent assurance after certificate expiry/revocation. Workforce leave comparison uses UTC calendar days until tenant time-zone rules are implemented. Payroll preview is read-only and reports completed, reconciled timesheets with no salary or payment execution.

## Verification

Committed tests cover stable integration payload fingerprints, tenant-source denial and conflicting replay. Both dependency-free integration policy tests passed with hash-verified committed files. Added isolated PostgreSQL HTTP tests for duplicate discovery, tenant/role/entitlement denial and atomic audit/outbox/receipt writes, plus workforce availability, leave conflict and timesheet reconciliation cases. Database tests require a dedicated SIZA_TEST_DATABASE_URL and remain unexecuted. No claim of full end-to-end cross-domain acceptance.
