# hooks-browser-usewindowevent — useWindowEvent (uikit/src/hooks/browser)

Release: 0.17.0 · Technical specification

## Implementation status
Source implementation exists; dedicated parity proof pending. Source declaration retained; individual exhaustive production/conformance verification not established.

## Source of truth
- `packages/uikit/src/hooks/browser.ts:53`
- `packages/uikit/package.json`

## Public contract / current implementation
Exact declaration excerpt from the current source (bounded excerpt, not a complete signature or runtime proof). Read the full implementation at [the pinned source](https://github.com/snrakshith/saplings/blob/cd47b5bd28615021e9ad36a823842ae289bccc11/packages/uikit/src/hooks/browser.ts#L53).

```typescript
export function useWindowEvent<K extends keyof WindowEventMap>(
  type: K,
  handler: (event: WindowEventMap[K]) => void,
  options?: boolean | AddEventListenerOptions,
) {
  const event = useEvent(handler);
```

## Configuration and dependencies
Use the matching @saplings/uikit/hooks export/subpath and required peer/optional runtime dependencies from package.json. Verify exact public export availability for the declared symbol.

## Execution, persistence and consistency
Verify React Rules of Hooks, dependency freshness, StrictMode mount/unmount, SSR/hydration and cleanup of timers/listeners/requests.

## Security boundary
Do not persist credentials in local/session storage; avoid server rendering access to browser globals and clean up subscriptions.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Render count, memory/listener cleanup, stale update/cancellation and React 18/19 compatibility.

## Verification design
Add a focused fixture for useWindowEvent using its actual declaration, then assert success, edge/error cases and the applicable react-hooks acceptance requirements. Exercise React 18 and 19 real renderer with state changes, unmount, dependency changes and server rendering; assert no stale update or resource leak.

## Deployment and compatibility
Use pnpm workspace builds and the matching 0.17.0 package versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
