# quality-browser-runtime-react-rendersample — RenderSample (quality/src/browser/react)

Release: 0.17.0 · Technical specification

## Implementation status
Exported type contract. Source declaration retained; individual exhaustive production/conformance verification not established.

## Source of truth
- `packages/quality/src/browser/react.ts:2`
- `packages/quality/package.json`

## Public contract / current implementation
```typescript
export interface RenderSample {
  id: string;
  phase: string;
  actualDuration: number;
  baseDuration: number;
  startTime: number;
  commitTime: number;
}
```

## Configuration and dependencies
Use the matching @saplings/quality export/subpath and required peer/optional runtime dependencies from package.json.

## Execution, persistence and consistency
Type-only contract: no runtime side effect by itself; verify implementing code observes the declared shape.

## Security boundary
Collect only approved redacted diagnostics; no personal data, tokens, or sensitive heap dumps in public artifacts.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Collector overhead, dropped samples, memory/CPU, trace completeness.

## Verification design
Typecheck valid and invalid uses of RenderSample; verify declaration resolution and assignability in an actual consuming package.

## Deployment and compatibility
Use pnpm workspace builds and the matching 0.17.0 package versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
