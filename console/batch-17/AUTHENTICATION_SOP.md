# Batch 17 — Authentication and machine access SOP

This branch is intentionally stacked on Batch 16 (a32c70cbd237e16f62c68077bf857314daca7cf5), which supplies the verified OIDC token flow. Integrate Batch 16 first or merge this descendant as a single lineage; do not apply its ancestor changes twice. Do not change CI or open another PR.

## Browser authentication

Use the pinned OIDC issuer, JWKS URI, authorize and token endpoints from Batch 16. Per-client JWKS cache retains at most 100 keys for five minutes; concurrent fetches coalesce, unknown key IDs trigger at most one refresh per five seconds while cached keys are fresh. Expired cache fails closed. RS256-only verification rejects untrusted key material and incorrect subject/nonce. Use a new kid when rotating signing keys.

Browser sessions use 15-minute idle and one-hour absolute lifetimes; renewal never resets absolute lifetime or MFA timestamp. To enable refresh, configure rotateRefreshTokens=true in SAPLINGS_CONSOLE_BROWSER_AUTH and set SAPLINGS_CONSOLE_SESSION_KEY to a host-generated 32-byte hex encryption key (never commit it). Configure the identity provider to rotate refresh tokens on every use and revoke the entire token family on replay. The Console consumes each encrypted session before a refresh request and fails closed on a missing/same replacement token, unknown outcome or changed subject. The provider owns family reuse detection; Console cannot detect refresh-token replay at another client or provider. Never enable refresh with a nonrotating provider.

Use Renew browser session on demand before idle expiry. Refreshable sessions can renew after access-token expiry but before idle/absolute expiry. Local lock revokes the current session; global logout invalidates all matching local sessions for this issuer/client and database, including sessions in another process using the same database. It does not revoke other applications' sessions or all upstream refresh families. Optional endSessionEndpoint must be a trusted HTTPS endpoint on the pinned issuer origin; user can explicitly navigate after local revoke. Provider logout compatibility requires live acceptance. No token appears in its URL.

Browser sessions are invalidated by the schema change; sign in again. The provider must return verified auth_time and amr including mfa in the signed ID token. Sensitive enterprise offboarding, Harbor approval and machine-credential mutation require a browser session with MFA no older than five minutes. Fresh sign-in requests prompt=login and max_age=0; requesting these values does not prove MFA. Raw SSO bearer tokens are denied for these operations. Local trusted administrator and existing delegated managed tokens retain their prior operator policy; emergency tokens cannot execute those sensitive mutations. Configure organization policies separately for broader MFA coverage.

## Application machine credentials

Open the tenant Operations workspace, select the configured target environment, connect a target operator with machine-api:admin, and load Application machine credentials. The Starter target uses the existing Kingsman IdentityService and restricts scopes to billing:read and billing:meter for the existing machine API. The Console requires admin/operator for mutation in addition to the target permission. The SDK supports explicit scoped machine identities separately from user identities.

Create a service account with a bounded expiry of 1–90 days; securely store the one-time raw secret. Inventory contains redacted metadata only. Rotation requires the exact service-account revision, changes scopes and revokes the old key atomically. The target verifier checks the current key ID, expiry, revocation and tenant active state. Revoke the key to deny subsequent machine authentication. Existing legacy machine keys still work until expired/revoked. No credentials are written to audit or localStorage; do not paste into logs.

## Emergency access

Host config SAPLINGS_CONSOLE_EMERGENCY_APPROVERS is a JSON array of explicitly trusted enterprise operator IDs, e.g. ["sso:incident-approver"]. Both requester and approver must have explicit project and environment grants and fresh verified browser MFA. API /api/emergency-access accepts GET for redacted requests, POST JSON for:
- {"action":"request","project":"alpha","environment":"development","reason":"Incident ticket reference"}.
- {"action":"approve","id":"<request UUID>"} by a different configured operator.
- {"action":"redeem","id":"<request UUID>"} by the original requester within 15 minutes; returns a one-time operator token with one-hour expiry.
- {"action":"revoke","id":"<request UUID>"} by requester or scoped configured approver.

No self approval, global administrator elevation, shared-scope access or sensitive MFA bypass. Emergency grants only allow explicit environment-scoped operational routes. The grant record and one-time redemption are atomic; existing console audit records sanitized request/outcome, request record preserves actor/approval/expiry and grant link. Revoke when finished and review audit. A dedicated emergency UI is not included; use the authenticated same-origin browser API with X-Saplings-Console-Session: 1 and Content-Type: application/json. Do not put raw secrets in tickets.

## Tests
```sh
pnpm exec vitest run --config vitest.config.mts tests/console-batch-17-jwks.test.mjs tests/console-batch-17-session.test.mjs tests/console-batch-17-machine.test.mjs tests/console-batch-17-emergency.test.mjs tests/console-batch-16-oidc.test.mjs tests/console-browser-auth.test.mjs tests/console-browser-state.test.mjs tests/console-managed-grants.test.mjs
```
