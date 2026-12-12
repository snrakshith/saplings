# Sapling Cloud — Core Platform Services

TypeScript workspace with **IdentityOS**, **DocumentOS**, **AuditOS**, and **GatewayOS**. This is an **executable foundation**, not a finished enterprise production deployment. See `IMPROVEMENTS.md` for important incomplete capabilities and security limitations.

## Included
- Express API with JWT login, tenant-aware users, session revocation, admin RBAC
- Document metadata, version records, S3-compatible presigned upload/download URLs, soft delete and retention guard
- Append-only audit API with per-tenant hash chaining and NDJSON export
- API key issuance, hashing, revocation, scopes, allowlisted route registry (not a forwarding proxy)
- PostgreSQL/Drizzle schema, MinIO development compose, TypeScript client SDK, detailed docs

## Run
See [Getting Started](GETTING_STARTED.md). Run from the Sapling Cloud root; the shared API starts on port 4100. The existing infrastructure console is retained; a dedicated UI for these services remains future work.
