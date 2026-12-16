# @saplings/sdk

Server-side TypeScript SDK for multi-tenant applications. It combines tenant-scoped data, authorization, identity and gateway integration, storage, billing, events, and background jobs behind one configured instance.

## Install

Use Node.js 26.13.1 or newer in the Node.js 26 line. The SDK uses ESM and ships TypeScript declarations.

```bash
npm install @saplings/sdk
```

## Create and read a project

Save this as `quickstart.mts` and run `node quickstart.mts`. The fixture uses an in-memory store and a server-created actor.

```ts
import { createSapling, defineSaplingConfig, type ActorContext } from '@saplings/sdk';

const sdk = createSapling(
  defineSaplingConfig({ app: { id: 'my-app', environment: 'development' } }),
);

const actor: ActorContext = {
  tenantId: 'demo-tenant',
  actorId: 'demo-user',
  permissions: ['projects:read', 'projects:write'],
};

const created = await sdk.projects.create(actor, { name: 'First project' });
console.log(await sdk.projects.get(actor, created.id));
console.log(await sdk.readiness());
```

For HTTP requests, derive the actor from a verified session or an authentication adapter. Keep tenant and permission decisions on the server. Use `sdk.authorize(actor, permission, resource)` for application-specific actions and translate `SaplingError` into the appropriate response for your framework.

## SDK signatures

| Entry point | Signature or result |
| --- | --- |
| `defineSaplingConfig` | `<T extends SaplingConfig>(config: T): T` preserves the configuration's inferred type. |
| `createSapling` | `(config: SaplingConfig): SaplingSDK` creates the SDK instance. |
| `sdk.projects.create` | `(ctx: ActorContext, data: JsonRecord): Promise<ResourceRecord>` creates a tenant-scoped record. |
| `sdk.projects.get` | `(ctx: ActorContext, id: string): Promise<ResourceRecord \| undefined>` reads a record in the actor's tenant. |
| `sdk.projects.list` | `(ctx: ActorContext, options?: { limit?: number; offset?: number; filter?: JsonRecord }): Promise<ResourceRecord[]>` lists visible records. |
| `sdk.authorize` | `(ctx: ActorContext, permission: string, resource?: Record<string, unknown>)` checks access and throws when denied. |
| `sdk.invokeCapability` | `<I extends FeatureId>(ctx: ActorContext, id: I, action: FeatureAction<NoInfer<I>>, input?: JsonRecord)` invokes a catalog action. Provider results need application validation. |
| `sdk.featureManifest` | Lists registered feature actions. `sdk.getCapability(id)` and `sdk.listCapabilities()` expose catalog metadata. |
| `sdk.readiness` | Runs configured probes and reports a ready, degraded, or unready state. |
| `sdk.closeRealtime` | `(): Promise<void>` closes the configured realtime hub. |

