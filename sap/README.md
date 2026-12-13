# SAP — unified platform

SAP is a greenfield modular monolith. The original seven products are retained unchanged in their existing locations. Exact copies were captured in the first PR commit; the active SAP tree deliberately has no duplicate reference applications, compatibility paths, legacy proxies or child processes. Source provenance is recorded in docs/source-baseline.json. Atlas is excluded.

## Run locally

Use Node 22.13+ (Node 26 recommended to match the repository) and Docker. From sap/:

1. Run npm install --workspaces=false (standalone package; root pnpm workspace intentionally unchanged).
2. Run docker compose up -d.
3. Copy .env.example to .env and generate a strong local operator token (for example, with openssl rand -hex 32). Set SAP_OPERATOR_TOKEN.
4. Run npm run server and, in another terminal, npm run dev. Open http://127.0.0.1:5180.
5. Run npm test and npm run build. After building, npm start serves the same UI and API on port 5080.

The Mongo Compose service is local development only. Do not expose MongoDB or the single-operator preview publicly. Production requires authenticated TLS MongoDB, managed identity, tenant isolation, audit and rate limiting policies, and secret management. Never enter actual secrets or personal data into the preview.

## Runtime

One React root and sidebar, one Express process, one MongoDB database (sap by default). Native slices: Siza configuration version creation, list/latest and Pulse scoped event ingestion/list with event-ID deduplication. The other five module navigation entries accurately show pending migration, not fake dashboards. New API contracts are not drop-in compatibility with legacy applications. No old data is read or migrated. Existing package and workspace build configuration is unchanged; the standalone dependency lock and full CI qualification are pending.

Run npm run verify:baseline from a full Git checkout to verify original and historical source hashes and the SAP-only change boundary. If main is rebased, pass the new main merge-base explicitly: npm run verify:baseline -- <commit>.

See docs/MIGRATION.md for closure criteria and docs/GREENFIELD.md for the architecture rules.
