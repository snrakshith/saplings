# Batch 04 — CMS

Status: partial implementation in Content Studio; the existing CMS editor remains available.

| Work package | Implemented | Remaining |
| --- | --- | --- |
| SIZA-04-01 | Typed fields, nested components, validation, tenant-checked relations and assets | Reusable registry, reference lifecycle and integration tests |
| SIZA-04-02 | Draft/review/approve/publish/schedule/unpublish, approval-version fence, immutable content revisions and restore | Reviewer rejection/comments, preview links, scheduled approver revalidation |
| SIZA-04-03 | Locale filtering, search and pagination | Taxonomy, folders, bulk actions, locale fallback, indexed search |
| SIZA-04-04 | Tenant-prefixed signed S3 upload, size/MIME check, completion confirmation and version-aware reads | Governed storage, provider verification, quotas, variants |
| SIZA-04-05 | Published-only snapshots, paginated public delivery, no-store caching and timestamped SDK webhook signatures | Durable webhook retries and receiver verification |
| SIZA-04-06 | Calendar, revision history and restore UI | SEO metadata, templates, revision comparison, reports |

Content Studio uses SDK previewImport, reportingWindow and WebhookService, and UIkit useDebounce. Draft updates retain the previous published snapshot until explicit publication or unpublication. Scheduled publication uses the approved revision and original approver; live approver revocation checks remain outstanding. S3 must support conditional create-only PUT, signed headers and CORS; enforcement has not been verified. The storage changes are not a completed Harbor/governed-storage integration.

API prefix: /content-studio/api. Editorial endpoints include review, approve, schedule, publish and unpublish. GET /operations/calendar lists scheduled entries. POST /assets/:id/complete confirms uploaded object metadata.

Verification: copied the committed dependency-free CMS rules and test into a local Node 22 environment. One test passed. Fresh schema, concurrency, authorization, storage and browser checks remain pending. All automatic workflows remain paused.

## Targeted closure iteration

See [closure evidence](CLOSURE_BATCHES_01_03_04_05.md) for SIZA-04-02 reviewer rejection/history and SIZA-04-06 snapshot comparison. These are incremental changes; full acceptance remains pending and status counts are unchanged.

## Targeted closure iteration 2

See [closure evidence](CLOSURE_BATCHES_01_03_04_05.md#iteration-2--foundation-support-and-cms-only). Remaining acceptance and development stay open.

## Targeted closure iteration 3

See [closure tracker](CLOSURE_BATCHES_01_03_04_05.md#iteration-3--additional-functional-closure) for implementation increments and residual requirements. Work package acceptance remains open.

## Targeted closure iteration 4

See [closure tracker](CLOSURE_BATCHES_01_03_04_05.md#iteration-4--verification-and-residual-closure) for verified test evidence and outstanding development. Original acceptance criteria remain unchanged.

## Targeted closure iteration 5

See [closure gates and acceptance evidence](CLOSURE_BATCHES_01_03_04_05.md#iteration-5--remaining-closure-gates). The tracker distinguishes implementation from verified closure; original criteria are unchanged.
