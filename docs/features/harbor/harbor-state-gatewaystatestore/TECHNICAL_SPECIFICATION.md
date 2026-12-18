# harbor-state-gatewaystatestore — GatewayStateStore (harbor/state)

Release: 0.17.0 · Technical specification

## Implementation status
Exported type contract. Source declaration retained; individual exhaustive production/conformance verification not established. 

## Source of truth
- `packages/sdk/src/harbor/state.ts:5`
- `packages/sdk/package.json`

## Public contract / current implementation
```typescript
export interface GatewayStateStore {
 transaction<T>(namespace:string,execute:(tx:GatewayStateStore)=>Promise<T>):Promise<T>;
 get<T>(namespace:string,collection:string,id:string):Promise<T|undefined>;
 page?<T>(namespace:string,collection:string,limit:number,after?:string):Promise<{items:T[];next?:string}>;
 delete?(namespace:string,collection:string,id:string):Promise<boolean>;
 put<T extends {id:string}>(namespace:string,collection:string,row:T):Promise<void>;
}
```

## Configuration and dependencies
Use the matching package export/subpath and required peer/optional runtime dependencies from package.json. 

## Execution, persistence and consistency
Type-only contract: no runtime side effect by itself; verify implementing code observes the declared shape.

## Security boundary
Trust only configured upstreams and verified principals, require TLS and distributed security policy in production; never forward untrusted identity headers.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Route latency/status, upstream error and health, ACL/rate denials, per-tenant connection quota and bypass/false-positive review.

## Verification design
Typecheck valid and invalid uses of GatewayStateStore; verify declaration resolution and assignability in an actual consuming package.

## Deployment and compatibility
Use pnpm workspace builds and the matching 0.17.0 package versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
