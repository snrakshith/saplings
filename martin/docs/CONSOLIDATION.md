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

## Directory relocation

The cloud workspace formerly at `martin/sapling-cloud/` now lives directly at `martin/`. Its package names, API/SDK contracts, ports, database schema and environment-file location remain unchanged. The API and UI are direct children of the product root (`api/`, `ui/`); npm workspace entries and relative environment/test paths were adjusted for the new directory depth. The existing `martin/workflows/` and `martin/k8s-helm-starter-kit/` directories are independent and unchanged.

For existing local installations:

1. Stop the old cloud Compose services before switching checkout; do not use `down -v` (it deletes named volumes).
2. Move your ignored local `.env` from the former directory to `martin/.env` if present. Do not commit secrets or overwrite a different local environment file. Reinstall dependencies and rebuild from `martin/`.
3. The Compose file explicitly retains the former default project name `sapling-cloud`, so the default named PostgreSQL and MinIO volumes and network keep their previous project prefix. If you previously used `-p` or `COMPOSE_PROJECT_NAME`, continue using the same override. Inspect existing volume names and back up important data before starting services; this PR does not migrate or delete data.
4. From the repository root use `cd martin`, then `npm install`, `npm run build`, `npm run typecheck`, and `npm test`. Follow the existing schema setup instructions for a disposable database; do not blindly push schema changes to an existing database.

The product still uses the Sapling Cloud package and SDK names; the folder relocation is not a product rename. There are no new infrastructure provisioning capabilities.

## API and UI layout

The `apps/` wrapper is removed: former `apps/api/` is now `api/`, and former `apps/console/` is now `ui/`. The existing npm package identities remain unchanged to preserve workspace references. Run `npm run dev:ui` from `martin/`; `npm run dev:console` remains a compatibility alias. API source and compiled output resolve `martin/.env`; Drizzle and Vite resolve the same product root from their new locations. Route tests import the relocated API build. Neither the workflow project nor Helm starter kit participates in these workspace entries. Existing Docker Compose project name is unchanged.
