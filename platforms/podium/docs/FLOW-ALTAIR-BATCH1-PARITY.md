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


## Current Batch 1 closure checkpoint

At `2fc627e`, all six isolated tests passed on exact Git-blob-matched copies: three profile/schema/dashboard tests and three path/workspace/lock audit tests. Node 22.16.0 actual SQLite schema fixture, not a real provider. Source `mobile-project-profile.ts` 70e11be189da4fc4f404736e2021f0c69a5f4ac5; `runtime-dashboard.ts` c22feb30bd91112cedfd2c0be45984752d059453; shared operations 5c8dd536389252ea79b84b6248b102d4eebb80af; input 2ad20b7f71d3ae59e21659f9660bee73348fc22e; profile tests 3d05e3a7cef36aaf733344d700363e6a104f7872; audit 2f37daeaafa0b4f6da533e0e095d82968bf25a3c and test e5ad07d09e391b5efc7674a3b693a07a4f1d3171. Strict TypeScript checking of the actual four contract modules succeeded (barrel df5663e4b24294cadc9e946662a281840dc1ca96, Flow 2996fef3922fc53160137b8951263f3d0b618808, Altair c78539a432de7ef52b279c6888a98688a750e27d, scope fac612acb8419aef1d3fe63516c3a39115eb0e00). Package entry was mapped to the exact transpiled shared contract fixture. Full runtime-store, PostgreSQL migration 20, native route and browser integration tests are added but not executed. Local checkout continues to fail GitHub DNS and pnpm is unavailable; no workflow-dispatch capability in the connected tool. No live provider calls or automatic CI trigger changes.

| Remaining task | Required closure evidence |
| --- | --- |
| PFA-01-09 | Run repository-wide content audit and correct any obsolete references; external consumers not verified by Git tree inspection |
| PFA-01-12 | Finish Altair service/application repository metadata mapping, remaining release/rollout/log and audit dashboard parity, verify browser flows |
| PFA-01-13 | Complete corresponding canonical API behavior, including OTA update selection/asset serving and verified lifecycle paths, preserve stricter authorization |
| PFA-01-15 | Frozen root install, complete workspace build, functional parity tests and isolated PostgreSQL migration/contract execution |

Batch 1: 11/15 (73.3%), 4 partial, no planned. Overall 91/180 (50.6%) implemented, 69 partial, 20 planned. No other batch rows changed. The 100% target is not achieved; historical fixture files remain intact until parity evidence is complete. The active root dependency graph is consolidated; preserving fixture manifests is deliberate and does not assert fixture retirement. Run the existing manual `podium_delivery` qualification on the PR branch for full build, audit and PostgreSQL evidence.


## Greenfield supersession — standalone retirement

The product owner confirmed there are no downstream standalone consumers. Historical parity, duplicate API/UI/SDK entry points and migration compatibility are no longer acceptance gates. 77 historical tracked files are removed from the executable tree, with 13 original Markdown documents preserved byte-for-byte under [reference](reference/README.md). Full source and examples remain available in Git at 7a7af8a5faeee8663bc84291c96341b6439429ee. Preserve canonical product behavior and independent worker entry points. The updated audit now rejects retired paths and workspace references. Repository-wide text scanning, frozen install and full build remain unverified here; PFA-01-09 and PFA-01-15 stay Partial until those checks pass. Historical notes above record earlier checkpoints, not current architecture.


## T01 priority development iteration (PR #134)

Altair service registration now persists scoped application metadata and validates database/job service linkage. Flow has a separate opt-in signed manifest/asset origin using the canonical OTA signature verifier and SDK storage contract. The UI distinguishes requested rollout from observed distribution. Browser assertions exercise registration, proposal linkage, tenant isolation and requested rollout metadata. The existing manual delivery qualification runs these browser assertions after the build. Current origin serves selected manifests and only their signed assets; durable selection, historical asset retention, staged rollout mutation and Expo device compatibility remain open. No legacy bearer token or raw logs exposed. Full tracked text audit remains pending; the 19 inspected operational files have no retired references. Four Batch 1 rows remain Partial; no false parity claim.


## T01 canonical integration acceptance (development/mock infrastructure)

| Behavior | Canonical control-plane implementation | Deferred owning track |
| --- | --- | --- |
| Identity and team registration | Podium project/tenant/environment, Kingsman and native grants; no standalone bootstrap credentials | T02 identity qualification |
| Flow mobile profiles/release management | Scoped mobile profiles, typed request, approval, journal details/history, diagnostic projections | T05 device/store publication, T09 live logs |
| OTA staged rollout and rollback | Signed publication receipt, independent revisioned operator selection, deterministic fixture cohort, fallback/rollback, retained signed assets, read-only origin; real SQLite, SDK and UI | T05 native protocol, production selection backend/host and device tests |
| Altair services/resources/jobs | Scoped immutable service metadata, typed database/job requests, provider observation, lifecycle and direct journal lookup | T06/T07 native provisioning/credentials/lifecycle, T08 job execution/cost |
| Dashboards and audit | Authoritative journal counts/activity, diagnostics, observations, lifecycle UI and rollout selection | T09 native inventory, live logs, usage, accessible browser E2E |
| Website/container | Existing scoped release/build/deployment management and worker ports | T03/T04 native hosts and qualification |

T01 dashboard/API integration rows close at development level with external mocks, not complete historical API compatibility. Full build and external-reference audit are still separate T01 tasks. Other track statuses remain unchanged. See T01 foundation checkpoint for evidence and limitations.
