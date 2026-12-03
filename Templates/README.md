# SaaS application templates

This folder is the canonical category composition manifest. The executable shared scaffold source remains in `starter/scaffolds/` to avoid cloning the same runtime. Category previews reuse that source and add a category-specific capability plan and implementation checklist.

| Category | Shared executable base | Remaining integration |
| --- | --- | --- |
| b2b-saas | project-management | Enterprise SSO and subscription lifecycle |
| b2c-saas | project-management | Customer checkout, referral credit and notification policies |
| ai-saas | project-management | Model provider, token accounting and budget reconciliation |
| project-management | project-management | Production provider and deployment qualification |
| api-as-a-service | node | API authentication, tenant metering, webhook delivery |
| enterprise-saas | project-management | SCIM, federation, retention and enterprise policy validation |
| white-label-saas | project-management | Domain verification, certificate lifecycle and per-tenant branding |
| mobile-saas | react | Native Android/iOS shell, push, offline sync and store billing |
| data-analytics-saas | react | Authorized ingestion, report scheduling and export |
| internal-enterprise-tools | project-management | Application-specific workflow, authorization and audit policy |

Use MCP `list_category_templates` and `create_category_application` with an application name and category ID. The Developer Console scaffold preview uses the same generator. The generated base is a local reference, not a complete category product. In particular, mobile-saas currently emits a web reference, not an Android or iOS application.
