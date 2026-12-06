# Console IDP — pending metrics and acceptance register

Snapshot: 2026-12-06, PR [#99](https://github.com/snrakshith/saplings/pull/99), branch `fix/console-systematic-integration`, baseline main `dbbfcaef644e0a8c77ca187624eb28c1fac04633`. Canonical source: [CONSOLE_IDP_ENGINEERING_CHECKLIST.md](./CONSOLE_IDP_ENGINEERING_CHECKLIST.md), blob `7d928c7441569fff77c62e83f6a60ab88e94d24e`. This is a computed status snapshot, not a new checklist or a production-readiness certification. All estimates are original task effort, not hours still required or a delivery forecast.

## 1. Canonical metrics

| Status | Tasks | Original estimate (hours) |
|---|---:|---:|
| Closed | 232 | 766 |
| Verification pending | 106 | 444 |
| Open | 304 | 1320 |
| External blocked | 21 | 108 |
| Partial | 3 | 12 |
| Needs enhancement | 2 | 8 |
| Total | 668 | 2658 |

- Documented closure: 232/668 (34.73%). Outstanding including external dependencies: 436. Internally actionable: 415.
- Internal original effort: 1784 hours. External blocked estimate: 108 hours.
- Internal priority backlog: P0 161, P1 234, P2 20. All 21 external-blocked tasks are P0.
- Open/partial/enhancement is not equivalent to missing implementation; verification pending requires evidence. No status promotion is made by this register.

## 2. Internal pending metrics by workstream

| Workstream | Internal pending | P0 pending | Original effort (hours) |
|---|---:|---:|---:|
| IDP-01 | 18 | 15 | 84 |
| IDP-02 | 32 | 24 | 128 |
| IDP-03 | 31 | 29 | 136 |
| IDP-04 | 22 | 21 | 100 |
| IDP-05 | 36 | 36 | 168 |
| IDP-06 | 32 | 19 | 128 |
| IDP-07 | 29 | 0 | 128 |
| IDP-08 | 24 | 3 | 108 |
| IDP-09 | 42 | 2 | 180 |
| IDP-10 | 26 | 2 | 108 |
| IDP-11 | 30 | 0 | 132 |
| IDP-12 | 93 | 10 | 384 |
| Total | 415 | 161 | 1784 |

## 3. Integration gap scorecard

| Gap | Current implementation / evidence | Measurable closure gate |
|---|---|---|
| GAP-01 infrastructure | Routes, history, diagnostics and UI wired; full acceptance not executed | All scoped HTTP and browser cases pass; zero authorization leaks; real provider health/rollback evidence; verify immutable artifact link |
| GAP-02 templates/MCP | Registry, archive, guard, CLI opt-in wired; prior 4 isolated guard tests passed | Integrated MCP and CLI regression suite passes; zero unconfirmed execution; budget and cancellation verified through actual transport; archive hashes match |
| GAP-03 storage | Broker contract, namespace enrollment, recovery and UI wired; actual broker/backfill outstanding | 100% governed namespace writers use ledger; exact object/count/byte parity after migration; zero duplicate deletes or over-quota writes; signed upload/download and fault recovery verified |
| GAP-04 distributed persistence | PostgreSQL schema v2/session parity, async browser auth, rate policy isolation and two-pool contract added; no production startup selection | 100% active Console domain repositories migrated or explicitly retired with evidence; two independent replicas pass auth, CAS, rate limit, failover and restoration; no public bind until approved |
| GAP-05 identity/compensation | Partial provider and identity integrations | Every external action has durable idempotency and compensation evidence or explicit irreversible/manual handling; zero cross-tenant access or stale-grant reuse |
| GAP-06 deployment/provider | Governance host and scoped inventory present; atomic linkage/preflight pending | 100% proposals, rollback and remediation bind exact immutable artifacts in same transaction; zero unfenced writes; real provider preflight evidence |
| GAP-07 acceptance reconciliation | 668 canonical task records retained | 668/668 task IDs reconciled against exact-head evidence; zero unsupported Closed claims; external blockers separately recorded |
| GAP-08 integrated testing | Test suites added, previous isolated guard evidence only | Workspace build/typecheck, all applicable independent regression, integration, security and browser tests pass at exact PR head; every skipped case explained |

## 4. Pending operational and quality metrics (proposed acceptance targets)

These are engineering targets proposed for review, not observed measurements or existing SLAs. Unknown means not measured in the current workspace. Use disposable infrastructure and record exact commit, image digest, run ID, timestamp, topology and reviewer.

| Metric | Target / gate | Current evidence | Priority |
|---|---|---|---|
| Console PostgreSQL domain parity | 100% active operations mapped to shared durable repositories, including transactions/audit/authorization | Partial schema and adapter; full migration pending | P0 |
| Migration continuity | 100% prior records and versions reconciled; 0 silent loss; rollback/restore tested | Additive v2 implemented; live upgrade not run | P0 |
| Concurrent mutation correctness | 1 successful winner for same-revision CAS; 0 lost updates | Two-pool contract added, not executed | P0 |
| Session continuity | Login on replica A, callback/access on B succeeds; 100% one-time callback consumption | Async HTTP fixture added, not executed | P0 |
| Session revocation | 0 accepted requests with revoked/stale session after revocation commits | Tombstones and epochs added; two-pool acceptance pending | P0 |
| Rate limiting | Exactly configured accepted request count across independent pools; 0 policy aliasing | Shared adapter and retention method added; live acceptance pending | P0 |
| Key rotation | 100% active records decrypt with approved keyring; 0 consumption on wrong key; safe removal of old keys | Versioned encryption and wrong-key guard; PostgreSQL re-encryption/rotation maintenance still pending | P0 |
| Public hosting | 0 direct public binds before every P0 gate is accepted | Hard startup and chart guards retained | P0 |
| Storage inventory reconciliation | 0 unexplained object/byte discrepancies; 100% governed object/version mappings | Migration and real broker pending | P0 |
| Storage safety | 0 overwrite, unauthorized delete, quota overshoot, or duplicate dispatch in fault/race matrix | Mock/provider contract only | P0 |
| Recovery liveness | Every pending operation re-observed within a measured bounded scan cycle; 0 silently released ambiguous reservations | Bounded cursor worker implemented; actual latency/backlog unknown | P0 |
| Audit delivery | 0 lost committed audit events; duplicate-safe retry; backlog and oldest-event-age measured | Existing receiver contract; live sink acceptance pending | P0 |
| Recovery objectives | Proposed initial RPO <=15 min, RTO <=60 min; measured restore of consistent state | No current restore drill | P0 |
| Availability | Proposed 99.9% monthly after HA deployment; measured with synthetic probes | Not deployed/unknown | P1 |
| API latency | Proposed p95 <=500 ms for local metadata reads under representative load; provider calls measured separately | Unknown; no load run | P1 |
| Security | 0 unresolved critical/high security findings in release scope or explicit accepted exceptions | Exact-head scans and review pending | P0 |
| Build / typecheck / acceptance | 100% applicable required suites passing; 0 unaccounted skips | Not executed for current PR head | P0 |

## 5. Verification commands

```sh
pnpm install --frozen-lockfile
pnpm run build:all
pnpm --filter @saplings/console run typecheck
pnpm exec vitest run tests/console-batch18.test.mjs tests/console-batch-20-session.test.mjs tests/console-browser-auth.test.mjs tests/console-batch-17-session.test.mjs
# Dedicated local disposable DB only; provision it before running.
SAPLINGS_CONSOLE_POSTGRES_TEST=1 SAPLINGS_CONSOLE_TEST_DATABASE_URL='postgresql://localhost/saplings_console_test_disposable' node templates/starter/backend/test/console-postgres.mjs
```

The PostgreSQL runner uses two independent pools via the Starter's existing pg dependency. Never point it at a production database. This turn's environment has Node 22.16.0 but no pnpm or psql; GitHub git checkout fails DNS resolution. No new test execution, build or real database result is claimed. CI workflows are unchanged.

## 6. Update procedure

At each integration iteration, recompute counts from the canonical checklist; record exact source blob and PR head; attach measured acceptance results; update gap disposition only when the relevant functional evidence exists. Synchronize canonical Markdown and HTML statuses only after independent acceptance. Preserve blocked external tasks and original estimates; do not infer remaining hours or production readiness from the checklist closure percentage.
