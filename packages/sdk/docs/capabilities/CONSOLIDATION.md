# SDK cross-cutting consolidation

Greenfield: no standalone capabilities package or compatibility layer. The SDK owns all 18 domains. Original architecture documents are preserved; historical APIs are not current SDK contracts.

| Domain | Implementation status | Verification |
| --- | --- | --- |
| A Globalization | UI Kit I18n delegation; locale context retained | Pending |
| B Accessibility | Hardened preference and contrast validation; Podium settings and catalog controls consume accessibility contracts; reusable field semantics and presentation helpers | Pending |
| C Request context | Verified claims boundary | Pending |
| D API contracts | Immutable tenant-scoped HTTP metadata and existing event contracts | Pending |
| E Security/privacy | Kingsman authorization and shared redaction/hash | Pending |
| F Entitlements | BillingService subscription resolution and explicit override; subscription-aware metering enforces plan and tenant quota atomically | Pending |
| G Workflows | Transactional DB checkpoints and independent approval; external effects use ProviderWorkflow | Pending |
| H Search | Tenant Store and actor filtering; indexed write/delete/rebuild lifecycle compatible with existing SQLite search adapter; candidate ACL and revision revalidation | Pending |
| I Data lifecycle | Tenant-scoped assets and shared legal hold enforcement; physical erasure via GovernanceService | Pending |
| J Coordination | Transactional compare-and-set, idempotency and leases | Pending |
| K Execution | Automation, jobs, worker runtime and drain gate | Pending |
| L Communications | Published template and preference resolution, retry exports; durable communication queue, native inbox delivery and external idempotent driver boundary | Pending |
| M Audit compliance | Transactional tenant hash chain with canonical audit events; Store and PostgreSQL append-only guard | Pending |
| N Control plane | Desired-state persistence and ProviderOperations; persisted provider-kind binding and explicit retry revision | Pending |
| O FinOps | Tenant ledger and budgets; replay-safe provider page ingestion and AWS Cost Explorer adapter for finalized USD costs | Pending |
| P Developer platform | Persistent service ownership and ADR registry; Podium authoritative catalog projection and project-scoped immutable ADR workflow, with UI and server integration | Pending |
| Q Quality engineering | Versioned policies, min/max threshold checks and observations; existing RunReport metric ingestion and orchestrator publication hook | Pending |
| R AI governance | Configured gateway factory for existing @saplings/ai client and providers; guardrails and metadata audit | Pending |

## Batch closure

| Batch | Development status | Remaining |
| --- | --- | --- |
| 1 Inventory and ownership | Implementation complete | Automated runtime reference/export/document inventory check added; execution pending |
| 2 Commercial/runtime | Implementation complete (subscription-aware API) | Validate plan quota behavior and worker orchestration in CI; hosts must use meterSubscription for plan limits |
| 3 Context/security/data/audit | Implementation complete for scoped protections | Apply PostgreSQL migration 0007 and run live non-owner mutation tests; external anchoring remains deployment work |
| 4 Communications/control-plane/developer/quality | Implementation substantially complete; external delivery pending | Podium ADR UI and quality publisher wired, failed provisioning retry reset, native inbox delivery wired; external delivery driver configuration and verification pending |
| 5 Globalization/accessibility/search/FinOps/AI | Implementation substantially complete; adoption and validation pending | Indexed search lifecycle, AWS cost adapter and AI factory implemented; broader UI adoption and live provider configuration pending |
| 6 Documentation/package cleanup | Structural implementation complete | Historical examples explicitly archived; npm pack and current guide verification pending |
| 7 Verification | Partial | Added integration regression cases and static gate; build, typecheck, test, pack and CI execution pending |

## Runtime contracts

New stateful classes take the SDK Store and an explicit authorization callback. Use verified ActorContext, enforce service-specific permissions and provide durable serialized transactions. Workflow step callbacks are DB-only and must use the supplied transaction; external effects and compensation use ProviderWorkflow. AI uses a host-created @saplings/ai client with its configured provider, authorization and budget; the SDK adds actor-level guardrails and audit. Audit evidence needs database append-only controls and external anchoring. CommunicationQueue atomically queues a durable job. Worker rechecks preferences before calling the configured idempotent driver. The driver must resolve verified destinations and deduplicate ambiguous retries. A race between opt-out and external dispatch cannot be eliminated by this local check alone. No live provider validation or production readiness is claimed.

Globalization now uses UI Kit's double-brace translation interpolation. No old capabilities consumers require compatibility.


## Remaining engineering gaps SDK-01–08

| ID | Development status | Verification / outstanding scope |
| --- | --- | --- |
| SDK-01 | Implemented subscription-aware metering | CI; callers of generic meter do not automatically infer a subscription |
| SDK-02 | Implemented queue and worker handler | Configure and exercise durable delivery driver |
| SDK-03 | Implemented append-only SQL and Store guard | Apply 0007 and run PostgreSQL integration test; external evidence anchor |
| SDK-04 | Implemented project catalog projection and ADR UI/API | Verify project authorization, storage and concurrent source revision changes; no duplicate catalog inventory |
| SDK-05 | Implemented report ingestion and orchestrator publisher hook | Host configures publisher and verifies trusted runner reports |
| SDK-06 | Partial: settings and catalog adoption; shared field helpers | Broader component coverage and browser accessibility tests |
| SDK-07 | Implemented indexed lifecycle, finalized AWS cost adapter and configured AI gateway factory | Live credentials and provider tests; AWS adjustments and cross-provider accounting remain separate |
| SDK-08 | Partial: repository reference guard and tests added | Execute repository build, typecheck, tests, docs and npm pack |

No closure percentage implies production qualification. Do not merge until required CI gates pass.

## Batches 4–5 host integration notes

- Podium catalog stays authoritative; SDK decisions use a separate project-scoped SQLiteStore in the default console process, or an injected Store in createConsoleApp. Decision records cite the observed component revision; the two stores do not share an atomic transaction. Do not infer tenant identity from a component ID. Multi-replica hosts must configure a shared durable Store.
- QualityOrchestrator.run accepts publishReport: qualityReportPublisher(registry, context, mappings). Passed suites contribute metric observations; failed suites explicitly fail the mapped gate; skipped suites provide no new evidence. A release gate must also evaluate the actual report status and freshness.
- IndexedTenantSearch accepts the existing @saplings/utils/search SQLite adapter. Store is authoritative; index update failures can be repaired with rebuild pages; serialize index writes and rebuilds per tenant. Search rejects stale revisions and rechecks ACLs. No external provider credentials are required for fixture tests.
- createAwsCostProvider accepts a credentialed Cost Explorer aggregate client and a fixed tenant/project/tag/date binding. Only finalized nonnegative USD UnblendedCost is imported; per-service daily values round to cents. Conflicting corrections fail instead of silently changing historical costs; refunds, overlapping tags and adjustments require reconciliation by the host.
- configureModelGateway accepts the existing @saplings/ai createGenerationClient, configured provider and budget. No external provider call is executed as part of this change.
- Native in-app delivery reuses sendInAppNotification and its transactional event key. External notifications still require a durable provider-specific idempotency implementation. Live provider verification and browser tests are not claimed complete.
