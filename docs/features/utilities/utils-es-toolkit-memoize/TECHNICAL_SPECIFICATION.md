# utils-es-toolkit-memoize — memoize (uikit/src/utils/es-toolkit)

Release: 0.17.0 · Technical specification

## Implementation status
Source implementation exists; dedicated parity proof pending. Source declaration retained; individual exhaustive production/conformance verification not established.

## Source of truth
- `packages/uikit/src/utils/es-toolkit.ts:366`
- `packages/uikit/package.json`

## Public contract / current implementation
Exact declaration excerpt from the current source (bounded excerpt, not a complete signature or runtime proof). Read the full implementation at [the pinned source](https://github.com/snrakshith/saplings/blob/cd47b5bd28615021e9ad36a823842ae289bccc11/packages/uikit/src/utils/es-toolkit.ts#L366).

```typescript
export const memoize = <A extends unknown[], R>(
  fn: (...args: A) => R,
  keyOf: (...args: A) => unknown = (...args) => args[0],
  options: { maxSize?: number } = {},
) => {
  if (
    options.maxSize !== undefined &&
    (!Number.isSafeInteger(options.maxSize) || options.maxSize < 1)
```

## Configuration and dependencies
Use the matching @saplings/uikit/utils/es-toolkit export/subpath and required peer/optional runtime dependencies from package.json. Verify exact public export availability for the declared symbol.

## Execution, persistence and consistency
Pure helpers should not mutate inputs unless explicitly documented; stateful/async utilities must bound resources, cancel/clean up, and preserve documented errors.

## Security boundary
Preserve runtime separation: browser-safe root, Node-only server subpath. Reject unsafe keys and unbounded inputs; never use generic helpers as an authorization or crypto policy.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Boundary/property-test coverage, allocation/time complexity for large inputs, dependency and bundle-size regression.

## Verification design
Add a focused fixture for memoize using its actual declaration, then assert success, edge/error cases and the applicable utilities acceptance requirements. Define exact behavior at empty/invalid inputs, null/undefined, mutation, overflow, Unicode and large input boundaries as relevant; test TypeScript inference and JS runtime behavior.

## Deployment and compatibility
Use pnpm workspace builds and the matching 0.17.0 package versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
