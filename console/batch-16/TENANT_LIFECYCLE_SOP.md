# Tenant lifecycle and Harbor runtime SOP — Batch 16

## Distinguish the three boundaries

| Boundary | Meaning | Not evidence of |
|---|---|---|
| Console tenant/platform draft | Project-scoped saved configuration and revision | Runtime activation or infrastructure |
| Logical tenant lifecycle | SDK profile, setup defaults, readiness policy, logical authorization and audit | A real cluster, database, deployed gateway or identity realm |
| Physical lifecycle | Independently authenticated, host-bound provider with actual reconciliation and evidence | A simulated fixture receipt |

Use the repository-pinned Node/pnpm versions and existing build commands. For local development only, set SAPLINGS_CONSOLE_MOCK_TENANTS=1 and SAPLINGS_CONSOLE_MOCK_HARBOR=1 before starting Console. Mock actions are available only in development/test. The Harbor fixture persists accepted configurations in the Console SQLite database. The existing tenant fixture defaults to memory unless a durable SDK store is injected; Batch 15 provides a separate durability increment. Never put secrets or live credentials into configuration drafts.

1. Create a project and tenant draft. Select development or test in Onboarding.
2. Provision the logical fixture; use a clear reason. Same managed provisioning request is replay-safe. Conflicting settings must not create another profile.
3. Suspend/reactivate with the current runtime revision. Confirm the runtime state and lifecycle audit; the draft revision is independent.
4. Offboarding: request with the exact tenant key and non-secret reason. The canonical SDK workflow freezes logical access on request. Use a different authorized operator to approve. A legal hold prevents approval and destructive steps; do not bypass it. Advance one step at a time and check receipts. Mock handlers do not actually revoke, export or purge external resources.
5. Harbor: save an environment-specific native configuration in Environment platform. Open Harbor, choose the same environment, dry-run the saved draft. Review the route inventory and exact candidate digest. Submit the review; use an independent operator to approve. Rollback requests restore a prior accepted revision only after a new independent approval. The fixture does not change live traffic; diagnostics are empty unless trusted events are supplied, never synthetic production metrics.
6. For real runtime operation, configure host-owned provider implementations, authenticate exact scope, require atomic revision/approval enforcement and record independently observed results. Do not label a draft or fixture as deployed.

## Browser OIDC upgrade
Browser SSO now requires explicit issuer and jwksUri settings alongside authorizationEndpoint, tokenEndpoint, clientId and loopback callback. The issuer must match enterprise introspection configuration. The identity provider must advertise authorization code, S256 and RS256 support and exact pinned endpoints in discovery. Existing browser sessions without verified ID-token evidence require fresh sign-in. Access-token introspection remains required, including subject matching during callback. Standalone OAuth-only PKCE consumers without OIDC pins retain their prior behavior.

## Verification
```sh
pnpm exec vitest run --config vitest.config.mts tests/console-batch-16-oidc.test.mjs tests/console-batch-16-harbor.test.mjs tests/console-batch-16-lifecycle.test.mjs tests/console-browser-auth.test.mjs tests/console-runtime-tenant.test.mjs tests/managed-tenant-runtime-integration.test.mjs
pnpm build:console
node console/test/tenant-runtime-browser.mjs
```
Full workspace dependencies and Chromium are required. No pipeline changes are part of this batch.
