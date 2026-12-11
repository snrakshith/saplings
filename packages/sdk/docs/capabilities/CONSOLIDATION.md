# SDK cross-cutting consolidation

Greenfield: no standalone capabilities package or compatibility layer. The SDK owns all 18 domains. Original architecture documents are preserved; historical APIs are not current SDK contracts.

| Domain | Implementation status | Verification |
| --- | --- | --- |
| A Globalization | UI Kit I18n delegation; locale context retained | Pending |
| B Accessibility | Hardened preference and contrast validation; Podium settings button consumes accessibility contract; broader UI adoption pending | Pending |
| C Request context | Verified claims boundary | Pending |
| D API contracts | Immutable tenant-scoped HTTP metadata and existing event contracts | Pending |
| E Security/privacy | Kingsman authorization and shared redaction/hash | Pending |
| F Entitlements | BillingService subscription resolution and explicit override; subscription-aware metering enforces plan and tenant quota atomically | Pending |
| G Workflows | Transactional DB checkpoints and independent approval; external effects use ProviderWorkflow | Pending |
| H Search | Tenant Store and actor filtering; provider candidate adapter revalidates current ACL and revision | Pending |
| I Data lifecycle | Tenant-scoped assets and shared legal hold enforcement; physical erasure via GovernanceService | Pending |
| J Coordination | Transactional compare-and-set, idempotency and leases | Pending |
| K Execution | Automation, jobs, worker runtime and drain gate | Pending |
| L Communications | Published template and preference resolution, retry exports; durable communication queue and worker dispatch with idempotent driver | Pending |
| M Audit compliance | Transactional tenant hash chain with canonical audit events; Store and PostgreSQL append-only guard | Pending |
| N Control plane | Desired-state persistence and ProviderOperations; persisted provider-kind binding and explicit retry revision | Pending |
| O FinOps | Tenant ledger and budgets; replay-safe provider page ingestion | Pending |
| P Developer platform | Persistent service ownership and ADR registry; Podium catalog SDK summary endpoint; broader catalog synchronization not implemented | Pending |
| Q Quality engineering | Versioned policies, min/max threshold checks and observations; existing RunReport metric ingestion | Pending |
| R AI governance | Inject existing @saplings/ai generation client, guardrails and metadata audit | Pending |

## Batch closure

| Batch | Development status | Remaining |
| --- | --- | --- |
| 1 Inventory and ownership | Implementation complete | Automated runtime reference/export/document inventory check added; execution pending |
| 2 Commercial/runtime | Implementation complete (subscription-aware API) | Validate plan quota behavior and worker orchestration in CI; hosts must use meterSubscription for plan limits |
| 3 Context/security/data/audit | Implementation complete for scoped protections | Apply PostgreSQL migration 0007 and run live non-owner mutation tests; external anchoring remains deployment work |
| 4 Communications/control-plane/developer/quality | Partial | Delivery driver, quality report and Podium projection implemented; real driver/runner verification and broader catalog integration remain |
| 5 Globalization/accessibility/search/FinOps/AI | Partial | SDK provider contracts and one Podium UI consumer implemented; broader UI, concrete cloud/index providers and configured AI client validation remain |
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
| SDK-04 | Partial: Podium read-only projection | Full catalog/ADR synchronization and UI integration |
| SDK-05 | Implemented typed RunReport ingestion | Trusted runner host must invoke ingestion; live report validation |
| SDK-06 | Partial: Podium settings component adoption | Broader component coverage and browser accessibility tests |
| SDK-07 | Partial: search candidate and cost ingestion adapters; AI client contract | Concrete provider configuration, indexing pipeline, live provider tests |
| SDK-08 | Partial: repository reference guard and tests added | Execute repository build, typecheck, tests, docs and npm pack |

No closure percentage implies production qualification. Do not merge until required CI gates pass.
