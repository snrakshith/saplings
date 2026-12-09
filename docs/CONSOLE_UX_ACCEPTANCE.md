# Console UX improvement: acceptance checklist

This change responds to the December 9 console feedback: cramped actions, an unwieldy catalog, repeated environment selectors and unclear onboarding.

## Scope
- One project-scoped environment preference, stored in session storage (no credentials); revalidate against global and project grants.
- Tenant onboarding, Kingsman and Harbor runtime inspection, environment platform drafts, tenant adapter governance, remote configuration, Miner, operations, SaaS operator and policy preview use the selected scope.
- Shared native configuration is still shared; environment-specific native drafts are edited in Environment platform. Comparison and promotion source selection remain explicit.
- Service credentials remain separate and must be supplied for each service connection. Missing targets must not silently fall back to another environment.
- Catalog inventory remains read-only evidence, not a claim of runtime health or release acceptance.

## Verification before merge
- Run console typecheck and build; run browser.mjs and tenant-runtime-browser.mjs using the existing repository harness.
- Desktop (1440x900 and 1024x768), narrow/mobile (390x844): inspect navigation, catalog summaries, long package names, pagination, forms, action rows, tables and empty states. Check keyboard focus and light/dark themes.
- Create two projects; choose distinct environments and switch between them, reload, and verify each selection is restored; change tenant within a project and ensure the project environment remains.
- Switch environment on each tenant tab; verify requests target the selected scope, shared/default are not treated as arbitrary runtime environments, and credentials/results are cleared.
- Verify restricted project grants and revocation; ensure no implicit service connection or runtime write.
- Verify existing draft save/export, native configuration, comparison/promotion, catalog export and setup workflows remain available.
- Check the onboarding quick-start links and catalog search before long tool workspaces.

Status: implementation proposed; browser screenshots and live service validation are required before declaring acceptance.

## Batch 2 — feature-level redesign

Implemented on the same PR:
- Tenant/project workspace Overview with saved-draft metrics, setup cards and application tool shortcuts. Onboarding remains the default to preserve existing first-time setup flow.
- Kingsman issuer/client sections and client search; Harbor route inventory and route search.
- Guardian entry in the main navigation and catalog access retained; both use the global project/tenant/environment scope. Scanner evidence metrics, severity filtering and page-local search are separate from live runtime findings.
- Teams directory, separate creation and invitation forms, selected-team summary.
- Runtime service overview, explicit target refresh and credential status (not a claim of authorization); operator subnavigation and searchable operation groups.
- Remote Config revision overview and empty state; Miner inventory metrics, report forms and chart/result spacing.

Additional acceptance:
- Navigate Overview -> identity and routing; search existing and missing entries; edit and remove saved clients/routes.
- Guardian: select staging, verify selected scope, then Shared draft and verify no runtime/evidence fallback. Verify scanner page counts and filters, redaction of secret reports and runtime authorization remain intact.
- Verify team invitations, membership and ownership operations; all previous controls remain reachable.
- Verify operator workspace, API explorer and machine credentials navigation with a configured service; verify operation search and refresh, and service disconnect on scope changes.
- Verify Remote Config publication, review, rollout and restore; Miner reports, experiments, export and cancellation.
- Check responsive visual layout and keyboard navigation for all above screens.

Batch 2 source changes and regression assertions are committed. Build, typecheck, browser execution and visual acceptance remain pending.

## Batch 3 — UX quality and verification

- Harden project environment restoration and prune revoked or invalid preferences; do not reuse a removed project's environment or show a revoked tenant.
- Synchronize Murphi theme and CSS variables, add a session-only light/dark preview for local credential sessions, improve focus visibility, reduced motion, scroll offsets, narrow layouts and loading/retry feedback.
- Fix two browser assertions observed failing on Batch 2: Harbor empty-state heading and Starter service target selection. Preserve the underlying route-removal and product-service assertions.
- Add a dedicated browser suite to the existing acceptance runner: per-project selection, lock/unlock restoration, keyboard skip link, desktop/tablet/mobile reflow, dark theme, feature navigation, catalog interaction and missing target behavior. Unit tests cover project grant ceilings and invalid stored preferences.

### Verification evidence before Batch 3

