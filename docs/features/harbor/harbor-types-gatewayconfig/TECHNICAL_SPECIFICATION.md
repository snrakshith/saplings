# harbor-types-gatewayconfig — GatewayConfig (sdk/src/harbor/types)

Release: 0.17.0 · Technical specification

## Implementation status
Exported type contract. Source declaration retained; individual exhaustive production/conformance verification not established.

## Source of truth
- `packages/sdk/src/harbor/types.ts:68`
- `packages/sdk/package.json`

## Public contract / current implementation
```typescript
export interface GatewayConfig {
  apiVersion: 'gateway.sapling.dev/v1alpha1';
  kind: 'GatewayConfig';
  metadata: { name: string; workspace?: string; environment?: string };
  spec: {
    secretStoreRefs?: string[];
    certificates?: { name: string; cert: string; key: string; snis?: string[] }[];
    upstreams: Upstream[];
    services: GatewayServiceConfig[];
    plugins?: PluginConfig[];
    consumers?: GatewayConsumer[];
    consumerGroups?: { name: string; plugins?: PluginConfig[] }[];
    observability?: Record<string, unknown>;
  };
}
```

## Configuration and dependencies
Use the matching @saplings/sdk export/subpath and required peer/optional runtime dependencies from package.json.

## Execution, persistence and consistency
Type-only contract: no runtime side effect by itself; verify implementing code observes the declared shape.

## Security boundary
Trust only configured upstreams and verified principals, require TLS and distributed security policy in production; never forward untrusted identity headers.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Route latency/status, upstream error and health, ACL/rate denials, per-tenant connection quota and bypass/false-positive review.

## Verification design
Typecheck valid and invalid uses of GatewayConfig; verify declaration resolution and assignability in an actual consuming package.

## Deployment and compatibility
Use pnpm workspace builds and the matching 0.17.0 package versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
