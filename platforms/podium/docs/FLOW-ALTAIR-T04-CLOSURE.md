# T04 — container deployment closure

Baseline: `8a1644c51b62fd9be978c3eaf95dec9686ba9949` (main, merged PR #131).
Scope: PFA-06-01 through PFA-06-15. Baseline: 9 Implemented, 6 Partial.
This branch deliberately does not edit shared roadmaps, package scripts, worker composition or CI while other tracks are active.

| Task | Remaining implementation | This checkpoint |
|---|---|---|
| PFA-06-07 | SSR profile with server-only configuration and readiness | Native task/pod runtime profile and startup readiness authored; host qualification and regression execution pending |
| PFA-06-08 | Node service profile and workload binding | Native task/pod runtime profile authored; host qualification and regression execution pending |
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
Authored native provider fixtures for EKS HPA and ECS target tracking including foreign target rejection, native ECS diagnostic projection, canonical signed publication → scoped operation journal → worker → native ECS command fixture, immutable image mismatch and replay prevention. Added traffic promotion/rollback/uncertainty reconciliation tests. Execute after workspace build: `node --test platforms/podium/tests/container-provider-profile.test.mjs platforms/podium/tests/container-traffic-journal.test.mjs platforms/podium/tests/container-traffic-reconcile.test.mjs`. No passing tests are claimed at this checkpoint. The current environment cannot clone GitHub (DNS resolution fails) and pnpm is absent. Development coverage remains 9/15, with all six partial tasks advanced but not accepted. Full workspace typecheck, PostgreSQL disposable database parity, retained-release routing and integration wiring remain mandatory. Production evidence is tracked separately.
