# SAP — unified platform

SAP is a greenfield modular monolith. The original seven products are retained unchanged in their existing locations. Exact copies were captured in the first PR commit; the active SAP tree deliberately has no duplicate reference applications, compatibility paths, legacy proxies or child processes. Source provenance is recorded in docs/source-baseline.json. Atlas is excluded.

## Run locally

Use Node 22.13+ (Node 26 recommended to match the repository) and Docker. From sap/:

1. Run npm ci --ignore-scripts --workspaces=false (standalone package; root pnpm workspace intentionally unchanged).
2. Run docker compose up -d --wait.
3. Copy .env.example to .env. Set SAP_BOOTSTRAP_EMAIL, SAP_BOOTSTRAP_TENANT and a unique strong SAP_BOOTSTRAP_PASSWORD. The first startup creates the local tenant owner; subsequent startups do not overwrite credentials.
4. Run npm run server and, in another terminal, npm run dev. Open http://127.0.0.1:5180.
5. Run npm run check (typecheck, unit/HTTP tests and build). After building, npm start serves the same UI and API on port 5080.

SAP's locked TypeScript compiler builds the shared middleware source via `npm run build:middleware` before server, typecheck, test and browser scripts. Run from the full repository checkout (not a detached copy of sap/). The generated JS/declarations are ignored Git build output; no workspace dependency, second middleware source copy, or lockfile mutation is needed. The preview ingress accepts loopback Host values at the actual bound socket port; Vite rewrites the proxy Host to that backend address. Its rate state remains local-only, not a distributed production admission policy.

Run npm run test:mongo with SAP_TEST_MONGO_URI pointing to a disposable MongoDB instance. The integration suite creates and drops its own randomly named database. Run npx playwright install chromium followed by npm run test:browser for browser coverage (mocked API). The Mongo Compose service is local development only. Do not expose MongoDB or the single-operator preview publicly. The server refuses non-loopback hosts and production mode until external identity and deployment controls are qualified. Production requires authenticated TLS MongoDB, managed identity, tenant isolation, audit and rate limiting policies, and secret management. Never enter actual secrets or personal data into the preview.

## Runtime

One React root and sidebar, one Express process, one MongoDB database (sap by default). Native slices: Siza configuration version creation, list/latest and Pulse scoped event ingestion/list with event-ID deduplication. Siza now also includes nine initial feature workflows. All seven product navigation entries have native screens; Podium template catalog, Harbor projects, Kingsman shared identity administration, Pigeon templates, Pulse flags and Kubera products are initial slices, not full original parity. New API contracts are not drop-in compatibility with legacy applications. No old data is read or migrated. Existing package and workspace build configuration is unchanged. The standalone SAP Qualification workflow provisions MongoDB, installs locked dependencies, runs typecheck, unit/HTTP, build, Mongo integration and Chromium browser tests, audits dependencies and requires a committed lockfile. The generated lockfile is committed; qualification requires it and does not resolve new dependency versions in CI.

Run npm run verify:baseline from a full Git checkout to verify original and historical source hashes and the SAP-only change boundary. If main is rebased, pass the new main merge-base explicitly: npm run verify:baseline -- <commit>.

See [the consolidation proposal](docs/SAP-CONSOLIDATION-PROPOSAL.md) and [progress tracker](docs/SAP-CONSOLIDATION-TRACKER.md) for current work; docs/MIGRATION.md retains the historical closure record and docs/GREENFIELD.md defines architecture rules.

## Native application structure

TypeScript React application in ui/app, ui/components and ui/modules; TypeScript Express composition in server/app, Mongo connection and repository contracts in server/db, and all seven native product routers and repositories in server/modules. Shared contracts and request validators live in shared/. Node runs the server using its type-stripping support. No duplicate active legacy applications or processes. All 1,550 imported source records are mapped into canonical product folders and associated docs/tests/templates; non-adapted inputs remain under _source and are not built or imported. The temporary ports directory is removed.

Local sign-in uses tenant, email and password. Workspace settings administer members and roles. Sessions expire after eight hours and are revoked on logout, password change or membership changes. Users can list and revoke their own sessions. Account invitations and administrator-assisted recovery use short-lived single-use codes; distribute them privately, never in logs. Provision or resume a tenant with npm run tenant:admin -- provision or resume using explicit environment values. MongoDB must be a replica set for atomic audit/outbox. Optional OIDC is configured by SAP_OIDC_ISSUER, SAP_OIDC_CLIENT_ID, SAP_OIDC_CLIENT_SECRET and SAP_OIDC_REDIRECT_URI. Register the exact callback URL at the trusted HTTPS provider. Owner/admin explicitly links the provider subject to an existing member (no automatic email linking); the link revokes prior sessions. Live provider qualification and production readiness remain pending. The new tenant collections intentionally do not import previous preview records.

Siza includes native public publications, LMS assessment and certificate workflows, Vaulta file/folder management and 105 Business Suite resource definitions. Business Suite editors/viewers need explicit capability grants; HR-sensitive resources need HR-private as well. Vaulta files are capped at 128 KiB in this local implementation. No public production deployment or external financial transaction is enabled.
