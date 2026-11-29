# saplings-adapters — @saplings/adapters

Release: 0.17.0 · Technical specification

## Implementation status
Workspace package retained; full installed-workspace release gate open. Package-level compilation or registration is not per-feature functional completeness; see feature dossiers and release blockers.

## Source of truth
- `packages/adapters/package.json`
- `packages/adapters/src`

## Public contract / current implementation
```json
{
  "name": "@saplings/adapters",
  "version": "0.1.0",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "default": "./dist/index.js"
    },
    "./analytics/mixpanel": {
      "types": "./dist/analytics/mixpanel.d.ts",
      "default": "./dist/analytics/mixpanel.js"
    },
    "./analytics/posthog": {
      "types": "./dist/analytics/posthog.d.ts",
      "default": "./dist/analytics/posthog.js"
    },
    "./queues/bullmq": {
      "types": "./dist/queues/bullmq.d.ts",
      "default": "./dist/queues/bullmq.js"
    },
    "./queues/rabbitmq": {
      "types": "./dist/queues/rabbitmq.d.ts",
      "default": "./dist/queues/rabbitmq.js"
    },
    "./cache/redis": {
      "types": "./dist/cache/redis.d.ts",
      "default": "./dist/cache/redis.js"
    },
    "./observability/sentry": {
      "types": "./dist/observability/sentry.d.ts",
      "default": "./dist/observability/sentry.js"
    },
    "./aws": {
      "types": "./dist/aws/index.d.ts",
      "default": "./dist/aws/index.js"
    },
    "./database/drizzle": {
      "types": "./dist/database/drizzle.d.ts",
      "default": "./dist/database/drizzle.js"
    },
    "./migrations/drizzle/*": "./migrations/drizzle/*"
  },
  "peerDependencies": {
    "@saplings/sdk": "^0.17.4",
    "@saplings/miner": "^0.1.0",
    "@aws-sdk/client-s3": "^3.0.0",
    "@aws-sdk/client-sesv2": "^3.0.0",
    "@aws-sdk/client-sns": "^3.0.0",
    "@aws-sdk/s3-request-presigner": "^3.0.0",
    "drizzle-orm": "^0.45.2",
    "pg": "^8.0.0"
  }
}
```

## Configuration and dependencies
Dependencies: none. Peer dependencies: @saplings/sdk, @saplings/miner, @aws-sdk/client-s3, @aws-sdk/client-sesv2, @aws-sdk/client-sns, @aws-sdk/s3-request-presigner, drizzle-orm, pg.

## Execution, persistence and consistency
Compile types and code, enforce package export map, verify dependency graph and clean consuming application; keep dev-only quality out of runtime.

## Security boundary
Review dependency/SBOM, supply-chain integrity, public exports, secret handling and independent security audit where applicable.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Build/typecheck results, package/bundle size, dependency audit, consumer test results.

## Verification design
Build and pack @saplings/adapters from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

## Deployment and compatibility
Use pnpm workspace builds and the matching 0.17.0 package versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
