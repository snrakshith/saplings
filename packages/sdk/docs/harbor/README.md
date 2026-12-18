# @saplings/sdk/harbor

Run a config-driven HTTP gateway core. Harbor provides routing, upstream selection, health checks, plugin hooks, and TLS configuration.

## Install

```bash
npm install @saplings/sdk
```

## Quick start

Start your API on port 3000, then start the gateway. It prints a local port and forwards requests on the configured path to the API.

```ts
import { Gateway } from '@saplings/sdk/harbor';

const gateway = new Gateway({
  apiVersion: 'gateway.sapling.dev/v1alpha1',
  kind: 'GatewayConfig',
  metadata: { name: 'local-api', environment: 'development' },
  spec: {
    upstreams: [{ name: 'api', targets: [{ target: '127.0.0.1:3000' }] }],
    services: [{
      name: 'api',
      upstream: 'api',
      routes: [{ name: 'api', paths: ['/api'] }],
    }],
  },
});
const port = await gateway.listen(0, '127.0.0.1');
console.log('Listening on', port);
process.once('SIGINT', () => void gateway.close());
```

## API and integration

- Use the [sample GatewayConfig](https://github.com/snrakshith/saplings/blob/main/starter/backend/src/config/harbor.ts). Adjust upstreams and plugin dependencies for an isolated development environment.
- `loadGatewayConfig(file)` reads JSON or YAML. `new Gateway(config, deps?)` accepts verifier, limiter, and secret-resolution adapters. `listenTls` configures the TLS listener.
- Managed production deployments need durable shared rate state where required, certificate handling, trusted identity checks, and the configured provider hooks.

Read the [integration guide](https://github.com/snrakshith/saplings/blob/main/docs/platforms/harbor/TECHNICAL_SPECIFICATION.md) for configuration and operational details.

## Signed upstream identity assertions

Configure `signPrincipalAssertion: createPrincipalAssertionSigner({ issuer, key })` in gateway dependencies to replace the legacy unsigned principal and tenant headers. The receiving service must verify `x-sapling-assertion` using `createPrincipalAssertionVerifier`, its own service name as audience, the exact received method/path/query/body bytes, and a shared atomic nonce claim. Use a pinned Ed25519 public key, authenticated private transport and a coordinated key rotation procedure. Reject unsigned identity in migrated services. This is opt-in for compatibility; existing deployments do not automatically enforce assertions.

For receiving services, combine the verifier with `requireGatewayAssertion` from `@saplings/middleware` and `createRedisNonceClaim` from `@saplings/adapters/cache/nonce`. Capture exact bounded request bytes before parsing, then load permissions from your trusted authorization service. Do not reconstruct bytes from parsed JSON. The middleware deliberately discards preexisting unverified identities and permission claims.

## Architecture and request lifecycle

Harbor is a Node HTTP gateway core, not a managed ingress service. A request is matched against configured routes, the applicable plugins are selected, and an eligible upstream receives the request. The application must still authorize the requested resource.

```text
Client -> listener -> host/path/method match -> ingress policy
       -> upstream selection -> application API -> response
```

| Configuration | Role |
| --- | --- |
| metadata | Gateway name, workspace and environment |
| spec.upstreams | Named groups of targets, weights, algorithms and health settings |
| spec.services | Service-to-upstream mapping, timeouts, retries and routes |
| routes | Host/path/method match, path rewriting and route-level plugins |
| plugins / consumers | Policy and consumer-specific configuration |
| dependencies | Runtime verifier, shared rate store, secrets, upstream allowlist and event hooks |

The gateway sorts routes by longest path prefix, then host specificity and route name. Use explicit exact matching for sensitive endpoints. Plugin configuration can be inherited at global, consumer-group, consumer, service and route levels; later entries with the same name replace earlier entries.

## Configure two API targets

Use a reviewed config file rather than editing route policy inside the listener. A development upstream can look like this:

```json
{
  "name": "orders",
  "algorithm": "round-robin",
  "targets": [
    { "target": "127.0.0.1:3001", "weight": 80 },
    { "target": "127.0.0.1:3002", "weight": 20 }
  ]
}
```

Reference the upstream as `upstream: 'orders'` in a service and add an explicit route such as `{ name: 'orders-read', paths: ['/api/orders'], pathMatch: 'exact', methods: ['GET'] }`. Start both targets first. Weights are relative; zero-weight targets are excluded. The other supported selection algorithm is least-connections.

```ts
import { Gateway, loadGatewayConfig } from '@saplings/sdk/harbor';

const config = await loadGatewayConfig('./gateway.json');
const gateway = new Gateway(config, {
  allowedUpstreamHosts: ['127.0.0.1:3001', '127.0.0.1:3002'],
});
const port = await gateway.listen(0, '127.0.0.1');
gateway.startHealthChecks();
console.log(port);
process.once('SIGINT', () => void gateway.close());
```

The allowlist must match actual configured targets. Active probes run only for upstreams configured with active health checks, and the host must explicitly start them. Configure upstream timeouts and test failure recovery; do not blindly retry unsafe mutations.

## Public API and operational responsibilities

| API | Use |
| --- | --- |
| loadGatewayConfig(file), validateGatewayConfig(config) | Parse and validate native configuration before rollout |
| Gateway(config, deps) | Construct a gateway with runtime policy adapters |
| listen(port, host), listenTls | Explicitly bind a listener; configure certificates for TLS |
| startHealthChecks(), probe(upstream), close() | Probe configured targets and manage listener lifecycle |
| MemoryRateLimitStore | Local bounded process-only counters; not suitable for distributed enforcement |
| GatewayError | Structured configuration and runtime error handling |

## Integrate identity and protect upstreams

Connect the JWT verifier to your trusted identity provider, pin expected issuer and audience, enforce expiration, and map only server-verified tenant information into the principal. For API keys, use trusted verification and secret resolution. A gateway-level identity check is not resource authorization. The application must independently check ownership and permissions.

When forwarding identity to a service, prefer signed assertions (see above), shared replay protection and private authenticated transport. Never trust arbitrary inbound tenant headers. If TLS is terminated by a proxy, enable proxy trust only for known proxy CIDRs. Keep upstream addresses fixed or allowlisted.

## Validate before rollout

| Scenario | Expected result to verify |
| --- | --- |
| Known route and allowed method | Response from the intended upstream |
| Unknown path or disallowed method | Request does not reach a protected upstream |
| Invalid or missing credentials | Protected route rejects the request |
| Rate window exhausted | Policy rejects excess traffic; replicas share counters |
| One target unhealthy | Eligible healthy target selected when available |
| All targets unavailable | Controlled failure without leaking secrets |
| Replayed identity assertion | Receiving service rejects the replay |

Production configuration requires distributed rate state when rate/DDOS plugins are configured. Bot challenges, ban actions and threat feeds require real adapters when enabled. Local probes and circuit state are not a substitute for multi-replica acceptance tests or an external DDoS protection service.

## Troubleshooting and reference implementation

- For unexpected routing, inspect host, path matching, method and service path rewriting.
- For unhealthy upstreams, check target reachability, active probe path and timeout.
- For startup policy failures, review configuration and required dependency hooks; do not disable security just to start production.
- See the [Starter gateway configuration](https://github.com/snrakshith/saplings/blob/main/starter/backend/src/config/harbor.ts), [Kingsman](https://github.com/snrakshith/saplings/tree/main/packages/kingsman), and [middleware](https://github.com/snrakshith/saplings/tree/main/packages/middleware).
- From a repository checkout, run `pnpm run build:platforms` and `pnpm run test:platforms`. Verify provider-specific behavior independently.

## Hands-on tutorials

- [Gateway routing tutorial](https://snrakshith.github.io/saplings/guides/harbor-routing/)
- [Gateway and identity integration](https://snrakshith.github.io/saplings/guides/gateway-identity/)
