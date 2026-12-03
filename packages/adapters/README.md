# @saplings/adapters

Optional provider integrations under independent import paths. The root entry point does not load provider SDKs. Provider-specific imports load their required clients, which are declared as optional peers; install only the providers your application uses. The interfaces have been type-checked with Mixpanel 2.x, PostHog 1.x, BullMQ 5.x, amqplib 0.10.x, Redis 5.x, and Sentry SDK clients. The application creates and closes provider clients and owns credentials, consent, retries, and infrastructure.

## Provider guides

Each integration has a dedicated guide with installation, usage and operational notes:

- [AWS S3, SES and SNS](https://github.com/snrakshith/saplings/blob/main/packages/adapters/guides/aws/README.md)
- [Drizzle and PostgreSQL](https://github.com/snrakshith/saplings/blob/main/packages/adapters/guides/drizzle/README.md)
- [Mixpanel](https://github.com/snrakshith/saplings/blob/main/packages/adapters/guides/mixpanel/README.md) · [PostHog](https://github.com/snrakshith/saplings/blob/main/packages/adapters/guides/posthog/README.md)
- [BullMQ](https://github.com/snrakshith/saplings/blob/main/packages/adapters/guides/bullmq/README.md) · [RabbitMQ](https://github.com/snrakshith/saplings/blob/main/packages/adapters/guides/rabbitmq/README.md)
- [Redis and Valkey](https://github.com/snrakshith/saplings/blob/main/packages/adapters/guides/redis/README.md) · [Sentry](https://github.com/snrakshith/saplings/blob/main/packages/adapters/guides/sentry/README.md)

For AWS use `@saplings/adapters/aws`; for PostgreSQL use `@saplings/adapters/database/drizzle`. Install only the providers needed for those imports as listed in their guides. Existing consumers of the former standalone packages should switch their imports and install the relevant hub peers.

## Install

```bash
npm install @saplings/adapters
# Install only the provider(s) you choose, for example:
npm install mixpanel-browser
```

## Analytics

`./analytics/mixpanel` and `./analytics/posthog` wrap an initialized browser SDK with the same `track`, `identify`, `reset`, and `setConsent` interface. Both start disabled and only forward events after explicit consent. Initialize each provider **only after consent**, configure its automatic collection and privacy settings, and do not send secrets or sensitive personal information.

```ts
import mixpanel from 'mixpanel-browser';
import { createMixpanelAdapter } from '@saplings/adapters/analytics/mixpanel';

// Called only after the user has consented:
mixpanel.init('project-token', { autocapture: false, track_pageview: false, record_sessions_percent: 0 });
const analytics = createMixpanelAdapter(mixpanel);
analytics.setConsent(true);
analytics.track('project_created', { source: 'dashboard' });
// On consent withdrawal:
analytics.setConsent(false);
```

PostHog uses `createPostHogAdapter` from `@saplings/adapters/analytics/posthog` with an initialized PostHog client. For example, after consent:

```ts
import posthog from 'posthog-js';
import { createPostHogAdapter } from '@saplings/adapters/analytics/posthog';

posthog.init('project-key', { api_host: 'https://us.i.posthog.com', autocapture: false, capture_pageview: false, disable_session_recording: true });
const analytics = createPostHogAdapter(posthog);
analytics.setConsent(true);
analytics.track('project_created', { source: 'dashboard' });
```

Use your project's actual PostHog host and review provider SDK defaults on each upgrade. These adapters do not replace Miner, automatically forward Miner events, or manage consent storage. After obtaining consent, applications can explicitly call `analytics.track` after a successful `miner.track` call. This is best-effort and is not an atomic or guaranteed cross-provider delivery; use a durable, privacy-reviewed outbox when guaranteed delivery is needed. Integrate them deliberately with your consent and Miner event flow; consult each provider's options to ensure automatic collection is disabled until consent. They do not initialize either SDK or send telemetry by themselves.

## Queue publishing

The `./queues/bullmq` and `./queues/rabbitmq` subpaths expose the same `publish({ id, type, payload })` shape. Supply a connected BullMQ `Queue` or an amqplib confirm channel. RabbitMQ queues must already be declared; RabbitMQ publishing uses persistent messages and publisher confirms.

```ts
import { Queue } from 'bullmq';
import { createBullMqPublisher } from '@saplings/adapters/queues/bullmq';

const queue = new Queue('reports', { connection: { host: 'localhost', port: 6379 } });
const publisher = createBullMqPublisher(queue);
await publisher.publish({ id: 'report_123', type: 'report.generate', payload: { reportId: '123' } });
await queue.close();
```

```ts
import amqp from 'amqplib';
import { createRabbitMqPublisher } from '@saplings/adapters/queues/rabbitmq';

const connection = await amqp.connect('amqp://localhost');
const channel = await connection.createConfirmChannel();
await channel.assertQueue('reports', { durable: true });
const publisher = createRabbitMqPublisher(channel, 'reports');
await publisher.publish({ id: 'report_123', type: 'report.generate', payload: { reportId: '123' } });
await channel.close();
await connection.close();
```

For BullMQ consumers, pass `createBullMqProcessor(handler)` to a BullMQ `Worker`; thrown errors are handled by its configured retry policy. For RabbitMQ, `startRabbitMqConsumer(channel, queue, handler, onError)` acknowledges after the handler succeeds and rejects failures without requeue. Configure a dead-letter exchange; its returned async function cancels the consumer. Drain in-flight work before closing the channel.

These integrations do not replace the SDK worker contract or implement a transactional outbox, tenant isolation, or exactly-once delivery. BullMQ job IDs deduplicate only according to BullMQ's job retention semantics; RabbitMQ `messageId` is metadata and does not deduplicate. Use idempotent consumers and an outbox for effects that must survive crashes. Configure broker authentication, TLS, queue permissions, backpressure, dead letters, and monitoring in your deployment.


## Redis and Valkey public cache

Install `redis` and pass a connected node-redis-compatible client to `RedisCache` from `@saplings/adapters/cache/redis`. The adapter implements the `CacheStore` contract used by `@saplings/middleware`'s `publicJsonCache`, applies server-side TTLs and supports explicit `delete`. It limits entries to 128 KiB and TTLs to one day. Use unique prefixes and cache only public data unless your application separately enforces authorization and tenant isolation. The host owns connection, TLS, authentication and shutdown.

```ts
import { createClient } from 'redis';
import { RedisCache } from '@saplings/adapters/cache/redis';
import { publicJsonCache } from '@saplings/middleware';

const client = createClient({ url: process.env.REDIS_URL });
await client.connect();
const cache = new RedisCache(client, 'my-service:public-cache:');
const middleware = publicJsonCache(cache, 30000, async () => ({ status: 'ok' }));
// Mount on an anonymous public GET route. Close the client at shutdown.
```

## Sentry error reporting

Install `@sentry/node` or `@sentry/react` and pass the initialized SDK to `createSentryReporter` from `@saplings/adapters/observability/sentry`. The application owns initialization, consent, sampling, redaction and shutdown. This package does not transmit telemetry until its reporter is called.

```ts
import * as Sentry from '@sentry/node';
import { createSentryReporter } from '@saplings/adapters/observability/sentry';

Sentry.init({ dsn: process.env.SENTRY_DSN, tracesSampleRate: 0.05 });
const reporter = createSentryReporter(Sentry, { enabled: Boolean(process.env.SENTRY_DSN) });
try { await runTask(); } catch (error) { reporter.captureException(error); }
```

Pass the reporter to an application error boundary or error handler. `enabled: false` disables capture; `shouldCapture(error)` may exclude known errors. Configure SDK data scrubbing and obtain any required user consent.

## Amazon SQS

`createSqsPublisher` from `@saplings/adapters/queues/sqs` accepts an application-created AWS SDK v3 `SQS` client. Use a trusted HTTPS queue URL and configure IAM, encryption and dead-letter queues externally. FIFO queues require an explicit group ID and use the message ID for deduplication. Standard queues and expired FIFO deduplication windows still require idempotent consumers. The adapter defaults to a 256 KiB envelope limit and does not implement consumer polling or retry policy.

## EventBridge, KMS and Secrets Manager

Independent imports `@saplings/adapters/aws/eventbridge`, `@saplings/adapters/aws/kms` and `@saplings/adapters/aws/secrets` accept the corresponding application-created AWS SDK v3 aggregate clients. EventBridge checks individual entry acknowledgements, preserves application event IDs for downstream deduplication and does not retry ambiguous writes. KMS supports direct symmetric encryption for up to 4 KiB with tenant and purpose encryption context; the host must authorize those values and enforce IAM/key policy. Encryption context is not confidential. Secrets Manager reads only configured logical names from AWSCURRENT without caching; the host must restrict caller access and scope IAM to allowed secrets. Never log secret values. Live AWS, key rotation and cross-account tests remain required.

## Shared gateway nonce claims

`createRedisNonceClaim` from `@saplings/adapters/cache/nonce` implements atomic SET NX EXAT replay claims for Harbor assertions. Use the same issuer/audience namespace across receiving replicas, a dedicated non-evicting security store, synchronized clocks, authenticated TLS, and a failover policy that preserves claims. Expiry includes a 60-second safety margin. Store errors propagate; never fall back to accepting an assertion. Live replica tests cover concurrent claims; failover and clock-skew drills remain required.

## Additional notification providers (expansion baseline)

Opt-in imports notifications/resend, notifications/sendgrid, notifications/twilio,
notifications/nodemailer and notifications/firebase implement the existing SDK NotificationAdapter.
Every adapter requires a trusted authorize callback for tenant, recipient and consent. The host
owns credentials, sender verification, contact lookup and outbox retries. Provider acceptance is
returned as queued, not proof of delivery. Resend accepts an optional metadata.idempotencyKey,
scoped by tenant; provider retention still limits deduplication. No adapter retries an ambiguous
send. Twilio currently supports SMS only; Firebase supports a single device token. SMTP and Firebase
accept initialized clients with host-managed timeouts. See guides/notification-expansion.md.

## Event streaming, search and Vault

New opt-in paths queues/kafka and queues/nats implement acknowledged QueuePublisher publishing
with stable event IDs. The host owns connected KafkaJS or JetStream clients, topic/stream ACLs,
consumer retries, dead letters and idempotent handlers. Publishing alone is not exactly-once.
Search paths search/opensearch, search/elasticsearch and search/algolia provide bounded read-only
search with explicit actor authorization, tenant-hashed indexes and field projection. Populate
and maintain dedicated indexes via a trusted indexing pipeline; document-level RBAC must be
handled before indexing or by a separate authorized search layer. AWS SigV4 is not implemented.
Secrets path secrets/vault provides allowlisted KV v2 reads using a trusted HTTPS origin and token.
See guides/stream-search-vault.md for host responsibilities and integration examples.

## Identity, MinIO and Datadog

The authentication/auth0, authentication/keycloak and authentication/workos adapters reuse the
SDK RS256 JWKS verifier, pin issuer and audience, and resolve current local membership from
verified subject/organization. Keycloak needs a scalar organization claim mapper; WorkOS needs
Connect access tokens with an explicit audience, not default AuthKit session tokens. These are
API token verification integrations, not hosted login, SAML or SCIM provisioning.
The storage/minio adapter reuses the S3 implementation with a trusted TLS endpoint and path-style
requests; MinIO server-side encryption must be configured. The host owns bucket policy, versioning,
credentials and client shutdown. The observability/datadog adapter forwards only explicitly
allowlisted log event names; use OpenTelemetry for metrics/traces and review buffering, costs,
redaction and exporter availability. All require real provider integration validation.

## SQLite

The database/sqlite subpath exposes SQLiteStore, using Node's built-in node:sqlite module.
It persists tenant-scoped JSON records, serializes transactions with BEGIN IMMEDIATE, rejects
cross-tenant access through transaction handles and protects audit records with triggers.
Use one store instance per process, a private local persistent filesystem, backup procedures
and short transactions. Concurrent external writers may receive SQLITE_BUSY; never blindly
retry callbacks with external effects. This is a single-host reference, not a multi-replica
HA substitute for PostgreSQL RLS. Close the store at shutdown. No additional npm dependency.

## MySQL and MongoDB

The database/mysql and database/mongodb subpaths add Store implementations with scoped transaction
handles, bounded keyset pages, append-only audit via the adapter and tenant serialization/conflict
control. Apply migrations/mysql/0001_records.sql with a migration owner, use InnoDB and inject a
mysql2/promise pool. MongoStore requires replica-set transactions with majority writes, dedicated
records/locks collections and a simple-collation compound index on tenant, collection, id. Use
application-owned database credentials and restrict direct writes; MongoDB does not enforce RLS or
append-only audit outside the adapter. Neither implementation retries application callbacks.
Use the scoped transaction handle exclusively; cross-tenant operations fail. Large list scans fail
at 10,000 records; prefer pages. Both require real integration, concurrent writer and failover tests.

## DynamoDB

The database/dynamodb path provides DynamoDbStore with strongly consistent reads and an optimistic
tenant revision check in every transaction. It stages at most 99 record mutations plus the revision
item and checks a bounded transaction byte budget. Create an encrypted table with string partition
key pk and sort key sk; inject an AWS SDK v3 DynamoDBDocument aggregate client and a trusted readiness
probe. All writes must go through this adapter; external writers would bypass revision validation.
Use scoped IAM, backups/PITR, short callbacks and provider-specific reconciliation. Conflicts fail
closed without automatic callback retries. This is not an RLS store, and the per-tenant revision
can be a hot key. Validate DynamoDB limits, pagination, contention and actual costs before use.

## PayPal and Razorpay

The payments/paypal adapter uses the SDK PaymentAdapter contract with sandbox-first PayPal
Checkout Orders v2, a host OAuth token resolver, tenant-bound order fingerprints, durable capture
claims, verified completed capture reconciliation and bounded refund recovery. Configure
payments.provider=paypal with providers.payments set to the adapter, and supply the same
transactional Store to both. Hosted buyer approval and the trusted capture route are application
responsibilities; never accept raw card data or treat an approval as a completed capture.
Live mode is opt-in; lost provider identifiers require operator reconciliation, not blind retry.
Signed PayPal webhook processing and live acceptance are not implemented. The payments/razorpay
path re-exports the canonical SDK integration, now extended with read-only provider order and
captured-payment reconciliation. Existing verified webhook support remains; ambiguous Razorpay
refund recovery is still limited. See guides/payments-expansion.md.

## Shared adapter lifecycle

The root entry exports createAdapterRuntime for host-owned provider operations. Configure a real
health probe, timeout, concurrency limit and optional shutdown callback. Use runtime.run(signal =>
providerOperation(signal)) to bound caller wait and reject new work at capacity. A timed-out
operation retains its capacity slot until the underlying transport settles; no implicit retry is
performed. Readiness fails closed without exposing provider credentials. close() drains pending
work before invoking the host cleanup hook. Clients must cooperate with cancellation and configure
their own socket deadlines; this wrapper cannot force an injected client to stop.

## Stream consumers

createKafkaConsumerHandler accepts KafkaJS eachMessage input with autoCommit=false and a trusted
commitOffsets callback. It commits the next offset only after successful handling and heartbeat.
Use short handlers, broker-managed group lifecycle and operator-approved poison-event recovery.
createJetStreamConsumerHandler supports explicit confirmed ack, delayed nak and a required durable
dead-letter callback. Configure maxDeliver at the broker consistently, ackWait above operation
deadlines and bounded pull concurrency. Failed dead-letter persistence never acknowledges the
message. Neither handler promises exactly-once processing; use SDK idempotent mutations/outbox.
The host owns start, stop, reconnect, draining and broker credentials. Fixture tests exercise
negative acknowledgement, offset precision and poison-message failure; live broker tests remain.

PayPal receiveWebhook(ctx, rawBytes, headers) accepts a configured webhook ID and a trusted
server-resolved tenant context. It verifies the event with PayPal's verification API (never
fetches a caller-provided certificate URL directly), then independently reconciles a completed
capture against the provider order and local ledger. Other event types are ignored; refund
recovery still uses the SDK read-only reconciliation flow. See https://developer.paypal.com/api/webhooks/v1.

## Search synchronization

createOpenSearchIndexer, createElasticsearchIndexer and createAlgoliaIndexer accept a verified
worker actor, separate write authorization and trusted resolveDocument callback. They sync the
latest source record rather than trusting event payloads. Project only allowlisted scalar fields.
OpenSearch/Elasticsearch use external_gte monotonic versions and retained deletion marker documents;
query excludes markers. Never reuse a version for different content; keep tombstones until stale
jobs cannot return. Reserve saplings_deleted as internal metadata. Algolia uses a separate write
key and confirms task publication; serialize each tenant/document in a durable worker and reconcile
pending tasks before later writes. There is no cross-provider exactly-once guarantee. Deploy indexes,
source outbox and access-aware projections separately.

## Delivery receipts

notifications/receipts provides a transactional handler and normalizers for Resend, SendGrid
and Twilio. Inject the official provider signature verifier for original raw request bytes and
an account-specific trusted outbound message-to-tenant mapping. Do not resolve tenant from
callback payloads or trust normalizers as signature verifiers. Verify before parsing; pass
verified events to the handler. The ledger deduplicates event IDs, prevents older or lower-state
updates and stores only message IDs and delivery state, not recipient/body data. Map SendGrid
callback IDs to outbound IDs explicitly. Bounce/complaint suppression policies, official SDK
verification configuration and actual callback tests remain host acceptance requirements.

## Independent database contract acceptance

The reusable tests/contracts/store-contract.mjs suite checks persistence across reopen, rollback,
transaction-handle expiry, tenant isolation, pagination, audit immutability and lost-update
prevention. SQLite runs in the standard unit suite. To run MySQL/MongoDB/DynamoDB against actual
engines, prepare disposable databases and the absolute host module illustrated in
 tests/integration/adapter-stores.example.mjs, then run pnpm run test:adapters:stores with
SAPLINGS_ADAPTER_TEST_CONFIRM=disposable-databases and SAPLINGS_ADAPTER_TEST_MODULE set. The
explicit suite fails if configuration or a provider factory is missing; it never silently skips.
The module must use real clients and separate instances, and the host must clean up disposable
resources. No remote database is contacted by the default suite. Conflict failures are permitted
but lost committed updates are not. Provider driver install and actual execution remain required.

## WorkOS enterprise SSO and directory sync

The authentication/workos entry now exposes createWorkosEnterpriseSso for brokered SAML/OIDC
login, with durable single-use state, browser binding, PKCE and fixed connection/organization.
The host sets a Secure HttpOnly binding cookie, passes it to complete, and creates its own session
only after local membership resolution. Expired state cleanup, issuer configuration and real login
acceptance remain host tasks. createWorkosDirectorySync fetches a specific WorkOS-managed SCIM
user from the configured directory and atomically invokes host membership provisioning/deactivation
using a monotonic provider update timestamp. No permissions are imported from provider roles.
Use verified directory events to trigger sync and separately reconcile deletions, group mappings,
full directory snapshots and revoked sessions. This is not a standalone SCIM protocol server.
See https://workos.com/docs/sso and https://workos.com/docs/directory-sync.

Razorpay refund recovery now scans a bounded provider refund listing for the exact tenant-scoped
request marker stored in new refunds. Only one matching payment, amount and marker can settle a
reservation; old unmarked or ambiguous refunds require operator review. PayPal accepts an optional
host recoverRefundId callback for a lost receipt; the returned ID is fetched and verified against
the original amount, capture and invoice marker. Neither recovery path resubmits a refund.

## Select and operate an adapter

1. Choose a provider-specific subpath and install its optional peer SDK rather than loading all provider clients. Create the SDK client in the host application and inject it into the adapter.
2. Start with local provider fixtures, then use sandbox credentials. For object storage use tenant-scoped keys; for messaging use stable operation identifiers and reconcile ambiguous results.
3. Keep connection setup, shutdown, TLS, IAM and secrets in the application lifecycle. Do not grant a runtime database role migration privileges.
4. Verify the same contract against the actual provider, including duplicate deliveries, permission denial, transient network errors, timeouts and restart recovery. Catalog presence is not proof of live acceptance.
5. The [durable Starter provider overlay](https://github.com/snrakshith/saplings/blob/main/starter/README.md#try-local-providers-and-observability) demonstrates the local workflow.
