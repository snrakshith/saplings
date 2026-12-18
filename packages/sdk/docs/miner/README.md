# @saplings/sdk/miner

Product analytics, feature targeting, and experiments for application-owned data.

## Server setup

Register allowed event names and property types. Pass a transactional store and derive trusted subject, consent, project, environment, and tenant context on the server. Use a server-issued anonymous ID for pre-login tracking. Derive signed-in user identity from the application session and link the visitor only after authentication.

```ts
import { createMiner } from '@saplings/sdk/miner';

const miner = createMiner({
  store,
  schemas: { 'checkout.completed': { plan: 'string' } },
  retentionDays: 90,
});

await miner.track(actor, {
  id: crypto.randomUUID(),
  name: 'checkout.completed',
  properties: { plan: 'team' },
});
```

Use InMemoryStore locally. For PostgreSQL, apply the Drizzle adapter migrations including its Miner time index. Use the existing tenant RLS role and `DrizzleStore`. Configure the application worker to call `purge` for each registered tenant, project, and environment under `miner:privacy`. Use `deleteSubject` for subject erasure. Legacy SDK analytics and flags retain their existing storage and behavior. Attribute backfilled events to a specific scope and use stable source IDs when re-ingesting.

## Browser SDK

Install the browser SDK against your own authenticated or consent-aware endpoints. It captures events only when you call it. Reuse the event ID for retries and have the server derive identities from its session and visitor cookie. The server records receipt time by default, so a later retry with the same ID retains the original recorded time. To preserve an explicit occurrence time, pass the same ISO timestamp as the fourth argument on each retry.

```ts
import { createMinerClient } from '@saplings/sdk/miner/browser';

const miner = createMinerClient();
await miner.track('checkout.completed', { plan: 'team' });
```

## Reports and experiments

Use `saveReport` and `report` for trends, breakdowns, ordered funnels, and calendar-day retention in UTC. Use `saveCohort` to describe membership from an event and an optional property match. Use report access via `miner:read` and scope all reports to the application's tenant, project and environment. Queries cap the number of events at 50,000 and support selecting narrower windows.

Define flags and experiment drafts with `miner:admin`. Set an experiment’s `flag` to gate assignments on an existing flag. Launch the experiment before asking for an assignment and record an exposure after rendering the variant. Results count one exposure and conversion per subject within a 14-day conversion window, with absolute percentage-point lift versus control. The console exposes these workflows. Replay, surveys, autocapture, and significance testing are separate release scope.

## Measure a consented experiment

1. Define event names and allowed property schemas before instrumenting UI or backend. Derive visitor, signed-in subject and tenant on the server; do not trust identity fields supplied by a browser.
2. Capture a stable event ID once and reuse it when retrying. Record exposures and conversions using the chosen experiment rules, and separate project/environment scopes.
3. Use durable storage and scheduled retention cleanup. Apply consent before collecting events, and support subject erasure. Avoid unnecessary personal information in event properties.
4. Test duplicate IDs, denied consent, invalid properties, cross-tenant queries and experiment assignment stability. Confirm reporting windows use the documented UTC semantics.

## Hands-on tutorials

