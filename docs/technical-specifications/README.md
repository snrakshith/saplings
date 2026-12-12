# Technical specifications

Use the [documentation guide](../README.md) as the current entry point. The versioned 0.17.0 records are historical; [package-inventory.json](package-inventory.json) is a derived snapshot, not the live package inventory. Current versions are defined by workspace manifests. This directory includes historical engineering assessments, not a claim that their release evidence applies to current source.

## Current contract references

| Topic | Reference |
| --- | --- |
| SDK / platform architecture | [PRD](../sites/architecture/prd.mdx), [HLD](../sites/architecture/hld.mdx), [LLD](../sites/architecture/lld.mdx), [SDK APIs](../../packages/sdk/README.md) |
| Identity and ingress | [Kingsman](../platforms/kingsman/TECHNICAL_SPECIFICATION.md), [Harbor](../platforms/harbor/TECHNICAL_SPECIFICATION.md), [ownership](../architecture/FEATURE_OWNERSHIP_V017.md), [migration](../architecture/HARBOR_KINGSMAN_MIGRATION.md) |
| Configuration | [Platform configuration coverage](../platforms/CONFIG_COVERAGE.md), [SDK configuration](../sites/sdk/configuration.mdx) |
| Application development | [MCP](../../packages/mcp/README.md), [scaffolds](../../platforms/podium/templates/starter/scaffolds/README.md), [Starter](../../platforms/podium/templates/starter/README.md), [Console capabilities](../sites/console.mdx), [engineering history](../CONSOLE_CAPABILITY_ROADMAP.md) |
| Package and feature contracts | [Inventory](package-inventory.json), [dossiers](../features/README.md), [utilities migration](../../packages/uikit/docs/modules/utils/ADAPTER_APP_README.md) |
| Quality and release acceptance | [Testing and release acceptance](../sites/testing.mdx), [release validation](../RELEASE_VALIDATION.md), [release blockers](RELEASE_BLOCKERS.md) |

## Detailed design and historical engineering records

- [React hooks](REACT_HOOKS.md), [validation](VALIDATIONS.md), [platform contracts](PLATFORM_CONTRACTS.md), [runtime security](RUNTIME_SECURITY.md).
- [Cashfree](CASHFREE_PAYMENTS.md), [lifecycle and billing](LIFECYCLE_AND_BILLING.md).
- [SaaS evaluation](SAAS_FEATURE_EVALUATION.md), [scanner evaluation](SECURITY_SCANNER_EVALUATION.md), [quality evaluation](QUALITY_EVALUATION.md), [engineering closure plan](ENGINEERING_CLOSURE_PLAN.md).
- Historical release assessments: [0.8.1](PATCH_081.md), [0.8.2](PATCH_082.md), [0.8.3](PATCH_083.md), [0.8.4](PATCH_084.md), [0.9](ENGINEERING_090.md), [0.10](ENGINEERING_0100.md), [0.12](SAAS_GAP_CLOSURE_012.md), [0.14](PATCH_0140.md), [0.15](ENGINEERING_015.md), [0.15 readiness](PRODUCTION_READINESS_015.md), [0.16 testing](TESTING_V016.md).

Machine-readable evaluations: `saas-evaluation.json`, `scanner-evaluation.json`, `quality-evaluation.json`, `package-inventory.json`. Regenerate with `pnpm run technical:evaluate` after rebuilding and refreshing the registry. Review generated diffs; source inventory is not independent acceptance.
