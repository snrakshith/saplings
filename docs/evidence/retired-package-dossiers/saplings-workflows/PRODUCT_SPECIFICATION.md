# saplings-workflows — @saplings/workflows

Release: 0.17.0 · Product specification

## Purpose
Background jobs and workflow runtime. Provide a stable domain import contract for application developers while preserving the existing SDK composition model.

## Functional contract
Automation, JobService, worker, business and provider workflows. Delegate to the canonical SDK implementation; avoid duplicate domain data and provider side effects.

## Product requirements
- Expose only real supported operations and document dependencies.
- Preserve tenant and resource authorization where applicable.
- Return explicit validation errors and never claim external work has completed without evidence.

## Acceptance
Build and pack @saplings/workflows from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Use trusted registered handlers and a durable store. External side effects need reconciliation; distributed worker validation remains open.

## Production boundary
Use trusted registered handlers and a durable store. External side effects need reconciliation; distributed worker validation remains open. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
