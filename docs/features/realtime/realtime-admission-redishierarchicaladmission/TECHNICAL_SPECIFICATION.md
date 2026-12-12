# realtime-admission-redishierarchicaladmission — RedisHierarchicalAdmission (sdk/src/realtime/admission)

Release: 0.17.0 · Technical specification

## Implementation status
Source implementation exists; dedicated parity proof pending. Source declaration retained; individual exhaustive production/conformance verification not established.

## Source of truth
- `packages/sdk/src/realtime/admission.ts:74`
- `packages/sdk/package.json`

## Public contract / current implementation
Exact declaration excerpt from the current source (bounded excerpt, not a complete signature or runtime proof). Read the full implementation at [the pinned source](https://github.com/snrakshith/saplings/blob/cd47b5bd28615021e9ad36a823842ae289bccc11/packages/sdk/src/realtime/admission.ts#L74).

```typescript
export class RedisHierarchicalAdmission implements ConnectionAdmission {
  constructor(
    private client: RedisJournalClient,
    private caps: { global: number; tenant: number; user: number },
    private prefix = 'sapling:connections',
  ) {
    for (const n of Object.values(caps)) valid(n, 1000000);
```

## Configuration and dependencies
Use the matching @saplings/sdk/realtime export/subpath and required peer/optional runtime dependencies from package.json. Verify exact public export availability for the declared symbol.

## Execution, persistence and consistency
Bound connection state, payload, backlog, ACK window and leases; durable journal/replay, shared fan-out and session revocation; define reconnect and slow-consumer semantics.

## Security boundary
Authenticate and authorize channels with server-resolved tenant/user identity; validate replay cursor and enforce quotas; never trust client identity.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Connections, publish/receive lag, replay gaps, ACK backlog, dropped consumers and distributed admission failure.

## Verification design
Add a focused fixture for RedisHierarchicalAdmission using its actual declaration, then assert success, edge/error cases and the applicable realtime acceptance requirements. Test multi-replica delivery and reconnect with real Redis/Valkey and transport, shared quotas, session revocation, slow subscriber and failover.

## Deployment and compatibility
Use pnpm workspace builds and the matching 0.17.0 package versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