Commit `157b5769c7fd95838687e81a54c19b1ddc15e226`: GitHub typecheck, documentation build and DevSecOps passed; console acceptance failed at the two selectors above. Repository-wide formatter reported 86 files; the UX PR's 23 affected files were corrected from the CI formatter diff in isolated style commits. Unrelated baseline formatting remains outside this scope.

Batch 3 verification must use the final head commit. Do not treat prior-commit checks or added tests as evidence of a passing final build. Visual review and live service acceptance are still required.

## Sidebar and source organization follow-up

- Group developer tools, project and tenant directories, direct project tools, security/governance, SaaS operations and account actions.
- Add searchable project/tenant lists, collapsible project-tool groups, a hide/show navigation control, independent desktop sidebar scrolling, and responsive mobile navigation.
- Use one typed tenant destination registry for the sidebar and tenant tabs. Existing tab names, onboarding default, workspace scope and role-gated controls are retained.
- Move frontend application/tenant and selected backend modules to capability folders. Keep original imports as compatibility re-exports. See `console/STRUCTURE.md`.
- Extend the browser suite to assert sidebar direct navigation, current-page state, search and disclosure. Replace invalid empty native configuration fixtures with tenant creation through the normal UI: the Batch 3 acceptance run failed when an empty configuration reached the tenant workspace.
- Add a source structure regression test for all moved modules and compatibility entry points.

Verification: Batch 3 head `4d5cf7bece4431fa090f67f1bfb131be191726ad` passed typecheck, build-and-test, documentation and DevSecOps. The developer/customer browser suite passed; the new UX suite timed out at the tenant Overview button with invalid fixture configuration. The fixture is corrected in this follow-up. Final-head browser, build and visual acceptance remain required.

## Miner product analytics follow-up

Miner now supports Paths (one-hop, 30-minute, distinct-subject transitions) and Stickiness (exact active UTC-day distribution) in the existing scoped report API, in addition to trends, ordered funnels, retention, and cohort comparisons. Both new reports enforce minimum distinct-subject counts and return aggregate-only projections. The UI adds insight-type cards, date presets, run without save, saved-report search/edit, event-definition search, section navigation, aggregate charts, result-window labels and JSON export. Existing dashboard, cohort, flag, experiment and growth workflows remain available. Full analytics-platform parity is not claimed.

Acceptance: run existing Starter browser flow and Miner behavior report tests; verify paths and stickiness with retained scoped data, missing events, low-count privacy suppression, empty windows, read-only access, report saving/reopening and scope changes. Verify responsive charts and keyboard access in both themes. Final browser execution remains pending.

## Miner advanced analytics — Batch 1

Verify multi-event series, formula arithmetic (including zero denominator), allowlisted property filtering and rejected private dimensions; timed funnels with restart/repeated-step behavior and cohort comparison; first-anchor multi-step journeys; complete-day retention matrix with immature cells blank; daily/weekly lifecycle relative to observed history. Verify save/read permissions, canonical identity, tenant/project/environment scope, low-count suppression, cancellation and retained-window limits. The new builder supports all contracts, with no raw event/profile exposure. Add unit and Starter browser assertions. Final acceptance is pending execution.

## Miner Batches 2 and 3

Verify distinct analytics views, existing targeting/experiment and KPI operations, chart selection, preceding-window comparison, board composition/reordering, private/shared visibility, cross-scope access denial, revision conflicts, CSV export, scheduled-rule creation and manual evaluation. Durable worker tests cover current-grant revalidation, due occurrence fencing, privacy suppression and authorized report regeneration. External notification delivery and raw person exploration are not implemented. Final browser and deployment acceptance remain pending.

## Miner seven-gap follow-up

Check shared chart rendering and missing values, subject inspection read/privacy permission, case audit, alias resolution, cross-scope denial and public-only property projection. Check immutable snapshot history, later events not modifying captures, privacy deletion, retained-window expiry, transactional notice publication and owner grant revocation. Check host-only external recipient binding, SDK outbox/worker delivery, per-card chart/title/span and expression grammar. Run the PostgreSQL replica test and authorized staging load harness before setting a production SLO. Verify external email/webhook delivery in a configured environment. No ungoverned user directory, unrestricted SQL or raw payload export.
