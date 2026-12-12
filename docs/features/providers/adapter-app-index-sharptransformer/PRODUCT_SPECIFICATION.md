# adapter-app-index-sharptransformer — SharpTransformer (uikit/src/utils/image)

Release: 0.17.0 · Product specification

## Purpose and users
Reusable public implementation declared in packages/uikit/src/utils/image.ts.

**Primary consumer:** Integration / platform engineer.

## Functional contract
Use SharpTransformer through its supported package export; consult the current declaration and complete implementation for exact behavior.

## Product requirements
- Expose documented operations only; return an explicit failure rather than silently reporting success when unavailable.
- Execute against approved sandbox/read-only fixture, validate ownership, success/error/timeout, idempotency, response contract and recovery; keep mock evidence separate. For SharpTransformer, explicitly cover its documented arguments, output, error behavior and boundaries in the source declaration.
- Preserve existing public API compatibility unless a documented migration is required.

## User journey and outcomes
1. Consumer configures the feature and prerequisites in the appropriate application/workspace.
2. Consumer invokes the documented API, suite or control; implementation validates its input and scope.
3. Success or explicit error is returned; durable or external effects are reconciled where applicable.
4. Owner reviews evidence and uses the documented recovery path when a prerequisite or operation fails.

## Acceptance
Add a focused fixture for SharpTransformer using its actual declaration, then assert success, edge/error cases and the applicable providers acceptance requirements. Execute against approved sandbox/read-only fixture, validate ownership, success/error/timeout, idempotency, response contract and recovery; keep mock evidence separate.

## Scope and non-goals
Source declaration retained; individual exhaustive production/conformance verification not established.

## Status
Source implementation exists; dedicated parity proof pending. This is a specification for the current and target behavior, not a production certification.

[Technical specification](TECHNICAL_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
