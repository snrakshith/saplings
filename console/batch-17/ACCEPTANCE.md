# Batch 17 engineering acceptance
Stacked on Batch 16 commit a32c70cbd237e16f62c68077bf857314daca7cf5, which itself is based on PR #61 head d766629b6a2d4105221ae9a2f1a62898cda107ec. No CI, lockfile, dependency manifest or canonical tracker changes.

| Task | Evidence | Status |
|---|---|---|
| IDP-04-015 | Nonce generated, persisted in encrypted pending record and consumed once; ID token nonce checked | Verifier regression passed; state/HTTP tests pending |
| IDP-04-016 | Per-client bounded JWKS cache, coalescing, TTL and new-kid refresh | 2 cache tests passed |
| IDP-04-017 | RS256-only, key-type validation, no header-selected key source | 5 prior verifier tests re-executed successfully |
| IDP-04-018 | ID token subject matched with introspected access token at callback and renewal | Implementation; HTTP integration pending |
| IDP-04-019 | Opt-in refresh rotation, encrypted durable state, one-time claim, logout tombstone | Tests added; provider family reuse detection required and not live verified |
| IDP-04-020 | Idle renewal with absolute lifetime cap and manual UI control | Tests added; execution pending |
| IDP-04-021 | Local revoke before optional pinned provider logout | Contract test added; live provider pending |
| IDP-04-022 | Principal epoch revocation across local sessions in same store | State tests added; execution pending |
| IDP-04-023 | Login result, local/global revoke and renewal audit with no raw tokens | Implemented; integrated audit verification pending |
| IDP-04-038 | Canonical machine account plus key service and application workspace | Tests added; execution pending |
| IDP-04-039 | Transactional scope/key rotation with exact revision and old-key revoke | Tests added; execution pending |
| IDP-04-040 | Scoped application key inventory with explicit redacted projection, expiry, bounded output | Implemented; integration pending |
| IDP-04-041 | Target verifier rejects revoked keys and invalid service-account key IDs | Tests added; execution pending |
| IDP-04-042 | Scoped MFA emergency request, independent approval, one-time redemption, revocation and fixed expiry | API implemented; tests added, execution pending |
| IDP-04-043 | Verified signed auth_time/amr fresh-MFA guard on selected enterprise sensitive routes | Implemented; integrated browser acceptance pending |

Local execution: Node v22.16.0, 7/7 passed (5 inherited OIDC verifier tests, 2 new JWKS cache tests). Tested oidc-verification.ts blob ba4505aef16985de9290cb3533f08ad735ebd4d7 matches staged GitHub source. Tests used equivalent node:test imports. Full workspace, application API, SDK integration and browser tests not executed due to GitHub DNS failure and missing pnpm/workspace dependencies. No live identity provider verified. The provider must enforce refresh-family replay revocation and support the configured logout endpoint. Global logout applies to this Console's local sessions, not other applications. Emergency access has an API and SOP, not a dedicated UI. Formal closure not claimed.

## PR #100 canonical refresh issuance follow-up

PR #100 ab2141d: canonical Kingsman already implements used-token replay family/session revocation; new issuance transaction rechecks live account/session, family revocation and expiry before persisting replacement, and disabled refresh grants reject renewal. Existing encrypted Console browser state retained. New regression submitted; integrated provider/session and external IdP replay acceptance pending.

Current batch 15 Verification pending, 0 development; no new formal acceptance. Run `tests/console-batch-15-17-identity.test.mjs` and existing browser/provider session regressions after full build.
