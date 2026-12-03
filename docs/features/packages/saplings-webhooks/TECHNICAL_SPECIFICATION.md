# saplings-webhooks — @saplings/webhooks

Release: 0.17.0 · Technical specification

## Implementation
Source: `packages/webhooks/src/index.ts`. Manifest: `packages/webhooks/package.json`. Runtime export and declarations are built to dist. Runtime workspace dependency: @saplings/sdk; source methods remain owned there.

## Public contract
WebhookService. Do not replace configured stores, access policies or provider adapters with convenience defaults for production.

## Verification and security
Validate the package archive, version compatibility, public import, authorization boundaries and failure handling. Preserve the existing SDK release gate and test independently in a representative application.

## Acceptance
Build and pack @saplings/webhooks from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Use reviewed transport and signature policy. Retry infrastructure and live provider validation remain open.

## Production boundary
Use reviewed transport and signature policy. Retry infrastructure and live provider validation remain open. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
