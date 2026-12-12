# Batch 1 — consolidated management and functional parity

## Canonical ownership

Active application and worker code lives in `platforms/podium/src`; public delivery input, normalized operation, release, and health contracts live in `@saplings/types/delivery`; authenticated transports use `@saplings/sdk/delivery`. The runtime operation store remains authoritative for proposals, independent approval, revisions, dispatch and observation. The root pnpm workspace and frozen lock own all active dependencies. The original 12 fixture package manifests and their nested workspace definitions are preserved and explicitly excluded from the root graph until full behavior parity; their separate installations are local test inputs, not an alternate production dependency graph.

## Legacy-to-canonical behavior inventory

| Original operation / dashboard | Canonical replacement | Remaining qualification or gap |
| --- | --- | --- |
| Flow bootstrap, API keys | Kingsman session, native grants, Podium project registry | Intentionally not compatible with standalone bootstrap credentials |
| Flow list/create projects | Canonical project/tenant management | Mobile-specific application ID and repository profile metadata not fully migrated |
| Flow list/create releases | Scoped runtime Flow list and request, structured mobile form | Native runner/store host qualification |
| Flow release detail | Direct scoped runtime GET by UUID; operation history | Raw standalone release log parity incomplete |
| Flow OTA rollout | Proposal rollout percentage, signed OTA adapter | Existing update mutation / staged rollout parity incomplete |
| Flow public updates/assets | Separate signed OTA publication profile | Public selection/asset origin and end-to-end compatibility pending |
| Altair list/create teams | Canonical Podium organization/team management | Legacy team slug mapping not fully qualified |
| Altair list/create services | Canonical project/tenant/environment and application registry | Per-service repository binding metadata not fully migrated |
| Altair list/create resources | Scoped Altair inventory/request and structured engine/tier form | Concrete Valkey/Kafka provider and live qualification pending |
| Altair get resource/operation | Direct scoped operation lookup and history | Actual resource inventory separate from journal |
| Altair delete resource | Scoped delete proposal, independent approval and retention policy | Native deletion/finalizer implementation remains open |
| Altair list/create jobs | Scoped scheduled-job proposals and structured cron form | Native scheduled execution pending; unrestricted command and Allow overlap intentionally excluded |
| Altair usage summary | Full scoped operation status counts | Resource/job counts and cost metering parity pending |
| Altair audit | Canonical runtime history and Podium audit | Consolidated cross-operation audit UI parity pending |
| Legacy health endpoints | Podium HTTP/service health and separate worker qualification | Full browser/build/provider qualification pending |

Do not expose the old APIs, accept their bearer tokens, or proxy their unscoped queries. These are mappings to the active control plane, not proof of identical historical runtime behavior. The legacy UI/API/SDK source remains intact.

## Verification

Run from the root with Node and the pinned pnpm:

```sh
pnpm install --frozen-lockfile
pnpm run verify:podium-delivery-parity
```

The existing manual CI input `podium_delivery` now additionally runs the tracked path and workspace audit itself (not only unit fixtures). It continues to run the full build, delivery tests and disposable PostgreSQL contract. No automatic CI triggers changed. Before retiring fixtures, qualify browser flows and independently executable workers; explicitly reconcile each outstanding behavior above. The audit detects retired paths, readable text references, active legacy imports, root lock importers and canonical workspace dependencies; external consumer repos and historical links are outside its evidence. A nonzero audit exit must be investigated rather than suppressed.

## Evidence and closure

At commit `463cd69`, complete recursive Git tree inspection returned 7,870 tracked blobs, no retired root paths, and 38 Flow / 39 Altair preserved fixture blobs. This does not certify all text references. Full Git checkout is currently blocked by DNS and pnpm is unavailable. Dependency/fixture retirement, full dashboard/API parity and build regression must stay open until evidence supports closure.


The active contract layout is now organized by owning domain within `packages/types/src/delivery/`, re-exported by the stable `delivery.ts` entry point. This closes the contract organization task without falsely asserting that historical profile metadata or all legacy behaviors have migrated. Those gaps remain in the API and dashboard parity work.


### Batch 1 — exact-blob contract validation

