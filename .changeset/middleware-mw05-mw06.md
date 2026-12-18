---
"@saplings/middleware": minor
"@saplings/sdk": minor
"@saplings/observability": patch
---

Add canonical owned idempotency reservations, durable recovery, exact-byte signed webhook policies, safe HTTP response and terminal error helpers, request lifecycle instrumentation and route template logging. Existing request logs now use declared route templates instead of raw URL paths; SDK idempotency stores support owned reservation, committed receipt reconciliation and expired completion cleanup. Observability records one HTTP span/metric set per request.
