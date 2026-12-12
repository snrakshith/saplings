# T04 — container deployment closure

Baseline: `8a1644c51b62fd9be978c3eaf95dec9686ba9949` (main, merged PR #131).
Scope: PFA-06-01 through PFA-06-15. Baseline: 9 Implemented, 6 Partial.
This branch deliberately does not edit shared roadmaps, package scripts, worker composition or CI while other tracks are active.

| Task | Remaining implementation | This checkpoint |
|---|---|---|
| PFA-06-07 | SSR profile with server-only configuration and readiness | Implemented in opt-in canonical ECS/EKS profile; isolated runtime profile verified; native fixture and qualification pending |
| PFA-06-08 | Node service profile and workload binding | Implemented in opt-in canonical ECS/EKS profile; isolated runtime profile verified; native fixture and qualification pending |
| PFA-06-12 | Native ECS scaling and EKS HPA with quota and observation | Opt-in EKS HPA and ECS target-tracking policy on pre-bound tagged target authored; provider and integration verification pending |
| PFA-06-13 | Durable desired selection, provider revision fence, independent routing observation, rollback | SQLite/PostgreSQL desired-selection CAS and fenced routing reconciliation authored; concrete native routing, migration registration and worker composition pending |
| PFA-06-14 | Scope-bound provider diagnostic readers; bounded sanitized code mapping | Native ECS CloudWatch and EKS pod-log readers with fixed-code projection authored; runtime host binding and tests pending |
| PFA-06-15 | Signed image to native deployment lifecycle, failures, replay, rollback and isolated evidence | Canonical SQLite journal + worker + signed image + ECS fixture authored; native routing and full workspace execution pending |

The new SQLite journal follows the existing container image journal pattern, uses the existing tenant table and is keyed by project/tenant/environment/service. It stores desired selection only; success does not imply provider traffic moved. Host authorization must resolve the exact scoped target operation and independently verify readiness. No provider is configured or enabled. PostgreSQL migration registration and native parity tests, canonical worker/route composition, durable provider dispatch and independent provider routing verification remain open. Integration owner must review the schema/migration and shared wiring; do not enable this as a second production selection store.

Focused regression command after building the workspace:
```sh
pnpm --filter @saplings/console build
node --test platforms/podium/tests/container-traffic-journal.test.mjs
```
Tests cover restart, scope isolation, stale revision, wrong previous operation, rollback selection, independent health, authorization and concurrent selection. Tests are authored; full workspace build and native cloud qualification are not claimed.
No roadmap status changes: 9/15 implemented (60%). Production qualification is separate.

## Runtime profile and EKS scaling checkpoint
Node and SSR use the existing signed immutable image, private networking and scoped provider bindings. Native ECS task and EKS pod definitions receive only deterministic server environment variables. SSR uses a 60-second startup allowance, Node 30 seconds; EKS uses a startup probe. The image must implement the server contract and remain non-root. No arbitrary runtime commands, secrets or untrusted environment variables are introduced. EKS HPA is explicitly enabled by trusted host configuration, with an independently reviewed metrics service and max-replica resource quota. Fixed-replica profiles remain the default. Dynamic observation requires a stable HPA generation, active metrics and ready endpoints at the actual bounded replica count. ECS scaling is separately opt-in. It uses a pre-provisioned, scope-tagged scalable target with exact capacity limits, refuses conflicting policies, creates only the deterministic CPU target-tracking policy under the existing fenced dispatch and independently reads it back. No target registration, resizing, role creation or policy replacement. Tests authored, not executed in the workspace. All task classifications remain Partial until review and acceptance.

## Native diagnostics checkpoint
The container host now exports a reader for the existing application deliveryDiagnostics option. ECS logging requires an explicitly configured log group, exact scoped service/task definition, running digest-bound task and native CloudWatch stream. EKS reads one deterministic running pod through namespace UID, Deployment, ReplicaSet, pod and image ownership, with pre/post identity checks. The bounded reader projects only recognized codes and timestamps from JSON application messages. Raw logs, extra fields and unrecognized messages are never exposed. These events are informational, not evidence of healthy infrastructure. Host authorization and opt-in configuration remain required; no native logs were accessed. Native reader fixtures and full build remain pending.

## Traffic selection parity and reconciliation
PostgreSQL CAS uses the same scope and previous-operation fence as SQLite and exposes a track-owned migration body for integration review. The new reconciliation function requires authoritative scoped operation resolution, current grants, fresh health, exact desired revision and provider version before dispatch; independent read-back is mandatory. A rollback uses a new desired revision and repeats these checks. The host must supply a durable serialized dispatch and concrete provider route adapter. The current fixed service deployment model does not retain separately addressable revisions automatically; that remains a prerequisite to live ECS/EKS promotion. Neither fixture evidence nor desired selection qualifies native routing.

## Regression evidence checkpoint
Authored native provider fixtures for EKS HPA and ECS target tracking including foreign target rejection, native ECS diagnostic projection, canonical signed publication → scoped operation journal → worker → native ECS command fixture, immutable image mismatch and replay prevention. Added traffic promotion/rollback/uncertainty reconciliation tests. Execute after workspace build: `node --test platforms/podium/tests/container-provider-profile.test.mjs platforms/podium/tests/container-traffic-journal.test.mjs platforms/podium/tests/container-traffic-reconcile.test.mjs`. No passing tests are claimed at this checkpoint. The current environment cannot clone GitHub (DNS resolution fails) and pnpm is absent. At this checkpoint, no development classification was changed. See latest reconciliation below. Full workspace typecheck, PostgreSQL disposable database parity, retained-release routing and integration wiring remain mandatory. Production evidence is tracked separately.

## Latest reconciliation — code-level development and isolated evidence

Node and SSR now use real native workload configuration through the existing canonical signed-image deployment composition. Their supported profiles are marked development Implemented in this track-local tracker only (PFA-06-07 and PFA-06-08). This is not a production qualification claim. The other four tasks remain Partial; no change to shared roadmap files while parallel tracks are open. **Track-local development: 11/15 (73.3%), 4 Partial, 0 Planned.** Baseline main is still 9/15 until integration owner reconciles the shared roadmap.

Node 22.16.0, isolated execution with exact-source Git blob verification, 5/5 tests passed:
- SQLite traffic journal source `3bdeb67713e8c96d872f7f2f62ea72da600ffdf8`, promotion `74e1da00d88d860353edc56ef2d0f4897a4e27a7`, reconciliation `c67c6364a8ed921028e89318f1a9ff7e026b7575`; two journal tests and one reconciliation test from exact committed test blobs `2f89689625259ded641a672812a685e199e009de` and `02c7211b61b4c865867d9075c25660094ac0acdf`.
- Runtime profile source `d3877dd54fc107073d6fecfaae6d2095a4862063`; two focused cases from test blob `6230aab651e0c27c5eb660aad3f13458d2f7bc01`. Type syntax was stripped/transformed with Node's module.stripTypeScriptTypes. No workspace typecheck is implied.
- Existing container-provider-profile suite imports the three focused suites so the existing qualification script discovers them; full native provider fixtures and canonical worker E2E remain unexecuted. No GitHub checks were reported for previous head `923b5b5`.

Remaining:
1. PFA-06-12: full ECS/EKS fixture execution and native scaling policy lifecycle/ownership review. Fixed ECS profile refuses existing scaling target when scaling host is configured; retirement is separate, not silent overwrite.
2. PFA-06-13: concrete retained-release routing adapter, serialized durable provider dispatch, PostgreSQL migration registration and disposable database tests. Current quota accounts for the maximum footprint by logical service, not simultaneous retained revisions; integrate a conservative multi-revision reservation before enabling retained deployments.
3. PFA-06-14: application host binding, EKS diagnostic ownership fixture and native read-back.
4. PFA-06-15: run the full canonical worker suite, add native retained-release promotion/rollback, database parity and qualify isolated provider lifecycle separately.

Suggested workspace command: `pnpm --filter @saplings/console build && node --test platforms/podium/tests/container-provider-profile.test.mjs`. No real provider actions were invoked.

## Development execution schedule — remaining four partial tasks

This is an ordered, dependency-based engineering plan for PR #136, not a staffing or calendar commitment. Baseline: 11/15 track-local implemented (73.3%). Close only these four tasks; preserve other tracks and the integration owner's shared-file boundary. Targets below are conditional on meeting acceptance criteria.

| Iteration | Task | Work package | Target after acceptance |
|---|---|---|---:|
| 1A | PFA-06-12 | Autoscaling: run ECS/EKS fixtures; verify capacity reservation at max replicas, provider ownership, conflicting policy, unauthorized and uncertain-write handling; define safe scaling policy retirement | 12/15 (80.0%) |
| 1B | PFA-06-14 | Runtime diagnostics: complete provider ownership and sanitized output fixtures; configure existing application diagnostics port; run positive and negative scoped reads | 13/15 (86.7%) after 1A and 1B |
| 2 | PFA-06-13 | Retained releases: model release identities and simultaneous replica budgets; compose SQLite/PostgreSQL traffic selection, native provider revision CAS, durable dispatch and verified rollback | 14/15 (93.3%) |
| 3 | PFA-06-15 | Integrated E2E: signed build → publication → request/approval → worker → native fixture → scale → diagnostics → promote/rollback; include interruption, stale revisions, cross-scope denial, replay, restart, DB parity and clean-up | 15/15 (100%) |

Iterations 1A/1B and the retained-release design in iteration 2 can run concurrently. Iteration 3 requires the other three acceptance gates. Shared quota, PostgreSQL migration registration, worker and application composition patches go through the integration owner. No real provider deployment or traffic mutation is necessary to author or run local fixture regressions. Real native qualification is a separate, approved environment gate.

### Iteration 1B — first implementation increment
- EKS diagnostics now request provider timestamps via kubectl and parse those timestamps rather than trusting an application-supplied clock. Malformed or missing provider timestamps are dropped.
- Added a fixture for scoped Deployment → ReplicaSet → Pod ownership and image digest, bounded log read, timestamp spoofing, raw-log redaction, cross-tenant denial, foreign ownership and pod replacement between read and revalidation.
- Test authored, not executed in a full workspace. PFA-06-14 remains Partial until application host composition and regression execution are complete.

### Acceptance policy
- Run workspace build/typecheck and the existing container provider suite; retain exact head SHA and results. Failed or absent checks do not constitute passing evidence.
- Reuse the existing infra renderer, runtime journal, signed image and diagnostic contracts. Do not duplicate the worker or control plane.
- Do not mark a task Implemented solely because a fixture exists or a provider port is declared.
- Track-local status stays 11/15; main roadmap status is unchanged. No live provider actions have been taken.
