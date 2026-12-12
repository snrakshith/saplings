# saplings-growth — @saplings/growth

Release: 0.17.0 · Product specification

## Purpose
Referral eligibility policy. Provide a stable domain import contract for application developers while preserving the existing SDK composition model.

## Functional contract
referralEligible. Own the bounded pure helper implementation; SDK import remains a compatibility view.

## Product requirements
- Expose only real supported operations and document dependencies.
- Preserve tenant and resource authorization where applicable.
- Return explicit validation errors and never claim external work has completed without evidence.

## Acceptance
Build and pack @saplings/growth from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Pure eligibility only. Durable unique claims, attribution and financial credit posting remain application-owned.

## Production boundary
Pure eligibility only. Durable unique claims, attribution and financial credit posting remain application-owned. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
