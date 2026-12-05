# Batch 18 — team access and durable storage
Base d766629b6a2d4105221ae9a2f1a62898cda107ec. Scope: IDP-04-044,045,047,048,049,050 and IDP-05-009–017.
Team admin UI, scoped access review, invitation controls and one-time session rotation reuse existing routes and policies. Managed grant evidence is scoped and excludes credentials; static and SSO grant evidence is not yet exported.
SQLite migration ledger covers Batch 18 additive migration, preserves existing schema and refuses downgrade. Shared SQLite rate limit replaces process-only ingress limiter. Shared hosting validates required settings but deliberately refuses remote bind until production repository and remote ingress security are accepted. Keyring supports versioned ciphertext and explicit legacy key selection; do not discard legacy keys until old records expire.
No CI changes. Integration and tests follow in Batch 18 branch. No tracker closures.
