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
