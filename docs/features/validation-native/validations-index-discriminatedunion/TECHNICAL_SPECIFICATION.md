# validations-index-discriminatedunion — discriminatedUnion (uikit/src/validation/native)

Release: 0.17.0 · Technical specification

## Implementation status
Source implementation exists; dedicated parity proof pending. Source declaration retained; individual exhaustive production/conformance verification not established. Independent native parser, not upstream Zod API parity.

## Source of truth
- `packages/uikit/src/validation/native.ts:633`
- `packages/uikit/package.json`

## Public contract / current implementation
Exact declaration excerpt from the current source (bounded excerpt, not a complete signature or runtime proof). Read the full implementation at [the pinned source](https://github.com/snrakshith/saplings/blob/cd47b5bd28615021e9ad36a823842ae289bccc11/packages/uikit/src/validation/native.ts#L633).

```typescript
export const discriminatedUnion = <const S extends readonly ObjectSchema<any>[]>(
  key: string,
  schemas: S,
): Schema<output<S[number]>, input<S[number]>> =>
  new Schema((v, c) => {
    if (!plain(v) || !safeKey(key) || !Object.hasOwn(v, key))
      return issue(c, 'invalid_discriminator', 'Missing discriminator');
```

## Configuration and dependencies
Use the matching @saplings/uikit/validations/native export/subpath and required peer/optional runtime dependencies from package.json. Verify exact public export availability for the declared symbol.

## Execution, persistence and consistency
Preserve input/output types, parse/safeParse/async semantics and nested issue path; complexity and issue limits; conformance to native contract, not claimed Zod parity.

## Security boundary
Treat untrusted input as bounded; reject unsafe object keys and never confuse validation with authorization; redact sensitive error data.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Validation throughput, error accuracy, type inference and recursion/complexity bounds.

## Verification design
Add a focused fixture for discriminatedUnion using its actual declaration, then assert success, edge/error cases and the applicable validation-native acceptance requirements. Cover valid, invalid, edge and nested input, error path and transformations; compare native behavior only to its documented contract.

## Deployment and compatibility
Use pnpm workspace builds and the matching 0.17.0 package versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
