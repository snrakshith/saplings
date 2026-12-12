# T04 — container deployment closure

Baseline: `8a1644c51b62fd9be978c3eaf95dec9686ba9949` (main, merged PR #131).
Scope: PFA-06-01 through PFA-06-15. Baseline: 9 Implemented, 6 Partial.
This branch deliberately does not edit shared roadmaps, package scripts, worker composition or CI while other tracks are active.

| Task | Remaining implementation | This checkpoint |
|---|---|---|
| PFA-06-07 | SSR profile with server-only configuration and readiness | Open |
| PFA-06-08 | Node service profile and workload binding | Open |
| PFA-06-12 | Native ECS scaling and EKS HPA with quota and observation | Open |
| PFA-06-13 | Durable desired selection, provider revision fence, independent routing observation, rollback | SQLite desired-selection CAS and promotion composition authored; still Partial |
| PFA-06-14 | Scope-bound provider diagnostic readers; bounded sanitized code mapping | Open |
| PFA-06-15 | Signed image to native deployment lifecycle, failures, replay, rollback and isolated evidence | Open |

The new SQLite journal follows the existing container image journal pattern, uses the existing tenant table and is keyed by project/tenant/environment/service. It stores desired selection only; success does not imply provider traffic moved. Host authorization must resolve the exact scoped target operation and independently verify readiness. No provider is configured or enabled. PostgreSQL parity, canonical worker/route composition, durable provider dispatch and independent provider routing verification remain open. Integration owner must review the schema/migration and shared wiring; do not enable this as a second production selection store.

Focused regression command after building the workspace:
```sh
pnpm --filter @saplings/console build
node --test platforms/podium/tests/container-traffic-journal.test.mjs
```
Tests cover restart, scope isolation, stale revision, wrong previous operation, rollback selection, independent health, authorization and concurrent selection. Tests are authored; full workspace build and native cloud qualification are not claimed.
No roadmap status changes: 9/15 implemented (60%). Production qualification is separate.
