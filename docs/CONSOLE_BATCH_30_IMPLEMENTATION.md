# Console Batch 30 implementation evidence

Scope: IDP-11-020–026 and IDP-11-029–036. The batch assignment document is immutable; canonical checklist closure requires reproduced acceptance.

- Provider diagnostics: existing scoped adapter probe uses a revision-bound policy, bounded retry/backoff, circuit and compatible secondary for **read-only health checks only**. No automatic replay of payment, notification or other mutations. Rate-limit metadata is accepted only from trusted host probe results; missing provider quota remains unknown.
- Plugin lifecycle: two local host-installed catalog capabilities demonstrate allowlisted exact versions, independent manifest review, dependency checks, revocation and audit. No operator-supplied code, remote plugin installation or arbitrary execution.
- Search: registered adapter catalog index uses canonical SQLite FTS5 search, exact project/tenant/environment namespace, 25-document transactional chunks and a completed generation fence. Operators explicitly advance rebuilds; a failed rebuild may be restarted. Last completed generation remains readable while a replacement builds. No remote search provisioning or background worker claimed.
- Regression sources: `tests/console-batch-30-resilience.test.mjs`, `tests/console-batch-30-integration-tools.test.mjs`.
- Acceptance remains unverified until the focused tests, Console typecheck and scoped HTTP/browser behavior are exercised. No CI investigation or workflow edits.

Suggested local validation (after dependencies and workspace packages are built): `pnpm exec vitest run tests/console-batch-30-resilience.test.mjs tests/console-batch-30-integration-tools.test.mjs tests/console-adapter-governance.test.mjs tests/console-adapter-governance-api.test.mjs`; `pnpm --filter @saplings/console typecheck`.
