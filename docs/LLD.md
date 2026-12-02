# Saplings low-level design — current contracts and boundaries

See [HLD](HLD.md) for the component map and [SDK public API](../packages/sdk/README.md) for the authoritative signatures.

| Component | Runtime contract |
| --- | --- |
| SDK | Flat domain APIs and explicit capability bindings; tenant context and resource authorization are required. |
| Kingsman / Harbor | Native platform configuration, identity and ingress boundaries; deprecated aliases exist for migration only. |
| Durable runtime | Transaction-scoped store, bounded queries, outbox and leased jobs; reconcile ambiguous external effects. |
| Notifications | Shared application inbox and delivery contracts; distinguish local inbox persistence from provider delivery. |
| Developer Console | Local revisioned drafts, exact environment/tenant scope, independent reviews and fixed application-owned routes; no generic forwarding or deployment apply. |
| MCP / CLI | Canonical scaffold previews and generation, explicit host execution and validation; no independent duplicate template tree. |
| Utils / adapters | Optional provider dependencies behind public exports; GraphQL and image processing are Node-only utils subpaths. |
| Quality / observability | Collect bounded reports, metrics and source-linked evidence; imported metadata is not signed acceptance. |

See [Console implementation tracker](CONSOLE_CAPABILITY_ROADMAP.md), [Starter runtime and deployment](../starter/README.md), [MCP](../packages/mcp/README.md), [adapter migration](../packages/utils/ADAPTER_APP_README.md) and [security boundaries](SECURITY_DESIGN.md).

## Historical v0.3 implementation details

The following records early design decisions; use current source and package APIs for exact names.

- `ExpandedServices` registers feature ID -> operation map + classification. `CapabilityService` validates context, feature toggle and action permission then resolves explicit adapter override or built-in binding. Provider-only bindings throw `PROVIDER_REQUIRED` if missing. `HttpCapabilityAdapter` calls a fixed HTTPS service with service token, timeout, circuit and bulkhead.
- `Store.transaction(tenant,work)` is used by new atomic workflows. In-memory implementation serializes cooperating transactions and restores tenant snapshot on exceptions. Drizzle uses advisory transaction locks. Locks do not guard nonparticipating direct writes; use explicit transaction-scoped store. Avoid nested transactions and external calls inside locks.
- Accounts: salted scrypt; one-time hashed challenge; opaque hashed session with expiry; verified email needed for login; role lookup in trusted auth context. Account operations need approved server-side authentication flow; secrets returned only to trusted application.
- Commerce: subscription state machine, integer minor-unit invoices, coupon redemption and wallet posting under tenant transaction. Razorpay capture webhook uses raw-body HMAC and verifies tenant order and amount. Refund requires verified payment in same tenant. Capture/refund reconciliation and idempotency reservations are implemented; live validation and ambiguous outcomes require reconciliation.
- Automation: queue -> running lease -> completed / queued retry / dead. Claim and finish compare lease token; expired leases reclaimed. Handler effects at least once. Approval decision checks eligible reviewer and separates requester. Outbox local state and event append are atomic in `publishWithState`, WorkerRuntime relays pending outbox records to durable jobs; external delivery remains at-least-once.
- Analytics: timestamped event records, deterministic funnel step progress, day-bucket retention, cohorts, grouped counts and metrics. Bounded reference implementation; dedicated analytics store needed for large datasets.
- Reliability: explicit idempotency key and request fingerprint for local effects, bounded circuit breaker/bulkhead, abortable timeouts, retry policy, lifecycle and in-process metrics. Shared distributed observability and SLO enforcement need deployment integrations.


## v0.3 release additions

See [provider matrix](PROVIDER_MATRIX.md), [test plan](TEST_PLAN.md), and [release gates](GAPS_AND_IMPROVEMENTS.md) for current implementation, validation and limitations.

## v0.9.0 additions
See [engineering assessment and APIs](technical-specifications/ENGINEERING_090.md) for provider workflows, domain policies, retention, Stripe reconciliation, realtime ACK and quotas.
