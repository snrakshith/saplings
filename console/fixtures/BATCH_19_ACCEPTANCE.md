# Batch 19 — shared-hosting hardening

Implementation submitted for IDP-05-018 through IDP-05-032; integration and current-head acceptance are outstanding. Run the focused Vitest tests `pnpm exec vitest run tests/console-batch-19.test.mjs tests/console-browser-auth.test.mjs tests/console-browser-state.test.mjs` and the Console browser identity test. No workflow changes.

Default listener remains loopback. Optional HTTPS reverse-proxy mode requires `SAPLINGS_CONSOLE_EXTERNAL_ORIGIN` (exact HTTPS origin, no trailing slash), `SAPLINGS_CONSOLE_TRUSTED_PROXIES` (JSON array of exact loopback peer addresses), enterprise/browser authentication, explicit console token and durable 32-byte session key. The trusted local reverse proxy MUST overwrite X-Forwarded-Host, X-Forwarded-Proto and X-Forwarded-For (exactly one IP), remove Forwarded and restrict access to the upstream listener. Do not enable public access before the remaining shared-hosting acceptance gates. Customer bearer authentication remains separate.

Rotate keys by stopping old-key writers, retaining the old key in `SAPLINGS_CONSOLE_PREVIOUS_SESSION_KEYS` (JSON array of at most three 64-hex keys), and restarting with the new `SAPLINGS_CONSOLE_SESSION_KEY`. The bounded worker runs on startup and every minute, rotates at most 100 records per tick transactionally, records aggregate counts and deletes at most 100 expired entries per tick. Keep previous keys until all live records decrypt with the new key; coordinate replicas before retiring keys. No external key manager or automated key generation is implied. Scope changes require a fresh login.

Readiness checks storage and configured session keys, maintenance health and draining state. Liveness returns a fixed status. HTTP header/request/socket deadlines are configured; application-specific provider cancellation and disconnected-request drain certification remain outstanding. Logs contain a server-generated correlation ID, method, status and duration only; the pre-existing local bootstrap token banner remains for local development when no explicit token is configured.

Tests added for scope, rotation and rollback, expiry, origin and proxy validation, CSRF and redaction. Full monorepo, real TLS reverse-proxy deployment, browser mutation coverage, slow-client load and replica shutdown tests have not been executed.

## Narrow local acceptance — 5 December 2026

Node 22.16.0 isolated acceptance: 12/12 passed. Exact tested source blob hashes:
- browser-state.ts: 2f0cdc32b804e1e688106916f6aa2201131af02c
- hosting-security.ts: c978f5e35dcdc003f297e66a434b9c240619e885

Reproduce: `node --experimental-strip-types --test console/fixtures/batch-19-state.test.mjs console/fixtures/batch-19-security.test.mjs`. The repository versions of the isolated tests use repository-relative import paths; the tested copies used adjacent imports. The security middleware tests use request/response doubles, not Express or a deployed proxy. SQLite tests use a minimal schema fixture and actual SQLite encryption and transactions. These tests do not certify integrated browser/HTTP behavior.

Closed (narrow local acceptance): 018, 019, 021, 025, 026, 027, 032. Verification pending: 020, 022, 023, 024, 028, 030, 031. Partial: 029. No CI workflow was inspected, rerun, or modified. No live acceptance or public-hosting release claim.
