# saplings-support — @saplings/support

Release: 0.17.0 · Product specification

## Purpose
Elapsed support SLA calculation. Provide a stable domain import contract for application developers while preserving the existing SDK composition model.

## Functional contract
supportDeadline. Own the bounded pure helper implementation; SDK import remains a compatibility view.

## Product requirements
- Expose only real supported operations and document dependencies.
- Preserve tenant and resource authorization where applicable.
- Return explicit validation errors and never claim external work has completed without evidence.

## Acceptance
Build and pack @saplings/support from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Elapsed wall-clock deadline only. Does not implement ticket persistence, working hours or paused clocks.

## Production boundary
Elapsed wall-clock deadline only. Does not implement ticket persistence, working hours or paused clocks. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
