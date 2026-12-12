# Closure iteration

## Implemented increments

- PostgreSQL migration 11 and repository for the runtime operation journal; async repository contract shared by HTTP routes and workers, shared admission policy. Active Podium runtime remains SQLite; full cutover requires all repositories, migration and coordinated qualification.
- GitHub App static source integration restricts read token to configured repository ID; validates pinned commit and blob integrity, dedicated public directory. Signed raw push ingestion creates approval proposals with stable body digest idempotency. No automatic approval, public webhook or default build worker. Vite/Astro builds remain pending.
- Round-robin scheduler for explicit configured scope/domain bindings. Unknown writes are not retried. Trusted reconciliation path requires independent authorization and provider observation; stale revisions are rejected in both databases.
- Opt-in CloudNativePG create driver uses existing Kubernetes runner. Host supplies namespace UID, identity, authorization and durable dispatch guard. Server dry-run and create-only behavior; read-only observation checks operator readiness. No native client connectivity, credentials, backup or recovery verification.
- Combined local qualification suite plus manual CI selection `podium_delivery`. Automatic CI triggers remain paused. No dependency was added.

## Remaining work, not closed

| Workstream | Remaining |
| --- | --- |
| 1–3 | Repository-wide path/workspace audit, legacy Flow/Altair authentication, complete coordinated PostgreSQL host integration and parity verification |
| 4–5 | Public webhook, runner host wiring, isolated framework compilation, S3 production qualification, CloudFront/Route53/ACM, verified promotion and rollback |
| 6–7 | ECS/EKS live qualification, container builds and registry/signing, native runner/store execution and OTA |
| 8–10 | Real operator bindings, networking/TLS/native connectivity, MongoDB/Valkey/Kafka, backup/restore/PITR/rotation/delete, scheduled worker host, notification delivery and cost metering |
| 11–12 | Full UX/browser regression, telemetry exporters/alerts, notification and MCP/CLI, actual security, SBOM, capacity and release qualification |

Do not interpret provider contracts as live integrations. The static output directory must be reviewed for accidental publication of private data. The configured GitHub App key and Kubernetes identity stay host-side. No deployment or qualification was executed in this development environment.

## Verification entry points

Manual Actions CI → Run workflow → branch `feat/podium-flow-altair-batches-1-2` → select `podium_delivery`. It runs the build, delivery regression and both disposable PostgreSQL contracts. No auto-trigger restored. CloudNativePG completion now requires host-supplied native connectivity verification in addition to operator readiness. Git tree inspection confirms the legacy directories are absent, but content reference audit and full workspace build are still unverified.

## Pending-task closure increment

- Shared infra renderer supports exact requested EKS CPU and memory (canonical Kubernetes quantities); live scaling and provider qualification remain pending.
- Website release timeline: SQLite triggers and PostgreSQL migration 12, bounded scoped read API and UI. No fabricated historical data or raw build stdout.
- Website integrity probe checks every stored file against the manifest; public DNS, CDN and TLS health are not checked.
- Browser API projections remove configuration values, secret references and storage prefixes. Workspace changes reset scoped child state.
- Website active-request quotas and static secret admission guard in both persistence implementations.

Added regression code and expanded PostgreSQL contract tests. No full build/tests run in connector environment. Development closure is recorded only for resource sizing and release history; public deployment health remains partial.

## Full-workstream closure iteration

Implemented independent worker/origin entry points, signed raw webhook listener, revisioned static origin release selection/rollback, offline rootless framework build executor, scoped client, provider router and CNPG resize adapter. Reused the SDK storage contract, existing S3 adapter, Kubernetes runner and durable repositories. See [host runbook](FLOW-ALTAIR-HOST-RUNBOOK.md).

Current tracker: 53 implemented, 80 partial, 47 planned of 180. Four tasks moved to implemented (independent workers, signed webhook ingestion, immutable origin promotion and atomic origin rollback); two planned tasks initiated (SDK client and dependency installation). Development closure for the origin does not imply CloudFront deployment or atomic switching across a browser's multiple asset requests. Full build/test and external provider qualification have not run. No claim of complete engineering closure.

## Planned-backlog implementation checkpoint (70% target)

AWS website provider native commands, PostgreSQL readiness/native replication probe, tracked-reference audit, production dependency SBOM generator, preview lifecycle persistence and scoped origin/API/UI are committed. The preview state migration is version 13. Three development items close (PostgreSQL readiness, preview origin and deterministic preview hostname binding); eleven planned items move to partial. Full build and live tests remain outstanding. Two exact-blob isolated audit/SBOM tests passed; see roadmap for evidence. Current tracker: 56 implemented / 89 partial / 35 planned (180 total). The 70% target is not reached: 70 additional implemented items required. Actual gaps include complete AWS orchestration, mobile/OTA, database lifecycle, notifications, dependency and identity consolidation, and test/security qualification.

## Batches 1–5 focused iteration

- Explicit framework-specific public configuration reaches the Vite/Astro runner; private credentials denied.
- Signed merged PR retirement checks the bound repository/installation/base branch and fences outstanding jobs across both stores. Unmerged closes are ignored because they can reopen; automatic reopen and garbage collection remain incomplete.
- SQLite/PostgreSQL build-stage logs, migration 14, scoped UI, lease and replay guards. Raw compiler streams still missing.
- Website routes accept either repository and await asynchronous domain mutations; full Podium PostgreSQL cutover remains incomplete.
- GitHub framework checkout verifies exact commit, blobs and bounded paths, composes with existing offline runner and preserves bound framework in signed push requests. Dotfile metadata is omitted; unsupported files fail closed. Real Podman/cache and GitHub qualification still pending.

Focused tracker: 40 implemented / 27 partial / 8 planned out of 75. Overall 58 implemented / 88 partial / 34 planned out of 180. No changes to task statuses outside Batches 1–5. Full workspace checkout blocked by DNS; no new regression or provider execution claim.
