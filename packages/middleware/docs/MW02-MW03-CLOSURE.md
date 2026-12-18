# MW02–MW03 implementation evidence

Scope: ten P0 tasks, grouped in the same PR as MW01. Implemented means code, focused test coverage and documentation are present. Full repository CI and live-provider qualification are separate merge/release gates.

| Task | Implementation | Evidence |
| --- | --- | --- |
| MW02-01 | Request context, correlation normalization, AsyncLocalStorage, SDK authoritative identity integration, SAP metadata callback | Real parallel HTTP isolation, early failure ID, host metadata callback tests; SDK integration regression added |
| MW02-02 | Injected bearer, cookie session, service, API-key verifiers; credential limits, ambiguity and provider outage handling | Real HTTP tests for each scheme, invalid/duplicate/competing credentials and provider failure |
| MW02-03 | Strict principal and reserved-tenant handling, active tenant and tenant-match policies | Reserved/inactive tenant, forged request context and cross-tenant denial |
| MW02-04 | Immutable verified claims; role, permission, scope, ownership and resource authorization | Positive/negative policy cases; cross-tenant resource and default-deny tests |
| MW02-05 | Bounded assertion/header, original target and exact bytes, Harbor verifier and atomic nonce injection | Mounted Express gateway test, real signed token tampering and replay, two independent middleware instances using shared nonce adapter |
| MW03-01 | Exact host and trusted proxy policy, client IP, header and body framing validation | HTTP host/proxy spoof and raw duplicate/framing checks |
| MW03-02 | Bounded one-pass streaming raw bytes and JSON/form adapters | Chunked oversized, malformed UTF-8/forms, unsafe keys, consumed/repeated stream cases |
| MW03-03 | Generic validated handler, safe issue mapping and explicit public field names | Declaration fixture, transformed DTO, issue redaction and invalid inputs |
| MW03-04 | Exact CORS policy, injected Security/Defender and header policy, cookie-session CSRF | Preflight + injected policy denial, session token/origin and bearer-only scenarios; SDK Defender integration regression added |
| MW03-05 | Method allowlist, Accept negotiation, response metadata and early no-store | 405/Allow, 406, Vary, weighted negotiation and no-store rejection tests |

## Verification and limitations

- The middleware TypeScript build, declaration fixture, focused lint, direct Node HTTP/Express tests, baseline MW01 tests, offline pack/clean-consumer imports and signed Harbor/nonce adapter regression tests passed locally (4 suites, 26 tests).
- The SDK integration and Defender regression live in the root foundation suite. Full SDK workspace build and root suite must be qualified in CI; the local verification snapshot does not contain all monorepo dependency sources.
- Shared nonce tests use the actual adapter contract with a deterministic atomic in-memory Redis-compatible test double, not a deployed Redis service. Production must use a real atomic shared backend. Authentication and authorization callbacks must be bound to the application's authoritative providers and tenant repository.
- The SAP metadata callback contract is verified; SAP application migration, deployment and consumer parity are MW07, not claimed here. Remaining reliability, durable ingress, telemetry and consumer rollout are MW04–MW12.
- No new mandatory runtime dependencies or lockfile changes. Error responses retain their existing envelope, but validation issue details are deliberately sanitized. Existing trusted-host guards remain; new verified guards refuse unverified request metadata.
