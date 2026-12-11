# SDK cross-cutting consolidation

Greenfield: no standalone capabilities package or compatibility layer. The SDK owns all 18 domains. Original architecture documents are preserved; historical APIs are not current SDK contracts.

| Domain | Implementation status | Verification |
| --- | --- | --- |
| A Globalization | UI Kit I18n delegation; locale context retained | Pending |
| B Accessibility | Hardened preference and contrast validation; component integration remains | Pending |
| C Request context | Verified claims boundary | Pending |
| D API contracts | HTTP metadata registry and existing event contracts; durable API registry remains | Pending |
| E Security/privacy | Kingsman authorization and shared redaction/hash | Pending |
| F Entitlements | BillingService subscription resolution and explicit override; plan quota policy remains separate | Pending |
| G Workflows | Transactional DB checkpoints and independent approval; external effects use ProviderWorkflow | Pending |
| H Search | Tenant Store and actor filtering; external index integration remains | Pending |
| I Data lifecycle | Tenant-scoped assets and shared legal hold enforcement; physical erasure via GovernanceService | Pending |
| J Coordination | Transactional compare-and-set, idempotency and leases | Pending |
| K Execution | Automation, jobs, worker runtime and drain gate | Pending |
| L Communications | Published template and preference resolution, retry exports; delivery worker wiring remains | Pending |
| M Audit compliance | Transactional tenant hash chain with canonical audit events | Pending |
| N Control plane | Desired-state persistence and ProviderOperations; provider kind binding and failure recovery review remains | Pending |
| O FinOps | Tenant ledger and budgets; provider ingestion remains | Pending |
| P Developer platform | Persistent service ownership and ADR registry; Podium catalog integration remains | Pending |
| Q Quality engineering | Versioned policies, min/max threshold checks and observations; runner ingestion remains | Pending |
| R AI governance | Inject existing @saplings/ai generation client, guardrails and metadata audit | Pending |

## Batch closure

| Batch | Development status | Remaining |
| --- | --- | --- |
| 1 Inventory and ownership | Partial | Exhaustive repository reference audit |
| 2 Commercial/runtime | Partial | Plan quota enforcement integration; worker orchestration verification |
| 3 Context/security/data/audit | Partial | API registry persistence, DB evidence protection and end-to-end policy verification |
| 4 Communications/control-plane/developer/quality | Partial | Wire delivery, catalog and quality runner integrations; provider reconciliation failure cases |
| 5 Globalization/accessibility/search/FinOps/AI | Partial | UI accessibility consumption, search and cost providers, deployed AI client verification |
| 6 Documentation/package cleanup | Structural implementation complete | Reconcile historical examples and npm pack verification |
| 7 Verification | Regression tests added | Build, typecheck, tests, CI, database/provider verification pending |

## Runtime contracts

New stateful classes take the SDK Store and an explicit authorization callback. Use verified ActorContext, enforce service-specific permissions and provide durable serialized transactions. Workflow step callbacks are DB-only and must use the supplied transaction; external effects and compensation use ProviderWorkflow. AI uses a host-created @saplings/ai client with its configured provider, authorization and budget; the SDK adds actor-level guardrails and audit. Audit evidence needs database append-only controls and external anchoring. Communication preparation does not send or guarantee suppression after preparation; the worker must recheck before delivery. No live provider validation or production readiness is claimed.

Globalization now uses UI Kit's double-brace translation interpolation. No old capabilities consumers require compatibility.
