# Console integration closure plan

Baseline: dbbfcaef644e0a8c77ca187624eb28c1fac04633 (merged PR #98). Do not apply historical patches wholesale or mark tasks closed based on code presence.

| Sequence | Scope | Current disposition |
|---|---|---|
| 1 | Batch 8 infrastructure | History, scoped diagnostic reads, startup, UI and HTTP test wiring submitted; full runtime and live acceptance pending |
| 2 | Batch 9 template/MCP | Registry, authorization, active routes, catalog and source archive UI wired; HTTP tests submitted; central MCP execution guard and transport/CLI compatibility pending |
| 3 | Batch 10 governed storage | Pending: reconcile runtime provider contract, least privilege, all mutation paths, ledger backfill and recovery; no unsafe provider fallback |
| 4 | Batches 18–20 distributed persistence | Pending: canonical domain migration, replica consistency, production ingress and restore |
| 5 | Batches 7,16–17 | Pending: provider compensation and identity/authorization integration |
| 6 | Batches 26–30 | Pending: atomic deployment artifact persistence, rollback linkage, provider preflight, discovery, plan recovery |
| 7 | All 45 batches | Exact-head test execution, task-by-task acceptance and tracker reconciliation |

## Initial implementation acceptance

- Existing infrastructure governance, role gates, writer fencing and deployment mutation behavior retained. Diagnostics are read-only, scoped to exact targets, with strict query shape and bounded history. Remediation returns metadata, not generated manifest. Host optional readinessTimeoutSeconds is validated by existing readinessRunner.
- Template registry uses canonical MCP preview/archives; only admins can mutate version lifecycle. Existing wizard and scaffold flows retained. Snapshot loads lazily. Draft source and usage access denied to delegates; archives are hash checked.
- Do not enable actual storage mutations until a provider implements the complete governed contract. Do not assume a generic presigned PUT or HEAD-then-delete is sufficient.
- Central MCP guard must preserve explicit host-approved scan/quality/plugin workflows while denying unapproved execution; review CLI/transport compatibility before activation.

## Reproduction after checkout and workspace build

```sh
pnpm install --frozen-lockfile
pnpm run build:all
pnpm --filter @saplings/console run typecheck
pnpm exec vitest run tests/console-infrastructure.test.mjs tests/console-infrastructure-batch8.test.mjs tests/console-batch-9-integration.test.mjs
pnpm --filter @saplings/console run test:engineering:node
```

Run existing browser and focused concurrency suites separately; extend browser coverage for the new mounted views. No runtime tests executed in the current editing environment: git ls-remote failed DNS resolution and pnpm was unavailable. No CI workflow changes or troubleshooting. No status promotions; all canonical tasks remain in their original states pending evidence.
