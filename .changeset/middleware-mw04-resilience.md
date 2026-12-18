---
"@saplings/middleware": minor
---

Implement atomic scoped HTTP rate limits using the existing SDK shared rate-state contract, bounded memory rate storage, request deadlines and cancellation, per-tenant/local admission queues, and bounded security/provider calls with fail-closed defaults. Harden trusted proxy IP normalization and body capture cancellation. The existing requestTimeout API now uses the shared deadline implementation.
