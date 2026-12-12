# Sapling Internal Cloud — Unified Control Plane

**A runnable TypeScript monorepo scaffold for all 12 cloud domains A–L, with PaaS integrations left as placeholders.** Includes React console, Express API, PostgreSQL/Drizzle, SDK, resource catalog, operation/audit records, architecture and gap documentation.

⚠️ **Scope disclosure:** A resource request is persisted but does **not** create infrastructure. The 12 domains are modeled in the console/catalog, not feature-complete. This repository is a foundation for implementation, not a production-ready cloud platform.

See [Quick Start](docs/QUICKSTART.md), [PRD](docs/PRD.md), [HLD](docs/HLD.md), [LLD](docs/LLD.md), [Capability Matrix](docs/CAPABILITY_MATRIX.md), [Security](docs/SECURITY.md) and [Gaps](docs/GAPS_IMPROVEMENTS.md).

## Layout
The cloud control plane lives directly under `martin/`. The existing `workflows/` and `k8s-helm-starter-kit/` remain independent projects.
- `apps/console`: unified React UI with 12 capability navigation sections
- `apps/api`: one Express control plane with Drizzle ORM, including IdentityOS, DocumentOS, AuditOS and GatewayOS
- `packages/sdk`: one TypeScript consumer SDK exporting both `SaplingCloudClient` and `SaplingClient`
- `packages/catalog`: typed capability catalog
- `infra`: future infrastructure execution adapters
- `docs`: detailed scope and next steps

## Quick commands
From the repository root, run `cd martin`. If upgrading an existing checkout, follow the [directory relocation notes](docs/CONSOLIDATION.md#directory-relocation) before starting Compose.

`cp .env.example .env && docker compose up -d && npm install && npm run db:push && npm run dev`
Then `npm run dev:console` in another terminal.

## Platform services
The former nested backend is now part of the main API on port 4100. See [service documentation](docs/platform-services/README.md), [getting started](docs/platform-services/GETTING_STARTED.md) and [release gaps](docs/platform-services/IMPROVEMENTS.md). Existing infrastructure endpoints retain bootstrap-token auth; service endpoints retain their JWT/API-key auth. The shared backend remains a development foundation, not a production deployment.

Run `npm run build`, `npm run typecheck` and `npm test` from this directory.
