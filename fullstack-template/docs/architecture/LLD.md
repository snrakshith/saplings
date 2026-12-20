# Low-level design — module contracts

## Express pipeline
`helmet -> cors -> requestId -> pino-http -> metrics -> rate-limit -> json -> cookie-parser -> CSRF -> module routers -> problem+json error handler`.

## Authentication
`registerSchema` validates name/email/password. Passwords use bcrypt with cost 12. A unique email index prevents duplicates. The account gets a new tenant ID and the `owner` role. JWT is signed with HS256, issuer and audience, has a 30m expiry, and is stored only in an HttpOnly session cookie. The auth guard re-reads the database user for role revocation. `csrf` is a separate HMAC-signed random token in a readable Strict SameSite cookie that must match `x-csrf-token` for mutations.

## Data model
- User: unique email, name, passwordHash, tenantId, role, timestamps.
- Task: tenantId indexed, title, description, status, createdBy, timestamps.
- Audit: tenantId, actorId, action, entityType, entityId, requestId, at.

## Task list
`GET /tasks` validates limit [1,100], optional `_id` cursor and status, and sorts by `_id` descending. Reads optionally cache for 15s with tenant-scoped keys; mutations increment a tenant cache generation key to invalidate all paginated/filter variants.

## Audit and queue delivery
Task writes, audit writes and queue publication are consecutive operations, not a distributed transaction. Partial failure is possible; use MongoDB replica-set transactions and a transactional outbox for stronger delivery semantics. This sample intentionally does not claim exactly-once delivery.

## Reliability primitives
`retry()` supports exponential backoff with jitter and per-attempt deadlines through an AbortSignal; the outbound operation must honor AbortSignal. `CircuitBreaker` counts failures and blocks when open. `Bulkhead` caps concurrent async work and queue depth. These utilities are intentionally decoupled from HTTP routes until a concrete outbound integration needs them.

## React layering
- `app`: router, provider composition, error boundary, shell.
- `core`: API client, auth, flags, theme, locale, browser observability.
- `features`: authentication, dashboard, tasks, audit, settings.
- `shared`: component primitives, hooks, formatting.
- `styles`: theme variables and responsive layout.

## Security invariant
Never accept tenantId from the JSON body or query string for tenant-scoped operations. Use `req.principal.tenantId` derived from a verified session, and constrain every read/write accordingly.
