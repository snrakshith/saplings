# saplings-sdk — @saplings/sdk

Release: 0.17.0 · Technical specification

## Implementation status
Workspace package retained; full installed-workspace release gate open. Package-level compilation or registration is not per-feature functional completeness; see feature dossiers and release blockers.

## Source of truth
- `packages/sdk/package.json`
- `packages/sdk/src`

## Public contract / current implementation
```json
{
  "name": "@saplings/sdk",
  "version": "0.19.4",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "default": "./dist/index.js"
    },
    "./tenancy": {
      "types": "./dist/domains/tenancy.d.ts",
      "default": "./dist/domains/tenancy.js"
    },
    "./billing": {
      "types": "./dist/domains/billing.d.ts",
      "default": "./dist/domains/billing.js"
    },
    "./metering": {
      "types": "./dist/domains/metering.d.ts",
      "default": "./dist/domains/metering.js"
    },
    "./entitlements": {
      "types": "./dist/domains/entitlements.d.ts",
      "default": "./dist/domains/entitlements.js"
    },
    "./workflows": {
      "types": "./dist/domains/workflows.d.ts",
      "default": "./dist/domains/workflows.js"
    },
    "./webhooks": {
      "types": "./dist/domains/webhooks.d.ts",
      "default": "./dist/domains/webhooks.js"
    },
    "./notifications": {
      "types": "./dist/domains/notifications.d.ts",
      "default": "./dist/domains/notifications.js"
    },
    "./governance": {
      "types": "./dist/domains/governance.d.ts",
      "default": "./dist/domains/governance.js"
    },
    "./authorization": {
      "types": "./dist/domains/authorization.d.ts",
      "default": "./dist/domains/authorization.js"
    },
    "./storage": {
      "types": "./dist/domains/storage.d.ts",
      "default": "./dist/domains/storage.js"
    },
    "./data-exchange": {
      "types": "./dist/domains/data-exchange.d.ts",
      "default": "./dist/domains/data-exchange.js"
    },
    "./branding": {
      "types": "./dist/domains/branding.d.ts",
      "default": "./dist/domains/branding.js"
    },
    "./growth": {
      "types": "./dist/domains/growth.d.ts",
      "default": "./dist/domains/growth.js"
    },
    "./support": {
      "types": "./dist/domains/support.d.ts",
      "default": "./dist/domains/support.js"
    },
    "./reporting": {
      "types": "./dist/domains/reporting.d.ts",
      "default": "./dist/domains/reporting.js"
    },
    "./collaboration": {
      "types": "./dist/collaboration/index.d.ts",
      "default": "./dist/collaboration/index.js"
    },
    "./documents": {
      "types": "./dist/documents/index.d.ts",
      "default": "./dist/documents/index.js"
    },
    "./documents/template": {
      "types": "./dist/documents/template.d.ts",
      "default": "./dist/documents/template.js"
    },
    "./offline": {
      "types": "./dist/offline/index.d.ts",
      "default": "./dist/offline/index.js"
    },
    "./offline/indexeddb": {
      "types": "./dist/offline/indexeddb.d.ts",
      "default": "./dist/offline/indexeddb.js"
    },
    "./offline/secure-store": {
      "types": "./dist/offline/secure-store.d.ts",
      "default": "./dist/offline/secure-store.js"
    },
    "./realtime": {
      "types": "./dist/realtime/index.d.ts",
      "default": "./dist/realtime/index.js"
    },
    "./realtime/ack": {
      "types": "./dist/realtime/ack.d.ts",
      "default": "./dist/realtime/ack.js"
    },
    "./realtime/admission": {
      "types": "./dist/realtime/admission.d.ts",
      "default": "./dist/realtime/admission.js"
    },
    "./realtime/journal": {
      "types": "./dist/realtime/journal.d.ts",
      "default": "./dist/realtime/journal.js"
    },
    "./accessibility": {
      "types": "./dist/accessibility/index.d.ts",
      "default": "./dist/accessibility/index.js"
    },
    "./ai-governance": {
      "types": "./dist/ai-governance/index.d.ts",
      "default": "./dist/ai-governance/index.js"
    },
    "./api-contracts": {
      "types": "./dist/http/api-contracts.d.ts",
      "default": "./dist/http/api-contracts.js"
    },
    "./audit-compliance": {
      "types": "./dist/audit/evidence.d.ts",
      "default": "./dist/audit/evidence.js"
    },
    "./communications": {
      "types": "./dist/communications/index.d.ts",
      "default": "./dist/communications/index.js"
    },
    "./control-plane": {
      "types": "./dist/platform/resource-reconciliation.d.ts",
      "default": "./dist/platform/resource-reconciliation.js"
    },
    "./coordination": {
      "types": "./dist/runtime/coordination.d.ts",
      "default": "./dist/runtime/coordination.js"
    },
    "./data-lifecycle": {
      "types": "./dist/data/lifecycle.d.ts",
      "default": "./dist/data/lifecycle.js"
    },
    "./developer-platform": {
      "types": "./dist/platform/developer-catalog.d.ts",
      "default": "./dist/platform/developer-catalog.js"
    },
    "./execution": {
      "types": "./dist/workflows/execution.d.ts",
      "default": "./dist/workflows/execution.js"
    },
    "./finops": {
      "types": "./dist/finops/index.d.ts",
      "default": "./dist/finops/index.js"
    },
    "./globalization": {
      "types": "./dist/globalization/index.d.ts",
      "default": "./dist/globalization/index.js"
    },
    "./quality-engineering": {
      "types": "./dist/quality/policy-registry.d.ts",
      "default": "./dist/quality/policy-registry.js"
    },
    "./r
```

## Configuration and dependencies
Dependencies: @saplings/catalog, @saplings/harbor, @saplings/kingsman, @saplings/middleware, @saplings/observability, @saplings/quality-contracts, @saplings/security, @saplings/types, @saplings/uikit. Peer dependencies: ws, socket.io.

## Execution, persistence and consistency
Compile types and code, enforce package export map, verify dependency graph and clean consuming application; keep dev-only quality out of runtime.

## Security boundary
Review dependency/SBOM, supply-chain integrity, public exports, secret handling and independent security audit where applicable.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Build/typecheck results, package/bundle size, dependency audit, consumer test results.

## Verification design
Build and pack @saplings/sdk from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

## Deployment and compatibility
Use pnpm workspace builds and the matching package manifest versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
