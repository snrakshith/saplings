# SDK cross-cutting consolidation

Greenfield decision: retire the separate private capabilities package; no compatibility package or downstream migration layer. Existing SDK public subpaths are retained. Scope: 18 A–R modules, their unique behaviors and original documentation. The SDK's existing authorization, billing, transactional processing, automation and notification services remain the primary owners.

| Domain | Source | Status |
| --- | --- | --- |
| accessibility | `src/accessibility/index.ts` | Relocated starter; integration and maturity review pending |
| ai-governance | `src/ai-governance/index.ts` | Relocated starter; integration and maturity review pending |
| api-contracts | `src/http/api-contracts.ts` | Relocated starter; integration and maturity review pending |
| audit-compliance | `src/audit/evidence.ts` | Relocated starter; integration and maturity review pending |
| communications | `src/communications/index.ts` | Reworked; regression/contract validation pending |
| control-plane | `src/platform/resource-reconciliation.ts` | Relocated starter; integration and maturity review pending |
| coordination | `src/runtime/coordination.ts` | Reworked; regression/contract validation pending |
| data-lifecycle | `src/data/lifecycle.ts` | Relocated starter; integration and maturity review pending |
| developer-platform | `src/platform/developer-catalog.ts` | Relocated starter; integration and maturity review pending |
| entitlements | `src/billing/entitlement-policy.ts` | Reworked; regression/contract validation pending |
| execution | `src/workflows/execution.ts` | Reworked; regression/contract validation pending |
| finops | `src/finops/index.ts` | Reworked; regression/contract validation pending |
| globalization | `src/globalization/index.ts` | Relocated starter; integration and maturity review pending |
| quality-engineering | `src/quality/policy-registry.ts` | Relocated starter; integration and maturity review pending |
| request-context | `src/identity/request-context.ts` | Reworked; regression/contract validation pending |
| search | `src/search/index.ts` | Reworked; regression/contract validation pending |
| security-privacy | `src/security/privacy.ts` | Relocated starter; integration and maturity review pending |
| workflows | `src/workflows/state-machine.ts` | Relocated starter; integration and maturity review pending |

## API decisions

- Entitlements: plan/quota policy is pure; persist and meter through BillingService. The former independent in-memory entitlement service is retired.
- Coordination: transactional compare-and-set, existing HTTP/event idempotency and leases; capacity limiting is process-local.
- Execution: Automation/WorkerRuntime/JobService are canonical; host drain admission is separate from worker shutdown.
- Request context: only verified claims can supply identity fields.
- FinOps and search: tenant-scoped SDK Store; provisional cost accounting and reference search, not external provider integration.
- Communications: use NotificationService, NotificationGovernance and the pure template renderer. Validate suppression, delivery retries and template ownership end-to-end.
- Workflow state machine, control-plane resource reconciliation, audit evidence, data lifecycle, developer catalog, quality registry and AI gateway retain starter behavior. Review durable persistence, integration with existing packages and permissions before production use.

## Engineering closure

| Batch | Status |
| --- | --- |
| 1 Inventory and ownership | Implemented initial mapping; full repository reference audit pending |
| 2 Commercial/runtime | Partial; canonical primitives wired, workflow state machine and plan/subscription integration pending |
| 3 Context/security/data/audit | Partial; context hardened; remaining governance/authorization integration pending |
| 4 Communications/control-plane/developer/quality | Partial; template helper and canonical delivery exports; runtime integration pending |
| 5 Globalization/accessibility/search/FinOps/AI | Partial; search and FinOps use Store; other starter modules require review |
| 6 Documentation/package cleanup | Implemented structural move; review historical snippets and public package contents |
| 7 Verification | Pending execution of build, typecheck, regression, pack, and CI |

Do not treat this tracker as production certification. No live database/provider or CI verification is implied.
