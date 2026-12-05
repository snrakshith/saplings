# Batch 10 — isolated storage governance acceptance

Base: cbb0c7529a7b742ae163f05f61adb945a3750051. Scope: IDP-12-061–068, 070–073, 079–081 only.

## Executed evidence
Eleven independent behavioral scenarios were executed in an isolated JavaScript runtime against the committed implementation after removing TypeScript annotations, with a deterministic transaction/provider fixture. All eleven passed. This is NOT a built SDK or browser test result.
- PASS — invalid key, type, size and unauthorized request
- PASS — concurrent tenant and domain quota, rollback and duplicate key
- PASS — sign timeout keeps quota; terminal failure releases once
- PASS — settlement, exact accounting, versioned download and metadata
- PASS — independent approval and hold at proposal, approval, execution
- PASS — provider legal hold, retention and changed or missing version
- PASS — successful deletion reconciles once and quota is restored
- PASS — timeout after deletion reconciles without redispatch; before deletion preserves usage
- PASS — provider head timeout rolls back reservation and deletion is not called
- PASS — domain cap rolls back tenant aggregate and object-count cap is independent
- PASS — hold acquired after durable delete claim prevents provider dispatch

Separately, Node 22.16.0 `node --test console/fixtures/storage-signed-provider-batch-10.test.mjs` was executed locally against the identical signed mock provider source: 3 passed, 0 failed. The signed fixture verifies HMAC, tenant/actor scope, expiry, method, size, content type, no-overwrite/reuse, versioned read and provider-native hold/retention/conditional delete. Local Git blob IDs: provider `0bd657e8d39d34ddfb500d2c57c02d7a6b2bc9a7`; test `5230c8cf3f4dbeca673764a1ad37d61ded215b8a`.

Reproduction after dependencies are available:
```sh
pnpm exec tsc -p packages/sdk/tsconfig.json
node --test console/fixtures/storage-governance-batch-10.test.mjs console/fixtures/storage-cursor-batch-10.test.mjs console/fixtures/storage-signed-provider-batch-10.test.mjs
```
If the SDK has no package-level build script, use the repository's normal SDK build or tsc -p packages/sdk/tsconfig.json. Local container could not resolve GitHub; no monorepo install/build, compiled SDK test, browser, PostgreSQL, or live provider verification was performed.

The cursor regression test also passed in Node 22.16.0 (1 passed, 0 failed). The exact committed `storage.ts` and cursor test were transferred and Git blob hashes verified (`032aeafdea4d46f3fcd5efbbc9c82ebfc9cd2614`, `3acf159025f29d67f1890324db3b4a89d3514d10`). TypeScript transpileModule produced no diagnostics; the test ran against that output with the SaplingError dependency stubbed and the test's injected access/audit stubs. This verifies the isolated cursor crypto behavior, not the full SDK config pipeline or a persistent production deployment.

Total: 15 isolated scenarios passed (11 governance, 3 signed provider, 1 cursor), 0 failed. Full repository build, dependency-aware typecheck, persistent-store concurrency, browser and live-provider acceptance remain unverified.

## Per-task status (no canonical tracker edits)
| ID | Code evidence | Remaining acceptance |
|---|---|---|
| 061 | SDK storage cursorKey config, defensive copy and validation; restart test | Isolated transpiled cursor test passed; full SDK/config pipeline and stable host secret configuration pending |
| 062 | StorageUploadRequest component with key/type/size controls | Coordinator mount and browser acceptance |
| 063 | Reserve before provider authorization, exact scoped provider contract | Live signer with immutable/no-overwrite and content enforcement; integration |
| 064 | Object access, exact version and 60s link | Real provider and UI wiring |
| 065 | Validated allowlisted control-plane metadata with expected version/revision | Provider metadata synchronization, if required; integration |
| 066 | Tenant/domain byte and object counters, reservations and idempotent settlement | Backfill or reconcile pre-existing objects, enforce single write path |
| 067 | Atomic tenant + domain reservation and rollback | Durable database concurrency proof; all write paths must share ledger |
| 068 | Terminal provider evidence releases reservations, ambiguous failures retain capacity | Scheduled recovery and real provider terminal evidence |
| 070 | Exact version and reason proposal | Integration and live tests |
| 071 | Independent actor approval, tenant and native hold/retention checks | Integration and durable hold race acceptance |
| 072 | Durable claim, recheck and conditional provider operation | Real provider must implement atomic current-version fencing |
| 073 | Provider evidence plus absence; no automatic retry on ambiguous delete | Real provider receipt and reconciliation worker |
| 079 | Deterministic timeout, absent, drift and denial fixture | Built SDK test execution |
| 080 | Concurrent quota and rollback fixture test | Built SDK and persistent store concurrent test |
| 081 | Hold at proposal, approval and execution; no provider call | Built SDK and persistent store race test |

All 15 remain open for coordinator acceptance. The ledger manages only objects created via the governed flow, not pre-existing or direct uploads. Existing SDK direct storage methods remain unchanged. Do not expose the new route in a live environment until all write/delete paths are governed and provider contracts are implemented and verified. Metadata is control-plane metadata, not a rewrite of the object body or native provider metadata. Provider contract intentionally fails closed rather than falling back to unsafe unconditional deletion or ordinary presigned PUT. Tests are deterministic but use a transaction fixture, not the actual durable Store.
