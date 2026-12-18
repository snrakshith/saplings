# MW04 closure — request resilience and MW03 follow-up

Scope: all five MW04 P0 items, plus qualification and boundary hardening of MW03 in PR #163. Full workspace CI remains a merge gate.

| Task | Implementation and evidence |
| --- | --- |
| MW04-01 | Atomic RateLimitStore port compatible with SDK StoreRateState; bounded local MemoryRateLimitStore; four scopes, stable hashed keys, canonical client IP, Retry-After/limit headers, 429 and no-store. Real HTTP shared counter, tenant/principal/IP separation, forged forwarding and memory capacity/expiry tests. |
| MW04-02 | Reuse the actual SDK StoreRateState and adapter SQLiteStore rather than duplicating state. Two real HTTP instances concurrently share a durable SQLite database; 3/12 requests admitted, 9/12 limited, restart preserves window, closed store returns 503. Separate DB connections share committed windows; contention fails closed without retry. |
| MW04-03 | Deadline metadata and cooperative signal on request, first deadline wins, 504 or close after headers; client disconnect, success, partial raw-body cancellation and listener cleanup across 24 concurrent requests. Existing requestTimeout uses same implementation. |
| MW04-04 | Local global/per-tenant concurrency gate, bounded queue, timeout and 503/Retry-After; oldest eligible admission with originating async context. Tests exercise tenant isolation, full queue, abort, expiry, downstream failure and permit release. |
| MW04-05 | Bounded provider budgets with explicit outcome hook. Auth, gateway assertions, tenant/resource decisions, CSRF and browser policy fail closed. Rate-store outage defaults closed; explicitly public uncredentialed safe reads can opt into bypass. Tests exercise timeouts, late rejection, cancellation, malformed store response and no retries. |

## MW03 follow-up

- Preserve pre-existing MW03 regression suite. Canonicalize equivalent IPv6 and IPv4-mapped identities used at trusted ingress and in rate keys. Cancel in-progress raw body capture on request deadline, stop duplicate capture, and retain standalone 408 body timeout.
- Bound the injected browser-preflight/header callbacks; a promise resolving without next does not grant access. Bound security verifier calls, not just connection time. Do not dispatch a composed handler after deadline/response completion.
- Prior CI run 50227531615 passed format/lint and typecheck, but build-and-test stopped in the historical consolidation guard: the actual 22-workspace inventory was smaller than its hard-coded minimum of 23. Replace that stale floor with explicit required package identities and shared icons-core presence, retaining the rest of the guard.
- Prior DevSecOps run 50227531550 identified middleware fixture responses without explicit JSON MIME and an unthrottled gateway test fixture, plus UIKit export-check sanitization findings. Set explicit MIME/nosniff, employ the real route rate limiter in the loopback gateway fixture, and allowlist local UIKit export targets with realpath containment. No rules disabled, no gates bypassed. Fresh CodeQL result is required to confirm resolution.

## Verification and operational boundaries

- Locally, 42 focused Vitest tests passed across six files, including prior MW01–MW03 and signed gateway adapter regressions, new resilience cases, offline package installation, and actual pinned SDK StoreRateState / SQLiteStore leaf integration. TypeScript middleware build, declaration consumer, focused lint and formatting also checked.
- SQLite provides real durable single-host transactional evidence; it is not a distributed HA store. A production deployment must select a shared transactional backend (e.g. Mongo replica-set adapter), qualify it under load and run the SDK rate-window cleanup. No live Mongo or Redis production test is claimed.
- A request deadline and concurrency permit cover the HTTP lifecycle; background work that ignores cancellation can outlive it. Security/provider budget timeouts do not guarantee an external operation stopped or rolled back. Do not automatically retry ambiguous calls.
- The local snapshot has only the relevant dependency leaves, not the entire monorepo; actual root SDK/Defender integration tests, full workspace build/test/coverage, site and DevSecOps requalification require fresh CI. SAP application adoption remains MW07; no product rollout or release is claimed.
