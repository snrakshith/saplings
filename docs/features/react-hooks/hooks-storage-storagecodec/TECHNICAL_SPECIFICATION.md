# hooks-storage-storagecodec — StorageCodec (types/src/hooks)

Release: 0.17.0 · Technical specification

## Implementation status
Exported type contract. Source declaration retained; individual exhaustive production/conformance verification not established.

## Source of truth
- `packages/types/src/hooks.ts:11`
- `packages/types/package.json`
- `packages/uikit/src/hooks/storage.ts`
- `packages/uikit/package.json`

## Public contract / current implementation
Exact declaration excerpt from the current source (bounded excerpt, not a complete signature or runtime proof). Read the full implementation at [the pinned source](https://github.com/snrakshith/saplings/blob/cd47b5bd28615021e9ad36a823842ae289bccc11/packages/types/src/hooks.ts#L11).

```typescript
export interface StorageCodec<T> {
  encode(value: T): string;
```

The original UIkit entry point re-exports the shared type; its authoritative declaration now lives in @saplings/types.

## Configuration and dependencies
Use the matching @saplings/types/hooks export/subpath and required peer/optional runtime dependencies from package.json. Verify exact public export availability for the declared symbol.

## Execution, persistence and consistency
Type-only contract: no runtime side effect by itself; verify implementing code observes the declared shape.

## Security boundary
Do not persist credentials in local/session storage; avoid server rendering access to browser globals and clean up subscriptions.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Render count, memory/listener cleanup, stale update/cancellation and React 18/19 compatibility.

## Verification design
Typecheck valid and invalid uses of StorageCodec; verify declaration resolution and assignability in an actual consuming package.

## Deployment and compatibility
Use pnpm workspace builds and the matching 0.17.0 package versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
