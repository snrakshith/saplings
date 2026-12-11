# Batch 01 foundation implementation

Status: Partial across all six work packages. No acceptance closure or production readiness is claimed.

| Task | Implemented | Remaining |
| --- | --- | --- |
| 01 | Business Suite signed-token issuer/audience/expiry and database membership; Forms delegates to loopback identity | Real OIDC/Kingsman provider, LMS/CMS identity unification, membership provisioning |
| 02 | Business domain grants, role ceilings, additional HR-private scope, tenant-scoped CRUD, Forms admin and response fencing, LMS authoring/draft authorization | Record ownership, field-level HR privacy, CMS tenant model, negative integration tests |
| 03 | Nine sidebar entries and Business Suite deep links; membership-aware links and catalog | Dedicated pre-sales module (currently quotes), full entitlement service, shared UX/browser tests |
| 04 | Existing typed legacy tables used by v2 adapter, tenant reference validation | Complete typed contracts, cross-domain references and schema integration tests |
| 05 | Transactional audit/outbox, local durable inbox consumer, receipt dedupe, retries/dead-letter state, tenant-admin replay and integration test | Cross-store events and passing CI evidence |
| 06 | Tenant/recipient-scoped notification API and shell inbox | SDK/Harbor/search/reporting/UI adapter integration and export checks |

## Local setup

Fresh database only: run Business Suite db:push from its API directory with DATABASE_URL configured. Supply a strong JWT_SECRET (at least 32 characters), SIZA_IDENTITY_ISSUER and SIZA_IDENTITY_AUDIENCE matching the trusted HS256 issuer. Provision organizations and users through a trusted administrative process; token sub/org must match those UUIDs, and role is read from the database, not claims. Grant editor/viewer users specific domains through siza_domain_grants (read or write). Admin has all known business domains. No open self-registration or token-minting endpoint added. Forms uses the same bearer token, verified by the Business Suite loopback endpoint. Anonymous form viewing uses /typeform/api/forms/public/:id and only published tenant-owned forms; public submission is preserved. Old unowned Forms data is not exposed; no data migration is provided for this greenfield project.

The existing CMS and LMS identity models are not yet unified. LMS authoring routes now require an admin; this is not full LMS tenant isolation. Do not expose the consolidated workspace as a multi-tenant production service until these gates are closed. Governance remains development-only.

The outbox worker projects a minimal change notification to the initiating actor (no private record payload); event receipt and notification insert are atomic. Eight unsuccessful delivery attempts mark a dead-letter. Tenant administrators may replay undelivered dead-letter events via POST /business-suite/api/workspace/outbox/:id/replay; external delivery remains unimplemented. The existing CI build-and-test stage now runs the gateway, policy and PostgreSQL outbox tests. The extra hrms-private grant is required for restricted HR resources. The original route tests remain; policy tests are available via npm test in the Business Suite API directory. Passing CI results, full fresh-install schema and browser verification remain required. The SDK notification service was reviewed: its Store/ActorContext and tenant bootstrap contracts are not currently wired into standalone Siza. The current local inbox is a transactional projection, not a claim of SDK integration.
