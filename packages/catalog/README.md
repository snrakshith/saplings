# @saplings/catalog

Read the SaaS feature and scanner catalogs as data for dashboards, documentation, or validation.

## Install

```bash
npm install @saplings/catalog
```

## Quick start

```ts
import { coverageSummary, saasFeatures, securityScanners } from '@saplings/catalog';

const firstFeature = saasFeatures.find(({ id }) => id === 'SAAS-001');
console.log(firstFeature?.name, securityScanners.length);
console.log(coverageSummary());
```

## API and integration

- `saasFeatures` and `securityScanners` contain typed records keyed by stable IDs. Look up an ID and handle missing entries.
- `coverageSummary()` aggregates delivery categories from the catalog. A catalog entry describes a capability or scanner category. Consult the SDK manifest and deployment evidence for execution support.

Read the [integration guide](https://github.com/snrakshith/saplings/blob/main/docs/MASTER_FEATURE_CHECKLIST.md) for configuration and operational details.

## Build a capability inventory

1. Use the stable SaaS feature and scanner IDs as join keys for internal dashboards and documentation. Keep unknown IDs visible rather than silently treating them as unsupported or successful.
2. Use coverageSummary for classification counts, not a production-readiness percentage. Join the catalog with executed test results, provider evidence and deployment-specific prerequisites.
3. When updating the inventory, review compatibility of existing IDs and compare generated metadata. Verify that a dashboard distinguishes declared, implemented and verified capabilities.

## SaaS expansion planning

Use `expansionCandidates`, `packageExpansions`, `crossCuttingExpansions` and `planExpansionProfile('b2b-saas')` to inspect the proposed domain scope and dependency order. Plans are preview-only and never establish an available npm package or production acceptance. Existing feature IDs remain authoritative.

## Console operation registry

`consoleReadOperations` and `ConsoleReadOperation` define the fixed runtime read allowlist consumed by console navigation, proxy and API explorer. The registry is metadata, not an authorization grant; target permissions remain mandatory.
