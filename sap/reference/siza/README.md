# Siza — consolidated domain workspace

Siza has one frontend entry and one public backend address. Existing domain features are preserved as separate modules; the platform sidebar groups them by purpose. Existing page-level navigation and domain providers are retained. The initial consolidation was an integration refactor; planned functional expansion is tracked separately in the [universal business workspace roadmap](docs/UNIVERSAL_BUSINESS_WORKSPACE_ROADMAP.md).

The former `platforms/loki` application was relocated in its entirety to `apps/siza`. Siza is the only active application; there is no legacy runtime or compatibility alias. The original consolidation retained domain routes, ports and databases; later Batch 01 and Batch 02 changes extend the authorization and learning contracts.

## Domain map

| Group | UI route | Public API prefix | Original backend |
| --- | --- | --- | --- |
| Platform administration | /config, /dcs | /api/config, /api/dcs | Express / MongoDB |
| Content management | /cms | /api/cms | Existing CMS editor / MongoDB |
| Content management | /content-studio | /content-studio/api | Sapling CMS / PostgreSQL |
| Learning management | /lms | /lms/api | LMS / MongoDB |
| Forms and surveys | /forma, /f/:id | /typeform/api | Forma / MongoDB |
| Productivity | /task-master | /notes/api | Task Master / MongoDB |
| Document management | /vaulta | /api/dm | Vaulta / MongoDB |
| Website creation | /web-builder | /web-builder/api | Web Builder / MongoDB |
| Business operations | /business-suite | /business-suite/api | Siza Business Suite / PostgreSQL |
| Business operations — Governance (local development only) | /business-suite/governance | /business-suite/governance/consent/v1, /business-suite/governance/compliance/v1 | Siza ConsentOS and ComplianceOS / PostgreSQL |

The existing CRM and other Business Suite capabilities remain part of Siza. Business Suite now includes Governance in its own sidebar, preserving the 18 modules and SDKs in the same workspace. Neither is promoted to production maturity by this move.

## Structure

- `ui/src`: the single React application's common shell and feature modules (config, dcs, editor, content-studio, forma, lms, task-master, vaulta, web-builder, business-suite, including Governance).
- `ui/package.json`, `ui/index.html` and `ui/vite.config.ts`: the only active UI package, HTML entry and build configuration.
- Obsolete standalone UI configurations and entry points are retired, not duplicated. See [UI source consolidation](docs/UI_SOURCE_CONSOLIDATION.md) for the move and retirement inventory.
- `server/src`: public gateway, route registry and original platform backend.
- `server/domains`: relocated domain APIs with their existing dependencies, middleware, databases and assets; the CMS SDK and Docker Compose remain with CMS.
- [`docs/`](docs/README.md): centralized documentation, domain READMEs, PRDs, API collections and historical setup guides.

## Run

Use Node 22+, npm and pnpm. From `apps/siza`:

1. Configure each domain backend's own environment file in its server directory; CMS API needs `DATABASE_URL` and shared workspace identity. Copy its example from `server/domains/cms/.env.example` into `server/domains/cms/apps/api/.env` and follow the [CMS documentation](docs/domains/cms/GETTING_STARTED.md) for schema and S3 setup (historical standalone instructions; use the unified paths in the documentation index). Configure Vaulta storage and LMS auth using their original settings. Configure Web Builder using its [domain setup notes](docs/domains/web-builder/README.md), including a dedicated JWT secret. Keep MongoDB and PostgreSQL running as appropriate.
2. Run `npm run install:all` to install the frontend, platform server and API module dependencies. The consolidated UI lockfile must be generated and committed before release.
3. Run `npm run build`, then `npm start`; open http://127.0.0.1:5000. For UI development, start the backend and run `npm run dev:ui` in another terminal; open http://localhost:3000.
4. Run `npm test` for the gateway route mapping tests.

## Isolation

The backend entry starts eight existing API implementations as loopback-only child processes (ports 5101–5108), plus two opt-in development governance processes (5109–5110), with one public HTTP gateway on port 5000. This preserves incompatible Express versions, Mongoose default connections, relative Vaulta storage paths and per-domain environment variables. It is not a single-process modular monolith. The API gateway forwards streams without buffering, preserving multipart uploads, response status, and cookies. Set `SIZA_HOST` and `SIZA_PORT` for the public listener; the Vite development proxy assumes port 5000. Domain secrets can be configured in domain-local .env files or with names such as `SIZA_LMS_JWT_SECRET`, `SIZA_CMS_DATABASE_URL` and `SIZA_VAULTA_MONGODB_URI`; unscoped parent values for shared secret/DB names are intentionally not passed through.

The domain navigation uses a single React root and one Vite build, with lazy-loaded views and domain-local router basenames. One common responsive application shell owns the sidebar, header, workspace session controls and content region. Features register contextual navigation and actions into shared slots; their separate data and auth providers remain intact. Switching domains loads a new document to isolate existing global styles and state. Existing public form links remain outside the administrative sidebar. LMS, CMS, Forms and Business Suite now share workspace membership and grants. Auxiliary domain authentication remains separate.

## Release checks

Release verification requires dependency install/build/typecheck, browser regression checks for all sidebar entries and existing public form routes, database/API integration checks, and upload/download and cookie verification. Compare moved blobs against the baseline and review routing changes before merge. Historical documents retain their original content. See the [documentation index](docs/README.md) for current source locations, setup caveats and the original-to-current path inventory.

## Siza domains

See the [Siza consolidation guide](docs/domains/SIZA_CONSOLIDATION.md) for database setup, route mapping, governance security restrictions, and the complete preserved-file inventory. Business Suite requires its own DATABASE_URL and configured workspace identity; JWT_SECRET is development-only. Governance is disabled by default and must never be exposed beyond local development; verified identity is still missing.

## Batch 01 foundation

See [implementation and setup notes](docs/BATCH_01_FOUNDATION.md) for the new Business Suite identity settings, Forms access and verification gaps. Batch 01 now integrates the root SDK and shared Kingsman membership adapter; build the root workspace first. Acceptance checks remain outstanding; do not deploy as a multi-tenant production service yet.

## Batch 02 LMS

See [LMS implementation and acceptance tracker](docs/BATCH_02_LMS.md). Automatic CI, DevSecOps and Documentation Pages triggers are temporarily commented out; all jobs and manual dispatch remain. Restore and run the checks before release.

## Batches 05–10

See [Business domain implementation](docs/BATCHES_05_10_BUSINESS_DOMAINS.md) for the Forms, Ads, CRM, Pre-sales, HRMS and workforce additions and remaining gaps. Use Node 22 and build the root workspace packages first. No live advertising spend, payroll settlement or automatic workflow execution is enabled by this work.

## Batches 11 and 12

Use `/workspace/integrations` for administrator-mediated cross-domain handoffs. See [integration contracts](docs/BATCH_11_INTEGRATIONS.md) and [release readiness](docs/BATCH_12_RELEASE_READINESS.md). PR #126 contains the full consolidation and all batches; PR #125 is superseded. From `apps/siza`, run `npm run verify:release` only against a dedicated test environment after installing/building dependencies. The `healthz` and `readyz` endpoints distinguish launcher liveness from service readiness. The three automatic workflow triggers remain paused; manual dispatch is retained. 100% development coverage does not mean acceptance or release completion.
