# utils-date-differenceincalendardays — differenceInCalendarDays (uikit/src/utils/date)

Release: 0.17.0 · Product specification

## Purpose and users
Reusable public implementation declared in packages/uikit/src/utils/date.ts.

**Primary consumer:** Frontend or backend TypeScript developer.

## Functional contract
Use differenceInCalendarDays through its supported package export; consult the current declaration and complete implementation for exact behavior.

## Product requirements
- Expose documented operations only; return an explicit failure rather than silently reporting success when unavailable.
- Define exact behavior at empty/invalid inputs, null/undefined, mutation, overflow, Unicode and large input boundaries as relevant; test TypeScript inference and JS runtime behavior. For differenceInCalendarDays, explicitly cover its documented arguments, output, error behavior and boundaries in the source declaration.
- Preserve existing public API compatibility unless a documented migration is required.

## User journey and outcomes
1. Consumer configures the feature and prerequisites in the appropriate application/workspace.
2. Consumer invokes the documented API, suite or control; implementation validates its input and scope.
3. Success or explicit error is returned; durable or external effects are reconciled where applicable.
4. Owner reviews evidence and uses the documented recovery path when a prerequisite or operation fails.

## Acceptance
Add a focused fixture for differenceInCalendarDays using its actual declaration, then assert success, edge/error cases and the applicable utilities acceptance requirements. Define exact behavior at empty/invalid inputs, null/undefined, mutation, overflow, Unicode and large input boundaries as relevant; test TypeScript inference and JS runtime behavior.

## Scope and non-goals
Source declaration retained; individual exhaustive production/conformance verification not established.

## Status
Source implementation exists; dedicated parity proof pending. This is a specification for the current and target behavior, not a production certification.

[Technical specification](TECHNICAL_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
