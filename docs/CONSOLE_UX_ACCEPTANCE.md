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
