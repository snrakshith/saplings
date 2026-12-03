# saplings-governance — @saplings/governance

Release: 0.17.0 · Product specification

## Purpose
Data governance service. Provide a stable domain import contract for application developers while preserving the existing SDK composition model.

## Functional contract
GovernanceService. Delegate to the canonical SDK implementation; avoid duplicate domain data and provider side effects.

## Product requirements
- Expose only real supported operations and document dependencies.
- Preserve tenant and resource authorization where applicable.
- Return explicit validation errors and never claim external work has completed without evidence.

## Acceptance
Build and pack @saplings/governance from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Configure retention and legal-hold policy. Provider-wide erasure and residency evidence remain open.

## Production boundary
Configure retention and legal-hold policy. Provider-wide erasure and residency evidence remain open. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
