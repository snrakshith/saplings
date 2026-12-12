# Batch 03 — Support

Status: partial implementation. Existing Business Suite ticket records remain the canonical store.

| Work package | Implemented | Remaining |
| --- | --- | --- |
| SIZA-03-01 | Staff and authenticated customer intake, tenant/customer linking, unique request key | Email and Forms intake, routing, integration tests |
| SIZA-03-02 | Ticket workspace, replies, internal notes, queues, membership, assignment and search | Attachments, tags, pagination, integration tests |
| SIZA-03-03 | Open/pending/resolved/closed lifecycle, reopen, transition checks and audit/outbox | Merge, escalation, integration tests |
| SIZA-03-04 | SDK elapsed-time SLA deadlines, response/resolution timestamps and overdue counts | Business hours, timezone, pause clocks, escalation |
| SIZA-03-05 | Customer portal with explicit account mapping, published knowledge search and CSAT | Article feedback, category navigation, invitations |
| SIZA-03-06 | Bounded report with backlog, response/resolution times and CSAT | Workload, historical trend, automation |

Support uses the SDK supportDeadline and reportingWindow primitives and the shared workspace identity, audit and outbox. The portal requires the support-portal grant and an explicit customer link. Unassigned portal tickets require privileged agent triage. Default deadlines are 24 and 72 elapsed hours, overridden by tenant priority policy.

UI: /business-suite/CareOS/CareOS/tickets and /business-suite/support-portal. The API is under /business-suite/api/support. Ticket mutations use the dedicated support workflow; generic ticket mutation routes no longer bypass it.

Verification: copied the committed dependency-free support rules and test into a local Node 22 environment. One test passed. HTTP, datastore, authorization and browser integration are not verified. All automatic workflows remain paused.

## Targeted closure iteration

See [closure evidence](CLOSURE_BATCHES_01_03_04_05.md) for SIZA-03-02 ticket pagination and filters. These are incremental changes; full acceptance remains pending and status counts are unchanged.

## Targeted closure iteration 2

See [closure evidence](CLOSURE_BATCHES_01_03_04_05.md#iteration-2--foundation-support-and-cms-only). Remaining acceptance and development stay open.

## Targeted closure iteration 3

See [closure tracker](CLOSURE_BATCHES_01_03_04_05.md#iteration-3--additional-functional-closure) for implementation increments and residual requirements. Work package acceptance remains open.

## Targeted closure iteration 4

See [closure tracker](CLOSURE_BATCHES_01_03_04_05.md#iteration-4--verification-and-residual-closure) for verified test evidence and outstanding development. Original acceptance criteria remain unchanged.

## Targeted closure iteration 5

See [closure gates and acceptance evidence](CLOSURE_BATCHES_01_03_04_05.md#iteration-5--remaining-closure-gates). The tracker distinguishes implementation from verified closure; original criteria are unchanged.