`SaplingConfig` starts with `app.id` and `app.environment`. Supply infrastructure through `providers`, application policies through `services` and `access`, and verified context through `hooks.resolveRequestContext` or `providers.authentication`. The published `.d.ts` files and [SDK source](https://github.com/snrakshith/saplings/tree/main/packages/sdk/src) describe the remaining service methods.

## Log and trace SDK operations

Use [@saplings/observability](https://www.npmjs.com/package/@saplings/observability) for backend logs, traces, and metrics. Construct it with your service name and pass the returned object as `providers.telemetry` to wire SDK log events to the same sink as your application.

## Prepare a deployment

- Inject a durable `providers.store` such as [the Drizzle adapter](https://github.com/snrakshith/saplings/blob/main/packages/adapters/guides/drizzle/README.md). Apply the database migrations, run with a restricted database role, and verify tenant isolation.
- Wire providers for features your application enables. Test provider failures, webhook verification, retries, and idempotency using your deployment configuration.
- Use `sdk.defender.preflight()` before bounded request parsing and `sdk.middleware()` after parsing. Signed webhooks need access to the original request bytes.
- Register background handlers with `sdk.automation.register` and run `sdk.worker.run` in a worker with a trusted tenant context source and a shutdown signal.

See the [configuration reference](https://github.com/snrakshith/saplings/blob/main/docs/CONFIGURATION_REFERENCE.md), [Saplings Starter](https://github.com/snrakshith/saplings/blob/main/starter/README.md), and [release validation guide](https://github.com/snrakshith/saplings/blob/main/docs/RELEASE_VALIDATION.md).

## Build a tenant-scoped application API

1. Instantiate one SDK per application runtime with environment-specific config and a durable store in deployed environments. Keep request-specific actor context separate from that singleton.
2. Resolve verified identity and tenant on the server; use the typed service matching the domain, then authorize the particular resource. Do not expose capabilities.invoke or the raw store as generic HTTP endpoints.
3. For mutations that trigger external work, use registered workers, stable idempotency keys and reconciliation. Signed callbacks need the original request bytes.
4. Test the same project ID under another tenant, missing permissions, duplicate requests, provider errors and process restart. Check readiness separately from liveness.
5. See the [Starter SDK configuration](https://github.com/snrakshith/saplings/blob/main/starter/backend/src/config/sapling.ts) and [SDK deployment guide](https://snrakshith.github.io/saplings/sdk/deployment/).

## Hands-on tutorials

- [Tenant-scoped API tutorial](https://snrakshith.github.io/saplings/guides/tenant-api/)
- [Durable Starter walkthrough](https://snrakshith.github.io/saplings/guides/durable-starter/)

## Batch usage metering

Call `sdk.billing.meterBatch(actor, events)` with 1–100 positive integer usage increments and a stable `eventId` per metric and period. The entire batch commits in one tenant-scoped transaction; quota violations or conflicting replays roll back all new writes. Use `billing:meter` permission and a durable transaction-capable store. Replaying identical events does not increment counters again. This method is an additive SDK API, not a new billing provider.

## Domain entry points

The SDK exposes 15 domain entry points under `@saplings/sdk/<domain>`. Existing services are re-exported rather than forked. Corresponding domain npm workspaces now exist: five own standalone helper implementations and ten depend on the SDK as transitional facades. Metering and entitlements currently share BillingService. Independent service extraction and publication remain pending. New helpers cover import dry runs, custom-domain normalization, referral eligibility, elapsed SLA deadlines and UTC report windows. They do not provision providers or write business data. EventContractRegistry is an opt-in host-registered event validator, not an event bus.

- `@saplings/sdk/tenancy`
- `@saplings/sdk/billing`
- `@saplings/sdk/metering`
- `@saplings/sdk/entitlements`
- `@saplings/sdk/workflows`
- `@saplings/sdk/webhooks`
- `@saplings/sdk/notifications`
- `@saplings/sdk/governance`
- `@saplings/sdk/authorization`
- `@saplings/sdk/storage`
- `@saplings/sdk/data-exchange`
- `@saplings/sdk/branding`
- `@saplings/sdk/growth`
- `@saplings/sdk/support`
- `@saplings/sdk/reporting`

## Worker leases and event contracts

`TransactionalLeaseService` coordinates trusted workers using the same tenant transaction store. Acquire a bounded lease, pass it to `run` for database-only work, and release it when finished. Reacquisition increments a persistent fence. Never delete fence records or perform external side effects inside the transaction; external recipients need their own fencing enforcement. Use synchronized clocks and verify multi-replica behavior on the actual database. `EventContractRegistry` validates versioned event payloads before dispatch; it does not supply delivery or schema migration.

## Explicit entitlement updates

`billing.updateEntitlement(ctx, feature, expected, enabled)` compares the current tenant's explicit feature state inside a transaction, requires billing write permission and active tenant state, and records audit evidence. Use `null` for an absent override; stale state is rejected with a conflict. It does not infer subscription-plan entitlements.

## Tenant management projections

`managementInventory`, `managementStorageInventory` and `managementSupportTickets` provide fixed, scoped metadata projections for trusted management hosts with explicit permissions. Domain policies are applied where configured and required in production for policy-controlled inventories. `billing.updateQuota` compares the expected explicit quota in a tenant transaction with audit evidence; `billing.usageSummary` reports remaining capacity and overage. Ticket transitions accept an optional expected status. Provider lifecycle and independent production validation remain separate.

## Report schedule lifecycle

`automation.changeSchedule(ctx, input, allowedTypes)` atomically reschedules or cancels an unclaimed queued job only when its expected due date matches and its registered type is explicitly allowed. It rejects outbox jobs, already-started jobs, stale schedules and inactive tenants; changes are audited when an audit service is configured. The trusted host must authorize the request. Explicit enqueue due dates are included in idempotency matching.

## Consolidated SaaS domain modules

The SDK is the implementation owner for the former Siza Core domains. Import individual modules through `@saplings/sdk/<domain>` to avoid loading the full server SDK. The former standalone packages and `packages/siza-core` have been retired. There are no compatibility packages. Install only `@saplings/sdk` and use its domain subpaths. Browser/mobile code should import `@saplings/sdk/offline`, `@saplings/sdk/collaboration`, or other platform-appropriate subpaths rather than the Node.js root entry point. See the [domain documentation index](./docs/domains/README.md) for the original guides, changelogs and licenses.

## Cross-cutting capabilities

The 18 A–R capabilities are consolidated into this SDK. Import domain entry points such as `@saplings/sdk/globalization`, `@saplings/sdk/coordination`, `@saplings/sdk/finops` and `@saplings/sdk/ai-governance`. See the [capability map](./docs/capabilities/CAPABILITY-MAP.md) and [consolidation tracker](./docs/capabilities/CONSOLIDATION.md). Existing SDK services remain authoritative; relocated starter modules are not production-certified.

## Consolidated modules

Kingsman IAM, Harbor gateway and Miner analytics are part of this single SDK. Use `@saplings/sdk/kingsman`, `@saplings/sdk/harbor`, `@saplings/sdk/miner` or the browser-only `@saplings/sdk/miner/browser`. Existing SDK facade classes continue to use the same underlying implementation. Module documentation remains in [Kingsman](./docs/kingsman/README.md), [Harbor](./docs/harbor/README.md) and [Miner](./docs/miner/README.md).
