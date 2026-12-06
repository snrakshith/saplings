# Console integration closure plan

Baseline: dbbfcaef644e0a8c77ca187624eb28c1fac04633 (merged PR #98). Do not apply historical patches wholesale or mark tasks closed based on code presence.

| Sequence | Scope | Current disposition |
|---|---|---|
| 1 | Batch 8 infrastructure | History, scoped diagnostic reads, startup, UI and HTTP test wiring submitted; full runtime and live acceptance pending |
| 2 | Batch 9 template/MCP | Registry, authorization, active routes, catalog and source archive UI wired; HTTP tests submitted; central execution guard wired, fixed CLI host opt-ins retained; 4 isolated guard tests passed; transport acceptance pending |
| 3 | Batch 10 governed storage | Starter router, Console proxy, permission-gated upload/download/metadata/usage/delete UI and signed-fixture HTTP regression submitted; production startup provider binding, all mutation paths, ledger backfill and recovery scheduling pending |
| 4 | Batches 18–20 distributed persistence | Pending: canonical domain migration, replica consistency, production ingress and restore |
| 5 | Batches 7,16–17 | Pending: provider compensation and identity/authorization integration |
| 6 | Batches 26–30 | Pending: atomic deployment artifact persistence, rollback linkage, provider preflight, discovery, plan recovery |
| 7 | All 45 batches | Exact-head test execution, task-by-task acceptance and tracker reconciliation |

## Initial implementation acceptance

- Existing infrastructure governance, role gates, writer fencing and deployment mutation behavior retained. Diagnostics are read-only, scoped to exact targets, with strict query shape and bounded history. Remediation returns metadata, not generated manifest. Host optional readinessTimeoutSeconds is validated by existing readinessRunner.
- Template registry uses canonical MCP preview/archives; only admins can mutate version lifecycle. Existing wizard and scaffold flows retained. Snapshot loads lazily. Draft source and usage access denied to delegates; archives are hash checked.
- Do not enable actual storage mutations until a provider implements the complete governed contract. Do not assume a generic presigned PUT or HEAD-then-delete is sufficient.
- Central MCP guard now wraps active tool execution. Local scan/quality CLI startup flags are trusted standing authorization for their exact fixed argument-free tools; custom host plugins require an explicit confirmMutation callback. Default budget is 100 operations per server instance, concurrency 2, timeout 30s. Cancellation is cooperative; providers that ignore signals may still finish. SDK and transport integration tests remain unexecuted.

## Reproduction after checkout and workspace build

```sh
pnpm install --frozen-lockfile
pnpm run build:all
pnpm --filter @saplings/console run typecheck
pnpm exec vitest run tests/console-infrastructure.test.mjs tests/console-infrastructure-batch8.test.mjs tests/console-batch-9-integration.test.mjs tests/console-governed-storage-integration.test.mjs packages/mcp/tests/regression.test.mjs
pnpm --filter @saplings/console run test:engineering:node
pnpm --filter @saplings/console run test:engineering:integration-fixtures
```

Run existing browser and focused concurrency suites separately; extend browser coverage for the new mounted views. No complete workspace or HTTP/browser runtime tests executed in the current editing environment: git ls-remote failed DNS resolution and pnpm was unavailable. No CI workflow changes or troubleshooting. No status promotions; all canonical tasks remain in their original states pending evidence.

## Second integration pass — MCP and governed storage

- Node v22.16.0: 4/4 isolated guard regressions passed using `node --experimental-strip-types --test console/fixtures/batch-9-mcp.test.mjs`. Exact Git blobs: guard `650c068e1515b22eec345021eee4ba786def513b`, fixture `995452baa3f932d180a4b240f4507f3a126b8645`. This verifies the guard itself, not the new SDK registration, CLI or transport.
- Storage route factory accepts only a trusted application-injected service. Existing local and durable Starter startup do not supply the factory, so the default route fails closed; no production adapter is activated. The signed fixture is test-only. Existing direct storage routes are unchanged and cannot be represented as governed ledger coverage.
- The Console proxy accepts the fixed storage-governance route only for admin/operator roles excluding emergency grants. Application actor permissions and exact project/tenant/environment checks remain mandatory. Action field allowlists prevent scope fields being injected. Signed URLs use no-store and are not displayed in the generic result viewer. No actual browser file transfer or provider mutation is attempted by this submission.
- UI exposes exact object key/version, metadata revision, independent deletion request IDs, explicit review, and ledger usage. Upload recovery clears the operation only on known terminal state. New signed fixture HTTP regression exercises reservation, quota, metadata CAS, versioned download and legal hold/approval/reconciliation. It is not executed here.
- Remaining gates: production provider composition and immutable create-only signing, conditional deletion with native protection, durable provider evidence, ledger migration and all-writer enforcement, recovery scheduler, native browser/HTTP and persistent store concurrency acceptance. Do not close Batch 10 tasks solely on mounted route presence.
