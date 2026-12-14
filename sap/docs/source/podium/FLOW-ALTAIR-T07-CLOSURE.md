# Flow / Altair — T07 database lifecycle closure

Baseline: main `8a1644c51b62fd9be978c3eaf95dec9686ba9949`. Dedicated T07 branch; ownership PFA-09-01…15. The canonical roadmap remains authoritative. 4 Implemented, 11 Partial, 0 Planned (26.7%); target 15/15. Preserve backup policy, resize, replication status and lifecycle UI.

## Independent development lanes

| Lane | Tasks | Implementation and acceptance gate |
|---|---|---|
| A — Backup and storage | PFA-09-02, 03 | Durable schedule occurrence identity, no duplicate dispatch, retained encrypted backup reference, verified provider receipt and readback; reuse existing scheduler, scoped secret references and provider fencing. |
| B — Recovery | PFA-09-04, 05, 06 | Explicit backup/resource binding, isolated restore target, PITR window and timestamp validation, native data integrity and measured RTO/RPO, cleanup evidence; no live restore without approved disposable target. |
| C — Credentials and availability | PFA-09-08, 09 | Versioned reference-only rotation with independent connectivity and revocation evidence; read-only primary/replica checks and observed failover, no automatic promotion. |
| D — Drift and retained deletion | PFA-09-11, 12, 13 | Scoped fresh desired/observed evidence and revision fence; independent deletion approval, retention and backup checks; only remove owned finalizer with UID/resourceVersion CAS. |
| E — Recovery qualification | PFA-09-15 | SQLite/PostgreSQL parity, negative scope and stale receipt cases, crash/replay, cancellation, restoration integrity, native test evidence. |

## Existing implementation to reuse

- `src/server/altair/lifecycle-evidence.ts`: restore drill RTO/RPO, drift classification, finalizer evidence. Extend rather than duplicate.
- `postgres-health.ts`, `postgres-health-view.ts`, `postgres-resize.ts`, `postgres-storage-evidence.ts`: existing CNPG read-only health, identity and resize evidence.
- `provisioner-identity.ts`, `application-binding.ts`: scoped host identity, reference-only credentials and binding; coordinate T06 interfaces.
- `packages/infra/src/drift-monitor.ts`: shared read-only infrastructure monitoring pattern; do not assume its deployment observations alone prove database state.
- Existing runtime repository, worker, provider router, outbox, approval and idempotency contracts. No duplicate persistence backend.
- Existing `tests/parallel-altair-start.test.mjs`, `tests/delivery-closure.test.mjs`, `tests/postgres-runtime-delivery-contract.mjs`, `tests/postgres-health-view.test.mjs`, `tests/postgres-storage-evidence.test.mjs`.

## Per-task closure gates

| Task | Required evidence before promotion |
|---|---|
| PFA-09-02 | Persisted schedule and occurrence, restart/concurrency and no double backup dispatch. |
| PFA-09-03 | Provider-enforced encryption, immutable scoped object/backup identity and independent readback; no secret bytes. |
| PFA-09-04 | Restore from verified backup into independently bound target; observe native data integrity and readiness. |
| PFA-09-05 | Validated recovery timestamp inside independently observed WAL/backup coverage; verify actual recovered target. |
| PFA-09-06 | Execute isolated restore drill, record checksum, connectivity, elapsed time, data loss and cleanup. |
| PFA-09-08 | Stage new credential reference, verify least-privilege connectivity, switch binding by CAS, revoke prior credential; restart/replay tests. |
| PFA-09-09 | Observe exact primary identity and streaming state before/after approved isolated failover, no invented availability. |
| PFA-09-11 | Read-only native observation with scope, revision and freshness verification; drift proposal, no automatic writes. |
| PFA-09-12 | Independent approval, retention clock, verified backup, zero dependency checks before dispatch. |
| PFA-09-13 | Own-finalizer CAS with UID and resourceVersion, repeat/crash safety; preserve foreign finalizers. |
| PFA-09-15 | Execute lifecycle regressions, database contracts and authorized native recovery qualification. |

## Integration and verification

Work in the existing Altair ownership boundary. Shared route, persistence registry, SDK and types changes need integration-owner review under the parallel plan. Start with CNPG only where already supported; do not mark other engines implemented on CNPG evidence. Mock providers are test-only and cannot qualify live backup, restore, rotation or deletion. No real cloud credentials, resources or destructive actions are needed for kickoff.

```sh
pnpm install --frozen-lockfile
pnpm --filter @saplings/console build
pnpm --filter @saplings/console test:runtime-delivery
pnpm --filter @saplings/console test:delivery-qualification
```

Run existing PostgreSQL contracts on disposable databases, record exact commit, commands and pass/fail counts. Native provider qualification is separate and must use an approved isolated environment. No status promotion from planning or fixture-only evidence.

Kickoff: no provider writes or integration suites executed. All 11 tasks remain Partial; no changes to other tracks or CI configuration.
