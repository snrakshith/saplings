# saplings-reporting — @saplings/reporting

Release: 0.17.0 · Product specification

## Purpose
Bounded UTC reporting interval. Provide a stable domain import contract for application developers while preserving the existing SDK composition model.

## Functional contract
reportingWindow. Own the bounded pure helper implementation; SDK import remains a compatibility view.

## Product requirements
- Expose only real supported operations and document dependencies.
- Preserve tenant and resource authorization where applicable.
- Return explicit validation errors and never claim external work has completed without evidence.

## Acceptance
Build and pack @saplings/reporting from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Pure time-window helper. Query authorization, reporting schedules, export and data retention remain application-owned.

## Production boundary
Pure time-window helper. Query authorization, reporting schedules, export and data retention remain application-owned. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
