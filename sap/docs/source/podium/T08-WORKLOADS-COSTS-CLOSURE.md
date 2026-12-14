# T08 — Scheduled workloads and cost attribution

Base: `8a1644c51b62fd9be978c3eaf95dec9686ba9949` (main). Scope: PFA-10-01…15. Baseline 9 Implemented / 6 Partial / 0 Planned (60%). Target 15/15. Independent PR requested for T08; integration owner retains shared route/repository/UI/roadmap changes.

| Task | Status | Initial development / closure gate |
|---|---|---|
| PFA-10-04 | Partial | Existing worker cancellation and lease fencing; suspended schedule adapter honors abort before dispatch. Need hard provider deadlines, cancellation of actual running jobs, and noncooperative process qualification. |
| PFA-10-05 | Partial | Create-only adapter, no blind retry of foreign or uncertain state; existing runtime journal unknown outcome handling. Need durable per-run retry decisions and provider-specific classification. |
| PFA-10-10 | Partial | Existing operation history and structured diagnostics; adapter observes schedule identity only. Need native Job history, bounded sanitized log evidence and scoped read API. |
| PFA-10-11 | Partial | Suspended CronJob creation deliberately does not activate or run jobs. Need explicit approved activation/manual run/cancel operations with durable idempotency, UID and revision fencing. |
| PFA-10-13 | Partial | Reporting period and reviewed rate-card provenance added to integer cost calculation. Need verified metering collectors, persistence, rate provenance verification and dashboard composition. |
| PFA-10-15 | Partial | Add deterministic scheduler fairness/error/cancel test and fake provider drift cases. Need isolated load/chaos execution with journal recovery and measured acceptance budgets. |

## First increment
- New opt-in scheduled-job runtime driver uses existing CronJob renderer, namespace identity verifier, runtime driver contract and host dispatch fence. Creates only suspended schedules; never automatically starts jobs. A matching provider observation certifies schedule configuration, not execution.
- Existing cost attribution adds explicit half-open periods and rate-card metadata. Reject unsplit usage and rates outside validity. Source is reviewed host metadata, not cryptographic billing evidence.
- Focused fixture suite: `tests/t08-workloads-costs.test.mjs`. No new dependency or package. No live Kubernetes or billing action.
- Reuse `@saplings/infra` Kubernetes runner, `@saplings/types` scoped operation contract, existing `@saplings/observability` runtime telemetry and repository. SDK and UI integration coordinated separately.

## Verification
Run `pnpm --filter @saplings/console build`, then from `platforms/podium` run `node --test tests/t08-workloads-costs.test.mjs` and existing `test:delivery-qualification` script. Tests authored, not executed in workspace. Native qualification requires approved isolated host. No task status promotion.

## Increment 2 — native control and durable usage
- PFA-10-04/11: opt-in trusted lifecycle control for activation, deterministic manual Job creation while suspended, and manual Job suspension to request cancellation. Approved scope/operation revision, namespace UID, schedule ownership, resourceVersion JSON Patch tests, 30-second cooperative provider signal and create-only dry run. A submitted cancellation is not confirmation of stopped Pods. The host runner must enforce actual deadlines and admission/overlap policy; shared API/SDK/UI integration and native verification remain open.
- PFA-10-05: SQLite action journal, durable claim-before-write, uncertain crash replay denial, and explicit retry classification; no automatic retry of failed workloads or unknown provider writes. Reconciliation and PostgreSQL parity remain open.
- PFA-10-13: SQLite verified usage receipt ledger, exact idempotency, scoped canonical operation existence, bounded period query, reviewed rate card and explicit recorded-receipts-only coverage. Actual provider collector, PostgreSQL parity and dashboard remain open.
- PFA-10-15: authored 60-action/4-concurrency synthetic fault-injection test against the SQLite action journal, with six simulated crashes and replay checks. Not real capacity evidence.
- PFA-10-10 remains open: native structured job observation/history and bounded safe logs still needed.
- No automatic host wiring or live mutations. Full workspace build blocked by GitHub DNS resolution and missing pnpm in this environment; new fixture tests authored but not executed. All six statuses remain Partial.

## Increment 3 — job history and replay
- PFA-10-10: native, read-only Job history validates current CronJob UID and configuration, namespace identity, owned Job templates and bounded complete inventory. Returns fixed lifecycle codes (including DeadlineExceeded) and strips arbitrary provider messages. Does not read pod stdout or claim cancellation completed.
- PFA-10-05/11: action journal lookup before mutable provider preconditions makes submitted/unknown receipts replay-stable after a successful activation, trigger or cancellation request. No blind replay.
- Added focused provider history and journal regression cases. Shared route, SDK, UI and actual isolated host integration remain open. All six remain Partial; no native executions claimed.

## Increment 4 — focused lifecycle regression
Corrected native inventory command to kubectl get jobs --chunk-size=100; the result remains fail-closed on continuation or more than 100 items. Added manual trigger/cancel/activate fixture covering independent approval, cross-scope denial, UID/resourceVersion patch tests, restart replay and lost write response. All tests are authored, not run. Native cancellation completion, recurring/manual overlap admission and production host wiring still require integration. The 60-sample fault injection has not been executed.

## Increment 5 — T08 UI focus (independent development)
- Integrated a scheduled workload detail workspace into the existing Altair RuntimeOperations view. Actual scoped schedule, time zone, overlap, timeout, revision and journal are visible without any new API.
- Reused Murphi buttons, existing provider diagnostics, and Saplings charts. Three views: schedule/control, run history, usage/cost.
- Explicit opt-in local simulation only for development/test admin/operator users. Confirmation, activation, manual execution, cancellation, outcome/timeout simulation, retry gating, filters, event timeline, period-scoped synthetic cost estimates and reset. No provider or browser persistence writes. Live controls/cost truthfully unavailable rather than simulated as live.
- Added pure UI state and cost tests (t08-ui-fixture.test.mjs). UI code implemented independently; native lifecycle/API, billing/collector and browser qualification still open. No roadmap status promotion.

### UI evidence and remaining integration
- Exact Git blobs of fixture model f9c2aab6141448f2fb9901716d573d28d4317931 and regression test 65a1abab891f64c11a25a09f0a1578bb819f6439 executed locally using Node 22.16.0: 2/2 tests passed. Strict standalone TypeScript check (including noUncheckedIndexedAccess and exactOptionalPropertyTypes) passed for the fixture model. This does not typecheck the React workspace.
- Extended existing ux-browser.mjs to cover real scoped schedule detail, unavailable live cost state, simulated trigger and completion, overlap blocking, cost display, responsive widths, reset and unchanged real journal revision. Browser regression authored but not executed: GitHub DNS resolution and missing pnpm prevent workspace checkout/build.
- UI-specific implementation is delivered; live API integration remains separate. No provider data fabricated, no native workload launched. Canonical six tasks remain Partial.
