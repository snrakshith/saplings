# Targeted engineering closure — Batches 01, 03, 04, 05

Scope: 24 existing roadmap work packages only. Base `13d3cbbd8b991d6eedc891bdfe3511004478d64d`. All remain Partial until full acceptance; this iteration delivers targeted increments, not full closure.

| Work package | Implementation in this change | Remaining |
| --- | --- | --- |
| SIZA-01-01 / 01-02 | Validate membership provider response shape before domain authorization; add negative regression tests | Multi-organization identity, team RBAC, live realm and database/browser checks |
| SIZA-03-02 | Bounded staff and customer ticket pagination and status/priority filters; existing owner, queue, customer and tenant predicates preserved | Attachments, tags, integration acceptance |
| SIZA-04-02 | Version-fenced review rejection with transactional audit feedback and history screen | Preview links, approver revalidation, integration acceptance |
| SIZA-04-06 | Side-by-side historical/current content snapshots in editorial UI | SEO, templates, reports, field-level comparison, browser tests |
| SIZA-05-02 | Preserve prior publication snapshots in atomic revision-fenced publish; bounded history fails explicitly rather than evicting snapshots; authorized version listing; integration resolves exact recorded version | Scoped embeds, invitations, durable unbounded registry/retention policy, historical versions lost before this change cannot be recovered |
| SIZA-05-06 | Response list version filter and bounded pagination API/UI; historical question labels resolved from exact publication snapshot; indexes for scoped queries | Analytics/funnels, consent retention and acceptance |

The other work packages in these four batches remain unchanged. Existing support and CMS SDK integration retained. No changes to unrelated batches or automatic workflows.

Verification: Node v22.16.0 executed the existing identity regression test and two new membership tests against three hash-verified committed blobs (ed3fdced, fc8db585, f2aabc03): 3 passed, 0 failed. Fresh checkout unavailable (GitHub DNS resolution failed in local environment). Run `node --test server/test/workspace-membership-closure.test.mjs` from apps/siza and existing release/integration scripts in an isolated environment. PostgreSQL and MongoDB concurrency, provider configuration, builds, UI and release verification not performed. No item is marked Closed.

## Acceptance scenarios
- Malformed identity responses and disabled domains deny access; valid membership allows only authorized actions. Verify existing admin/editor/viewer payloads, including grant values, against real Business Suite /api/me.
- Staff/portal pagination and filters never return another tenant/customer ticket; verify stable ordering and changing result sets. No internal notes in portal.
- Reject an exact review revision with a comment; stale versions fail; audit insertion and status update roll back together; only current tenant can read feedback.
- Publish form v1, submit response, republish v2, resolve original v1 submission without using v2 consent settings. Ensure history is excluded from normal responses and public delivery; fail clearly at capacity; verify concurrent publish and denied cross-tenant requests. Archive remains a denial for integration lookup.
