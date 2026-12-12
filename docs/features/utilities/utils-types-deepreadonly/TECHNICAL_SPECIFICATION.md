# utils-types-deepreadonly — DeepReadonly (types/src/utility)

Release: 0.17.0 · Technical specification

## Implementation status
Exported type contract. Source declaration retained; individual exhaustive production/conformance verification not established.

## Source of truth
- `packages/types/src/utility.ts:17`
- `packages/types/package.json`
- `packages/uikit/src/utils/types.ts`
- `packages/uikit/package.json`

## Public contract / current implementation
Exact declaration excerpt from the current source (bounded excerpt, not a complete signature or runtime proof). Read the full implementation at [the pinned source](https://github.com/snrakshith/saplings/blob/cd47b5bd28615021e9ad36a823842ae289bccc11/packages/types/src/utility.ts#L17).

```typescript
export type DeepReadonly<T> = T extends (...args: any[]) => any
  ? T
  : T extends readonly (infer U)[]
    ? readonly DeepReadonly<U>[]
    : T extends object
      ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
```

The original UIkit entry point re-exports the shared type; its authoritative declaration now lives in @saplings/types.

## Configuration and dependencies
Use the matching @saplings/types/utility export/subpath and required peer/optional runtime dependencies from package.json. Verify exact public export availability for the declared symbol.

## Execution, persistence and consistency
Type-only contract: no runtime side effect by itself; verify implementing code observes the declared shape.

## Security boundary
Preserve runtime separation: browser-safe root, Node-only server subpath. Reject unsafe keys and unbounded inputs; never use generic helpers as an authorization or crypto policy.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Boundary/property-test coverage, allocation/time complexity for large inputs, dependency and bundle-size regression.

## Verification design
Typecheck valid and invalid uses of DeepReadonly; verify declaration resolution and assignability in an actual consuming package.

## Deployment and compatibility
Use pnpm workspace builds and the matching 0.17.0 package versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