Local strict TypeScript checking (`tsc --strict --noEmit --target ES2022 --module NodeNext --moduleResolution NodeNext`) succeeded for the four exact Git-blob-matched contract modules at `2b94e7c`: barrel `5d7880fc52f81d3f873bfcb94861e63982467f1c`, Flow `44840b94925c5077d1291eb9cf2984c457ff2d95`, Altair `c78539a432de7ef52b279c6888a98688a750e27d`, scope `fac612acb8419aef1d3fe63516c3a39115eb0e00`. The two earlier audit tests passed. The new domain API/SDK regression and route/browser tests are added but not executed; full workspace install/build remains blocked by GitHub DNS resolution and unavailable pnpm. The five partial Batch 1 tasks remain PFA-01-09, 01-10, 01-12, 01-13 and 01-15. No other batch changed. Current total 90/180 (50.0%) implemented; 70 partial, 20 planned. No live resources or automatic CI triggers changed; the existing manually selected qualification job now invokes the actual workspace/path audit.


### Batch 1 — consolidated dashboard and mobile identity metadata

Added a scoped Flow/Altair overview and bounded recent activity API, shared typed SDK, and UI consuming the authoritative runtime journal. SQLite reads counts and events in one transaction; PostgreSQL uses a single snapshot statement. Cross-operation activity includes only operation ID, kind/name, revision, status, actor and timestamp, not plan secrets or provider responses. Counts cover all scoped journal records, not live resource inventory or cost. Mobile release contracts/forms now preserve optional validated Android application and iOS bundle identifiers on immutable request plans; host must independently verify native artifact identity. This advances PFA-01-12/13; standalone mobile project profile creation/update, service metadata, actual rollout/asset parity, fixture retirement and full verification remain incomplete. Tests added for SQLite dashboard aggregation, scope, redaction, mobile ID validation, native route permission and PostgreSQL contract. No status changes until qualification evidence. Batch 1 remains 10/15.


### Batch 1 — canonical mobile project management

Added create/list immutable mobile profiles scoped to canonical project, tenant and environment, with repository, framework and optional native application identifiers. Both persistence paths support the profile repository; PostgreSQL migration 20 adds its table. The UI and SDK use scoped Podium identity, and release admission checks an explicitly selected profile's exact identity under the same transaction. Ad hoc release proposals remain supported. Profile limit 100 per scope; identical create is idempotent, conflicting binding rejected. Original fixture source unchanged. Added pure validation/schema tests, SQLite transaction integration and PostgreSQL/role contract tests. Mobile build signing and store publication must still independently verify native identity; this is metadata management, not provider qualification. PFA-01-12/13 advanced, but remain Partial pending the remaining Altair service/rollout/asset/API and dashboard parity gaps. Batch 1 remains 10/15; no other rows changed.


### Batch 1 — active root dependency ownership

PFA-01-10 is implemented for the active application dependency graph: Podium and shared packages use the pinned root pnpm workspace and single root lock; the audit now checks every direct dependency/devDependency/optionalDependency specifier, resolution, workspace link target and stale importer entry. Connector inspection of the actual lock `9338782ba4df31f57b745559daa8edd4c93a3b1d` at `1d9fc26` found all 28 manifest entries matched and all 18 workspace links pointed to tracked package manifests, with no Flow/Altair fixture importers. The 77 historical fixture blobs (including manifests) remain explicitly excluded and separately reproducible for parity comparison; they are not active dependency graphs. Retirement of these historical fixture manifests remains contingent on PFA-01-12/13/15, not required to change the active root graph. This scope decision preserves historical functionality rather than deleting unverified inputs. Frozen installation and full build remain PFA-01-15 verification obligations.

PFA-01-10 development closure moves Batch 1 to 11/15 (73.3%), 4 partial, 0 planned. Remaining PFA-01-09, 01-12, 01-13 and 01-15. Overall 91/180 implemented (50.6%), 69 partial, 20 planned. Other batch rows unchanged. Three new isolated mobile-profile/schema/dashboard tests and two prior audit tests passed on exact Git blobs at `1d9fc26`; strict TypeScript checking of the four shared contract modules passed. This does not validate the full repository, PostgreSQL migration execution, browser/UI, route integration or provider qualification.
