# Podium Flow / Altair — parallel engineering execution plan

Baseline integration branch: `feat/podium-flow-altair-batches-1-2` (PR #131).
Starter checkpoint: `f7350004748bd2111c2508fdf9f275c5dcf54124`. Owner roles are proposed, not assigned to named developers.
Scope: all 180 roadmap tasks, including the 16 previously Planned items. Use the canonical greenfield implementation, not standalone legacy services.

## 1. Execution model

Start all ten tracks from the same pinned integration checkpoint. Develop against stable, scoped contracts with test fixtures; no feature developer waits for a real provider or another track's implementation. Real integration and production qualification still have dependencies. The goal is independent development, not pretending dependencies do not exist.

```mermaid
flowchart TD
  B[Pin integration baseline and shared contracts]
  B --> T1[Foundation / persistence]
  B --> T2[Identity]
  B --> T3[Web / domains]
  B --> T4[Containers]
  B --> T5[Mobile / OTA]
  B --> T6[Database provisioning]
  B --> T7[Database lifecycle]
  B --> T8[Jobs / cost]
  B --> T9[UI / observability]
  B --> T10[Qualification]
  T1 --> I[Integration owner: shared wiring and contracts]
  T2 --> I
  T3 --> I
  T4 --> I
  T5 --> I
  T6 --> I
  T7 --> I
  T8 --> I
  T9 --> I
  T10 --> I
  I --> V[Full build, scope tests and isolated integration]
  V --> P[One consolidated PR 131 to main]
```

## 2. Track allocation and ownership

The ranges are inclusive; each ID belongs to exactly one track. Counts derive from the 180 canonical roadmap rows at the baseline; started tasks remain open until their acceptance gates close.

| Track | Domain | Roadmap ownership | Tasks | Implemented | Open |
|---|---|---|---:|---:|---:|
| T01 | Foundation and persistence | PFA-01-01…15, PFA-03-01…15 | 30 | 28 | 2 |
| T02 | Identity and isolation | PFA-02-01…15 | 15 | 13 | 2 |
| T03 | Static websites and domains | PFA-04-01…15, PFA-05-01…15 | 30 | 22 | 8 |
| T04 | Container deployment | PFA-06-01…15 | 15 | 9 | 6 |
| T05 | Mobile and OTA | PFA-07-01…15 | 15 | 3 | 12 |
| T06 | Database provisioning | PFA-08-01…15 | 15 | 6 | 9 |
| T07 | Database lifecycle | PFA-09-01…15 | 15 | 4 | 11 |
| T08 | Scheduled workloads and costs | PFA-10-01…15 | 15 | 9 | 6 |
| T09 | Experience and observability | PFA-11-01…15 | 15 | 8 | 7 |
| T10 | Qualification and release evidence | PFA-12-01…15 | 15 | 3 | 12 |
| Total | | | 180 | 105 | 75 |

### T01 — Foundation and persistence

- Owns: Canonical repositories, migrations and composition; shared file integration owner.
- Write boundary (relative to platforms/podium/src unless otherwise indicated): server/persistence/**; delivery repository contracts; scripts/audit; package/type exports via integration owner. Paths describe responsibilities, not unrestricted write permission; shared files below take precedence.
- Independent acceptance fixture: SQLite/PostgreSQL repository fixtures; typed SDK fake transport.
- Output: source + focused regression + acceptance evidence + task IDs; no changes to unrelated tracks.

### T02 — Identity and isolation

- Owns: Session, tenant scope, MFA and native membership enforcement.
- Write boundary (relative to platforms/podium/src unless otherwise indicated): server/middleware/**; identity/security tests. Paths describe responsibilities, not unrestricted write permission; shared files below take precedence.
- Independent acceptance fixture: Local issuer and membership fixtures; negative cross-scope tests.
- Output: source + focused regression + acceptance evidence + task IDs; no changes to unrelated tracks.

### T03 — Static websites and domains

- Owns: Website runner, artifacts, domain/preview lifecycle and backend secret mount contract.
- Write boundary (relative to platforms/podium/src unless otherwise indicated): server/flow/website-*; aws-website-*; backend-secret-injection.ts; website-specific tests. Paths describe responsibilities, not unrestricted write permission; shared files below take precedence.
- Independent acceptance fixture: Fake source/storage/DNS/build host; static secret-denial tests.
- Output: source + focused regression + acceptance evidence + task IDs; no changes to unrelated tracks.

### T04 — Container deployment

- Owns: Container, SSR, traffic promotion and runtime logs.
- Write boundary (relative to platforms/podium/src unless otherwise indicated): server/flow/container-*; ecs-container-*; eks-container-*; traffic-promotion.ts. Paths describe responsibilities, not unrestricted write permission; shared files below take precedence.
- Independent acceptance fixture: Digest-pinned container and traffic CAS fake; no live traffic.
- Output: source + focused regression + acceptance evidence + task IDs; no changes to unrelated tracks.

### T05 — Mobile and OTA

- Owns: Android/iOS build and publishing, signed OTA, rollout and rollback.
- Write boundary (relative to platforms/podium/src unless otherwise indicated): server/flow/mobile-*; ota-*; store-publication.ts. Paths describe responsibilities, not unrestricted write permission; shared files below take precedence.
- Independent acceptance fixture: Signed test artifacts; sandbox store/selection fakes.
- Output: source + focused regression + acceptance evidence + task IDs; no changes to unrelated tracks.

### T06 — Database provisioning

- Owns: Engine adapters, credentials and application bindings.
- Write boundary (relative to platforms/podium/src unless otherwise indicated): server/altair/*-provisioner.ts; provisioner-identity.ts; application-binding.ts; engine readiness. Paths describe responsibilities, not unrestricted write permission; shared files below take precedence.
- Independent acceptance fixture: Fake pinned operator, native connectivity and scoped credential receipt.
- Output: source + focused regression + acceptance evidence + task IDs; no changes to unrelated tracks.

### T07 — Database lifecycle

- Owns: Backup/restore, rotation, retention, drift, finalizers.
- Write boundary (relative to platforms/podium/src unless otherwise indicated): server/altair/lifecycle-evidence.ts; lifecycle-specific adapters and tests; postgres-resize.ts. Paths describe responsibilities, not unrestricted write permission; shared files below take precedence.
- Independent acceptance fixture: Synthetic backup/restore evidence; UID/version CAS fake.
- Output: source + focused regression + acceptance evidence + task IDs; no changes to unrelated tracks.

### T08 — Scheduled workloads and costs

- Owns: Scheduler, job history, retry and metering.
- Write boundary (relative to platforms/podium/src unless otherwise indicated): server/delivery/runtime-scheduler.ts; cost-attribution.ts; new job-specific adapters. Paths describe responsibilities, not unrestricted write permission; shared files below take precedence.
- Independent acceptance fixture: Deterministic clock, fake job execution and metering.
- Output: source + focused regression + acceptance evidence + task IDs; no changes to unrelated tracks.

### T09 — Experience and observability

- Owns: Flow/Altair UI, charts, notifications, developer tooling.
- Write boundary (relative to platforms/podium/src unless otherwise indicated): src/web/services/delivery/**; sidebar/navigation; provider-observation.ts; provider-diagnostics.ts; notification-*; CLI/MCP features. Paths describe responsibilities, not unrestricted write permission; shared files below take precedence.
- Independent acceptance fixture: SDK mock transport and provider fixtures; accessible browser scenarios.
- Output: source + focused regression + acceptance evidence + task IDs; no changes to unrelated tracks.

### T10 — Qualification and release evidence

- Owns: Evidence, sandbox/identity/backup/capacity tests and production gates.
- Write boundary (relative to platforms/podium/src unless otherwise indicated): server/delivery/qualification-evidence.ts; capacity-probe.ts; qualification harness/tests. Paths describe responsibilities, not unrestricted write permission; shared files below take precedence.
- Independent acceptance fixture: Isolated target harness; immutable evidence; fixture never qualifies live.
- Output: source + focused regression + acceptance evidence + task IDs; no changes to unrelated tracks.


T10 can run four sublanes concurrently: T10-A OIDC, T10-B sandbox, T10-C recovery, T10-D capacity. Assign all remaining batch-12 evidence tasks to the qualification owner. T09 can split UI and CLI/MCP into separate sublanes, with a single owner for shared navigation and SDK exports. T01 can split repository audit and persistence, with one integration owner.

## 3. The 16 initial development slices

Every task below has committed starter code and regression cases (qualification cases share a gate and capacity probe). These are Partial, not Implemented. The remaining column is the actual closure gate; no fixture alone certifies production. Paths refer to platforms/podium/src/server/flow, altair or delivery as appropriate.

| Task | Track | Starter source | Development started | Remaining closure |
|---|---|---|---|---|
| PFA-05-09 | T03 | backend-secret-injection.ts | Resolve server-only references into workload-local mounts; reject browser/static targets. | Wire existing container host to secret reference resolver; independently verify namespace ownership, workload identity and absence from client bundles/logs. |
| PFA-06-13 | T04 | traffic-promotion.ts | Healthy target gate, revision check and selection CAS. | Durable selection storage; EKS/ECS traffic adapter, revision/fence and rollback qualification. |
| PFA-07-04 | T05 | store-publication.ts (Play) | Android AAB identity, approval and dispatch guard. | Google Play sandbox client, durable dispatch and independent store receipt/status reconciliation. |
| PFA-07-08 | T05 | store-publication.ts (App Store) | iOS IPA identity, approval and dispatch guard. | App Store Connect sandbox client, durable dispatch and independent status reconciliation. |
| PFA-07-12 | T05 | ota-rollback.ts | Same profile/channel/platform/runtime selection, verified manifest and CAS. | Persist channel selection; integrate signed manifest/asset serving, staged rollout and rollback tests. |
| PFA-08-08 | T06 | valkey-provisioner.ts | Pinned operator selector, create-only driver, namespace and native readiness gates. | Select actual supported operator/version, implement its CRD/adapter and TLS native qualification. |
| PFA-08-12 | T06 | application-binding.ts (issue) | Scoped receipt issuance and expiry validation; no secret bytes returned. | Implement engine-specific least-privilege issuance, idempotent storage and revocation. |
| PFA-08-13 | T06 | application-binding.ts (bind) | Verified receipt and application scope with binding CAS. | Persist binding and integrate application workload secret reference; test revocation. |
| PFA-09-06 | T07 | lifecycle-evidence.ts (restore drill) | Checksum/connectivity/isolation/cleanup and RTO/RPO evidence evaluation. | Execute isolated restore from real encrypted backup, record measurements, clean up and qualify. |
| PFA-09-11 | T07 | lifecycle-evidence.ts (drift) | Fresh identity-bound desired/observed digest classification. | Reuse infra drift monitor where applicable; wire read-only engine observations and reconciliation proposals. |
| PFA-09-13 | T07 | lifecycle-evidence.ts (finalizer) | Own-finalizer release gated by retention, backups, dependencies and UID/version. | Durable cleanup adapter, resourceVersion precondition and crash/replay tests; never force foreign finalizers. |
| PFA-10-13 | T08 | cost-attribution.ts | Scoped integer micro-currency estimate with duplicate/unknown rate checks. | Verified usage collectors and billing rate provenance, persistence, period aggregation and dashboard integration. |
| PFA-12-02 | T10-A | qualification-evidence.ts (oidc) | Independent required-case gate and missing/blocked outcome handling. | Run local issuer cases then approved production-like OIDC issuer/audience/signature/nonce/membership/step-up qualification. |
| PFA-12-05 | T10-B | qualification-evidence.ts (sandbox) | Required isolation, secret absence, resource and artifact containment evidence gate. | Execute authorized isolated Linux sandbox negative tests; store reviewed evidence, never test external systems. |
| PFA-12-11 | T10-C | qualification-evidence.ts (backup) | Required encrypted backup, native restore, RTO/RPO and cleanup gate. | Use T07 fixture interface now; run actual approved isolated backup/restore after provider integration. |
| PFA-12-12 | T10-D | capacity-probe.ts; qualification-evidence.ts (capacity) | Bounded concurrent local probe, latency/error budget and completeness gate. | Run against isolated journal/worker workloads and record capacity/recovery/isolation evidence. |

Starter commits: [3326851](https://github.com/snrakshith/saplings/commit/33268516afea7fca80329722b60f7cc385f4de74), [b6e0da7](https://github.com/snrakshith/saplings/commit/b6e0da792084376f4c3b79938de794a6db329e10), [f735000](https://github.com/snrakshith/saplings/commit/f7350004748bd2111c2508fdf9f275c5dcf54124). No native provider action is enabled by these modules. Concrete durable CAS, credential and provider implementations remain necessary. Qualification starters are evidence validation, not execution of OIDC/sandbox/backup tests.

## 4. Dependency isolation contract

| Boundary | Contract owner | Consumer can start with | Real integration gate |
|---|---|---|---|
| Scope/identity | T02 | RuntimeScope + deterministic authorize/deny fixtures | Native identity and MFA tests |
| Persistence/CAS/outbox | T01 | RuntimeRepository, fake CAS with conflict tests, SQLite test db | Durable SQLite/PostgreSQL parity, idempotency and recovery |
| Secret resolution | T03 / T06 | Existing scoped secret binding, synthetic reference-only receipts | Host-owned resolver, rotation, no raw secret leakage |
| Traffic and store writes | T04 / T05 | Existing RuntimeDriver + explicit fenced port | Native provider sandbox, durable dispatch and independent observation |
| Database lifecycle | T06 / T07 | Scoped engine interfaces, immutable evidence fixtures | Native engine and backup/restore tests |
| UI/API | T09 | Existing typed SDK + mock transport and fixture observations | Canonical routes, real adapters, browser accessibility |
| Qualification | T10 | qualification-evidence.ts; isolated local probe and mocked evidence | Real evidence and independent signoff |

Contract changes are additive until integration review. No consumer defines another tenant registry, auth provider, storage engine, chart package or SDK. Reuse @saplings/types, @saplings/sdk, @saplings/infra, @saplings/observability, @saplings/murphi-ui, @saplings/charts and existing Kingsman identity where suitable. Explicit host ports are seams, not new packages. Never reuse fixture credentials in production. A fixture must be opt-in and development/test only.

## 5. File collision prevention

Track owners can add isolated modules, local tests and docs within assigned domains. The integration owner alone edits shared files after collecting typed patches:

- packages/types/src/delivery.ts and delivery/* export surfaces; packages/sdk/src/platform/delivery-client.ts and SDK index/package exports.
- platforms/podium/src/server/app.ts, routes/delivery-platform.ts, store.ts, delivery/runtime-store.ts, runtime-repository.ts, runtime-plans.ts, runtime-driver-router.ts, worker-host.ts and worker-main.ts.
- Shared PostgreSQL repository/migration registry, root package.json, pnpm-workspace.yaml, pnpm-lock.yaml, platform package.json and CI workflows.
- FLOW-ALTAIR-ROADMAP.md, FLOW-ALTAIR-CLOSURE.md and this document.

A track requiring one of these files submits a small contract/wiring patch to the integration owner, with compatibility and scope tests. The owner applies it to the integration branch; others consume the agreed interface with fixtures until the next baseline refresh. No global renames, duplicate migration numbers or simultaneous edits of shared registries. T02 owns authorization changes; integration owner coordinates application. T09 owns UI; feature tracks submit typed view contracts instead of editing shared pages.

## 6. Branch and merge SOP

1. Pin the latest accepted SHA of the integration branch and create a local branch or worktree: `git worktree add -b feat/pfa-t03-web ../pfa-t03-web <integration-sha>` (substitute the track). No new PR to main is required.
2. Implement owned modules independently and run the track's focused tests. Keep a per-track commit series with task IDs in messages. Do not publish credentials, provider receipts or raw logs.
3. Produce a change summary, test evidence and shared-wiring request. Integration owner reviews changes and cherry-picks or merges them into the existing PR branch with normal non-force updates. Never reset main or silently overwrite another track's code.
4. Integrate in small waves: shared contracts/registry first; independent track modules in any order; host composition, API wiring and UI integration next; integrated verification last. Feature work does not wait for these waves. If a conflict occurs, owner resolves shared file once, rebases affected track and reruns tests.
5. Reconcile the 180-row roadmap from accepted evidence, not number of commits. Keep PR #131 as the only final consolidation PR. Intermediate review can use branch comparisons or local reviews; do not merge directly into main.

## 7. Definition of done

Development Implemented: canonical source is wired through actual control-plane path, positive/negative tests authored and reviewed, shared package reused where applicable, no unfinished provider adapter hidden behind a stub. Development Partial: starter/interface, incomplete composition, mock-only implementation or outstanding functionality. Planned: no task-specific code or executable qualification starter. Production qualification separate: passing build/typecheck, integrated and isolated native tests, evidence with exact commit, reviewer, scope and environment. Fixture evidence cannot qualify live. Record blockers explicitly rather than marking complete.

Proposed local commands (run from a checkout with pnpm and workspace dependencies):
```sh
pnpm install --frozen-lockfile
pnpm --filter @saplings/console build
pnpm --filter @saplings/console test:delivery-parallel-start
pnpm --filter @saplings/console test:delivery-qualification
```
Run the existing scoped PostgreSQL contracts against a disposable database and browser suite via existing repository commands; no real provider dispatch without approved host binding. The starter suite has 11 test cases across three files. At the checkpoint, full workspace execution is unavailable in this environment (GitHub DNS failure and pnpm absent); authored tests are not claimed passing.

## 8. Current metrics and closure target

Before: 99 Implemented, 65 Partial, 16 Planned. After starter commits: 99 Implemented, 81 Partial, 0 Planned (55.0% implemented; 100% entered development). Next target: implement the 16 starter tasks to completion, taking implemented tasks to 115/180 (63.9%), independently of the other 65 Partial tasks. Do not claim this target achieved. Track status and verification separately. This plan does not assign staffing or promise a delivery date.


### Isolated starter verification

Node 22.16.0: 3/3 tests passed in `parallel-qualification-start.test.mjs` after type-stripping exact Git blob copies of `cost-attribution.ts` (687363cf04b834349ab3e3b6481346c5723d441e), `qualification-evidence.ts` (2cad10dee826c49f74c1369351c98743afdc7f1b) and `capacity-probe.ts` (65fb5162864f7baf7d111b38d29e43d2ce9a8eb3). Test blob 60950bbdf3ca2309e8e1aabc4b17350facfae4d9 matched as well. This is isolated cost/qualification logic and a synthetic local workload, not a workspace build, real OIDC/sandbox/backup qualification or measured production capacity. The other eight starter tests and full integration suite remain unexecuted. GitHub reported the draft PR nonmergeable at 998dae3; resolve/recheck before integration. No task status changes.


### T01 PR #134 checkpoint

Development-only SDK consolidation closure PFA-03-07; fixture infrastructure remains test-only. Historical baseline/target sections above describe PR #131, not current counts. T01 23/30 and overall 100/180 implemented; seven T01 tasks open. Native and integrated verification remains separate.


### T01 mock-backed development checkpoint (PR #134)

T01 development scope now 25/30 (Batch 1 11/15, Batch 3 14/15). Three development closures on PFA-03-03/04/07. Native PostgreSQL, full workspace, browser and provider qualification remain independent gates. Five tasks remain Partial: PFA-01-09/12/13/15 and PFA-03-15. The fixture infrastructure is opt-in test/development only and does not replace real product behavior. Overall 102/180 implemented, 78 Partial, zero Planned. Prior checkpoint counts are historical.


### T01 priority checkpoint (PR #134)

Supersedes earlier checkpoints: Batch 1 11/15; Batch 3 15/15 development (native PostgreSQL qualification still outstanding); T01 26/30, four Partial (PFA-01-09/12/13/15); global 103/180 Implemented, 77 Partial, 0 Planned. OTA serving origin and recovery regressions advanced remaining work; full build, browser, external selection/rollout and tracked-text audit remain unverified.


### T01 canonical integration checkpoint (PR #134)

T01: 28/30 development; Batch 1 13/15 and Batch 3 15/15. PFA-01-12/13 close as consolidated control-plane integration with real application logic and external mock infrastructure, as requested; native provider-specific features and qualification stay open in their assigned tracks. This is not a waiver for unfinished T05–T10 provider adapters and not a claim of complete legacy API compatibility. Only 01-09 (complete reference audit) and 01-15 (build and parity regression execution) remain Partial in T01. Global 105 Implemented, 75 Partial, 0 Planned. Previous checkpoints are historical.
