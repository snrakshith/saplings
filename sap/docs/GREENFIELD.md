# Greenfield engineering rules

## Boundary

- One application in sap/ with one React root, one Express listener and one MongoDB database.
- No imports from original applications, no compatibility routes, no legacy subprocesses, no reverse proxy to legacy application runtimes, and no duplicate **active runtime** source trees. All transferred sources now live under their final domain roots; _source subdirectories contain not-yet-adapted code and are prohibited as runtime imports. Source documents, original tests, tools and inert template payloads live under their corresponding SAP roots. No top-level ports tree remains.
- The original applications are untouched. Historical snapshots, relocated source inputs and source hashes are integration/verification inputs, not runtime dependencies.
- Existing shared libraries may be deliberately adopted by the new architecture after suitability and dependency review; never depend on old application entry points.
- All application files and changes in this PR stay under sap/. The only infrastructure exception is .github/workflows/sap-qualification.yml; existing workflows are unchanged.

## Native structure

```text
sap/
  ui/
    app/           # root shell, navigation, session and providers
    modules/       # siza, podium, harbor, kingsman, pigeon, pulse, kubera
    components/    # reusable presentation
  server/
    app/           # bootstrap, middleware, configuration
    modules/       # native routers, services, repositories per product
    db/            # shared Mongo connection and index initialization
  shared/          # shared domain contracts
  templates/       # inert Podium scaffold assets
  tests/
  docs/
```

Do not create empty modules just to claim integration. Add working routes, screens and tests together. Design a single identity/tenant model; deny by default. Use MongoDB-native schemas, explicit indexes, atomic updates, and transactions for multi-document invariants. Do not recreate SQL schemas or compatibility APIs just to match the old source.

## Verification

Run npm test for registry, source manifests, runtime source boundary and existing domain unit tests. _source is excluded from TypeScript compilation, denied by the Vite development file server, and may not be imported by active code. This is a migration guard, not an exclusion from security scanning. Promote files only after dependency, tenancy, persistence and security adaptation; update provenance and add feature tests. See [SAP-CONSOLIDATION-PROPOSAL.md](SAP-CONSOLIDATION-PROPOSAL.md) and [SAP-CONSOLIDATION-TRACKER.md](SAP-CONSOLIDATION-TRACKER.md). Run npm run verify:baseline in a full Git checkout for immutable historical tree hashes and the SAP-only committed-change boundary. The latter needs Git history for both the baseline and initial snapshot; after a rebase that discards the snapshot, retain its commit through a reachable branch/tag or fetch it before verification. Tests are static/structural guards, not a substitute for code review, dependency audits, runtime integration or production qualification.
