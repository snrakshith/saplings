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
  "version": "0.3.0",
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
    "./queues/sqs": {
      "types": "./dist/queues/sqs.d.ts",
      "default": "./dist/queues/sqs.js"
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
    "./migrations/drizzle/*": "./migrations/drizzle/*",
    "./aws/eventbridge": {
      "types": "./dist/aws/eventbridge.d.ts",
      "default": "./dist/aws/eventbridge.js"
    },
    "./aws/kms": {
      "types": "./dist/aws/kms.d.ts",
      "default": "./dist/aws/kms.js"
    },
    "./aws/secrets": {
      "types": "./dist/aws/secrets.d.ts",
      "default": "./dist/aws/secrets.js"
    },
    "./cache/nonce": {
      "types": "./dist/cache/nonce.d.ts",
      "default": "./dist/cache/nonce.js"
    },
    "./notifications/resend": {
      "types": "./dist/notifications/resend.d.ts",
      "default": "./dist/notifications/resend.js"
    },
    "./notifications/sendgrid": {
      "types": "./dist/notifications/sendgrid.d.ts",
      "default": "./dist/notifications/sendgrid.js"
    },
    "./notifications/twilio": {
      "types": "./dist/notifications/twilio.d.ts",
      "default": "./dist/notifications/twilio.js"
    },
    "./notifications/nodemailer": {
      "types": "./dist/notifications/nodemailer.d.ts",
      "default": "./dist/notifications/nodemailer.js"
    },
    "./notifications/firebase": {
      "types": "./dist/notifications/firebase.d.ts",
      "default": "./dist/notifications/firebase.js"
    },
    "./queues/kafka": {
      "types": "./dist/queues/kafka.d.ts",
      "default": "./dist/queues/kafka.js"
    },
    "./queues/nats": {
      "types": "./dist/queues/nats.d.ts",
      "default": "./dist/queues/nats.js"
    },
    "./secrets/vault": {
      "types": "./dist/secrets/vault.d.ts",
      "default": "./dist/secrets/vault.js"
    },
    "./search/types": {
      "types": "./dist/search/types.d.ts",
      "default": "./dist/search/types.js"
    },
    "./search/opensearch": {
      "types": "./dist/search/opensearch.d.ts",
      "default": "./dist/search/opensearch.js"
    },
    "./search/elasticsearch": {
      "types": "./dist/search/elasticsearch.d.ts",
      "default": "./dist/search/elasticsearch.js"
    },
    "./search/algolia": {
      "types": "./dist/search/algolia.d.ts",
      "default": "./dist/search/algolia.js"
    },
    "./authentication/oidc": {
      "types": "./dist/authentication/oidc.d.ts",
      "default": "./dist/authentication/oidc.js"
    },
    "./authentication/auth0": {
      "types": "./dist/authentication/auth0.d.ts",
      "default": "./dist/authentication/auth0.js"
    },
    "./authentication/keycloak": {
      "types": "./dist/authentication/keycloak.d.ts",
      "default": "./dist/authentication/keycloak.js"
    },
    "./authentication/workos": {
      "types": "./dist/authentication/workos.d.ts",
      "default": "./dist/authentication/workos.js"
    },
    "./storage/minio": {
      "types": "./dist/storage/minio.d.ts",
      "default": "./dist/storage/minio.js"
    },
    "./observability/datadog": {
      "types": "./dist/observability/datadog.d.ts",
      "default": "./dist/observability/datadog.js"
    },
    "./database/sqlite": {
      "types": "./dist/database/sqlite.d.ts",
      "default": "./dist/database/sqlite.js"
    },
    "./database/mysql": {
      "types": "./dist/database/mysql.d.ts",
      "default": "./dist/database/mysql.js"
    },
    "./database/mongodb": {
      "types": "./dist/database/mongodb.d.ts",
      "default": "./dist/database/mongodb.js"
    },
    "./migrations/mysql/*": "./migrations/mysql/*",
    "./database/dynamodb": {
      "types": "./dist/database/dynamodb.d.ts",
      "default": "./dist/database/dynamodb.js"
    },
    "./payments/paypal": {
      "types": "./dist/payments/paypal.d.ts",
      "default": "./dist/payments/paypal.js"
    },
    "./payments/razorpay": {
      "types": "./dist/payments/razorpay.d.ts",
      "default": "./dist/payments/razorpay.js"
    },
    "./notifications/receipts": {
      "types": "./dist/notifications/receipts.d.ts",
      "default": "./dist/notifications/receipts.js"
    }
  },
  "peerDependencies": {
    "@saplings/sdk": "^0.18.0",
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
The root workspace version is 0.17.0; this package declares version 0.3.0. Use its actual manifest and published release metadata to resolve compatibility. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
