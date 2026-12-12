# Sapling Cloud consolidation

One npm workspace, one Express listener (4100), one PostgreSQL pool/schema, one SDK package, one Compose file. The former standalone core package is removed; no compatibility package or second server is retained because this project is greenfield.

| Function | Retained implementation |
| --- | --- |
| A–L infrastructure catalog, resource requests, operations, audit | control-plane.ts; original console and cloud SDK |
| IdentityOS | identity.ts, common.ts; original JWT/session/admin behavior |
| DocumentOS | documents.ts; S3 signing, versions, ownership and retention |
| AuditOS | audit.ts; hash chain, event listing and NDJSON export |
| GatewayOS | gateway.ts; key and route registry (not a proxy) |
| Data | schema.ts; all 11 existing tables, same names and fields |
| SDK | packages/sdk exports both clients |
| Documentation | docs/platform-services retains the service PRD/HLD/LLD and gaps |

The route paths are unchanged. Infrastructure GET /v1/audit and platform /v1/audit/events and /v1/audit/export have separate authorization. The health payload includes both prior success fields. The single base URL replaces the separate service port 4000; use 4100. Service client credentials are not interchangeable with the infrastructure ADMIN_TOKEN. CORS settings remain separate. No production migrations or data transfer are performed. Existing separate development volumes are not automatically imported; retain or back them up if needed. For a fresh database, use the documented unified schema workflow.

Verification: npm install, npm run build, npm run typecheck, npm test. Smoke tests exercise unauthenticated route separation and health without external infrastructure. Authenticated database and object storage integration tests remain required before production. Existing security and provisioning gaps are not resolved by this structural change.