- [Remote Config and experiments tutorial](https://snrakshith.github.io/saplings/guides/config-experiments/)


### Opt-in product analytics and saved dashboards

Set `productAnalytics: true` when creating Miner to register the immutable `product.signup.v1`, `product.active.v1`, and `product.activated.v1` schemas. Existing installations remain unchanged unless opted in. Product ingestion uses the existing Miner event engine, consent, retention, canonical subject aliases, tenant/project/environment collections and transactional event-ID deduplication.

```ts
const miner = createMiner({ store, schemas: {}, productAnalytics: true });
await miner.track(actor, {
  id: stableEventId,
  name: 'product.active.v1',
  at: new Date().toISOString(),
  properties: { channel: 'web' },
});
const metrics = await miner.product!.metrics(operator, { from, to });
```

Product inputs require a stable event ID and canonical UTC timestamp. The only persisted property is the channel enum (`web`, `mobile`, `api`, `unknown`). Unknown fields in properties are discarded; free-text channels are rejected. Subject identifiers should be pseudonymous. The package-level `product.ingest(actor, events)` method limits each batch to 100 events and 64 KiB and reports accepted, duplicate and sanitized indexed rejections. Each event commits independently through the canonical Miner engine. A conflicting reuse of an event ID is rejected; callers must preserve the original timestamp and ID for retries. Do not treat analytics ingestion as business-transaction evidence.

Metrics use a half-open UTC window, enforce configured retention, and return aggregate counts only. DAU/WAU/MAU count distinct subjects with product active events in the final 1/7/30 days of the selected window; completeness flags indicate truncated periods. Activation counts distinct signups and those with an activation on or after signup within the window. No signups yields a null rate. Event volume includes explicit zero-event UTC dates.

Saved dashboard definitions use private owner identity plus tenant/project/environment scope, a 50-item page limit, approved widgets (`dau`, `wau`, `mau`, `activation`, `volume`), and transactional expected revisions for updates/deletion. Writes require `miner:admin` and reads require `miner:read`. The Starter enables the product schema and exposes metrics and dashboard management via its existing authenticated `/api/services/miner` action endpoint. The Console Miner panel uses that existing host-bound transport. The existing single-event HTTP ingestion route uses canonical product validation; the batch ingestion method is a package API, not a new unauthenticated HTTP route.

Isolated acceptance uses the actual Miner engine and a transactional SQLite test store. Full Starter HTTP/Console browser acceptance and generated application instrumentation are separate follow-up tasks.

### Behavioral reports

The existing `report(actor, range, definition)` and `saveReport` operations also accept:

- `{ id: 'navigation', type: 'paths', event: 'starter.viewed' }`: immediate next event within 30 minutes of an anchor event for the same canonical subject. Each transition counts distinct subjects; groups may overlap. The top 20 transitions are returned with a truncation indicator. An anchor near the end of the observation window can have no observed successor; this is not a churn measure.
- `{ id: 'engagement', type: 'stickiness', event: 'starter.viewed' }`: distribution of the exact number of distinct UTC days a subject performed the event, with counts and fractions of participating subjects.

Both use the existing bounded, authenticated, tenant/project/environment-scoped event query and aggregate report cache. They apply the minimum distinct-subject policy to totals, buckets and complements, and never return subject identifiers or raw properties. This is not a multi-step session path or arbitrary user-profile query.

### Advanced product analytics reports

The same `report` and `saveReport` methods support the following definitions:

```ts
await miner.report(actor, range, {
  id: 'activation-ratio',
  type: 'multi-trend',
  series: [
    { event: 'product.activated.v1', measure: 'subjects' },
    { event: 'product.signup.v1', measure: 'subjects' },
  ],
  formula: 'ratio',
});
await miner.report(actor, range, {
  id: 'timed-conversion',
  type: 'funnel',
  steps: ['product.signup.v1', 'product.activated.v1'],
  withinMinutes: 1440,
});
await miner.report(actor, range, {
  id: 'onboarding-journey',
  type: 'journey',
  event: 'product.signup.v1',
  depth: 5,
  withinMinutes: 30,
});
await miner.report(actor, range, {
  id: 'signup-retention',
  type: 'retention-matrix',
  first: 'product.signup.v1',
  returning: 'product.active.v1',
  days: 14,
});
await miner.report(actor, range, {
  id: 'active-lifecycle',
  type: 'lifecycle',
  event: 'product.active.v1',
  interval: 'week',
});
```

Multi-event trends accept one to five series, each measured by event count or distinct subjects. Exactly two series can use sum, difference or ratio; division by zero returns null. Per-series filters support up to four host-approved public enum properties, AND across properties and OR across their selected values. Inventory returns only approved dimension metadata. Sum of subject counts is not a deduplicated union. Ratios are not necessarily conversion rates.

Timed funnels accept 1–129600 minutes from the first matched step, support restarted attempts, and count each subject once per reached step. Existing untimed funnels remain compatible. The same optional window can be supplied as the final argument to `compareFunnel`.

Journeys count one sequence per subject starting at their first observed anchor, depth two to five including the anchor and a total window of 1–1440 minutes. The top 30 sequences are returned. A short sequence may be right-censored rather than indicating abandonment.

Retention matrices group subjects by their first qualifying event on a complete UTC day in the report window, with D0–D30 as requested. The initial event is not counted as a return; unobserved cells are null. Lifecycle uses complete UTC days or Monday-start weeks and classifies new-to-window, returning, resurrected and dormant subjects. It cannot infer lifetime acquisition before the observation window.

Advanced reports reuse scoped, bounded queries, aggregate-only outputs, permission checks and minimum distinct-subject suppression. Matching and excluded populations are checked for public filters; this is not differential privacy. Trends, retention matrices and lifecycle exclude incomplete UTC periods, including those cut off by retention. Report definitions do not enable raw event access, arbitrary SQL or unrestricted property filtering.

### Insight boards and recurring analytics checks

The `miner.workspace` API adds private or workspace-visible insight boards composed of one to six existing saved reports. Board owners can create, reorder, change one/two-column layouts, update visibility and delete with expected revisions. Workspace readers may run shared boards but cannot edit them. Board execution is sequential under a shared report deadline.

Create a recurring subscription or threshold rule with `saveRule`, an expected revision, a saved report ID, a lookback of complete UTC days and a cadence of 1–168 hours. Alerts use the first series of an advanced multi-event trend on its latest complete UTC day. Manual checks do not alter the schedule. The durable Starter worker calls `tick` with a host authorization callback to resolve current owner grants; no operator token is persisted. Competing workers fence receipt publication by revision and next-run time. The last successful subscription period can be regenerated with `readSubscription` under current authorization and retention limits. No raw report payload or numeric alert value is stored in scheduled receipts. These are in-console status and retrieval workflows, not email or webhook delivery.

The console supports independent analytics views, aggregate event exploration, approved dimension metadata, board exports and JSON/CSV results. Individual profiles and unrestricted queries are not exposed. The existing report limits and permission model remain in effect.

### Governed inspection, shared charts and scheduled snapshots

The console uses `@saplings/charts` for common chart rendering and Murphi UI cards for boards. Boards optionally accept a `widgets` map keyed by selected report ID with a title, span (one or two columns) and chart style (line, bar or table). The existing report order and revision protections remain.

Multi-event reports also accept an `expression` such as `(A + B) / C * 100` instead of the legacy two-series formula. The grammar allows series A–E, numeric constants up to one million, parentheses and arithmetic operators; expressions are length/token/depth bounded, never evaluated as code, and run only after aggregate privacy checks. A missing denominator yields null.

`inspectSubject` requires both read and privacy permissions, an exact known subject, and a support/privacy case reference. It resolves canonical identity, projects approved public properties only, limits the window to seven days and returns at most 50 event rows per page. Every request creates a scoped audit record. This is not a searchable people directory.

Scheduled subscriptions retain immutable captures (up to ten per rule and 128 KiB per capture). `listSnapshots` and `readSubscription` enforce current permissions, ownership, retention and privacy-deletion fencing. Privacy deletion clears scoped snapshots; it is not possible to reconstruct a deleted snapshot from the history endpoint. The durable Starter worker publishes a metadata-only outbox notice in the same transaction as the occurrence receipt. The existing SDK inbox writer and durable email/webhook jobs handle delivery. External destinations are host-bound, not supplied by browsers; live provider and load acceptance remain deployment requirements.

Report admission limits each Miner process to 16 concurrent report executions and four per scope; the PostgreSQL adapter retains its own bounded-query and statement-deadline contract. This is not a distributed concurrency guarantee.
