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

## PR #99 follow-up — Batch 10 storage safety and policy enforcement

Implementation checkpoint `7f2ccf41c03a3bdc31f60dc5acf03a036a0ce12a`. The prior isolated integration patch is historical; current PR already mounts the active routes, UI, broker contract and worker. New implementation adds a dedicated configured cursor key when durable S3 storage is enabled, persisted quota policy identity checked under the tenant transaction, strict grant header allowlist, expiry/URL validation, safe ledger arithmetic, exact deletion review digest and reauthorization/approval expiry at dispatch. Pre-dispatch blocks settle failed only when the exact claim is still owned and the provider delete has not been invoked; usage remains charged. Once provider deletion is invoked, any error remains ambiguous and must be reconciled. Standard append-only audit collection used for new governed events; earlier custom audit records remain historical. SDK storage subpath already exports governed APIs; existing wildcard export retained.

| Task ID | Current source evidence / implementation | Remaining engineering and acceptance |
|---|---|---|
| IDP-12-061 | Durable Starter injects explicit 32-byte cursor key into existing SDK; isolated config test passed | Deploy same dedicated secret to replicas, full SDK cursor restart test and host secret rotation rehearsal |
| IDP-12-062 | Capability-gated upload request UI shows exact key/file/type/bytes and locks inputs during recovery | Browser regression and reviewed CSP/CORS transfer integration; no direct file transfer added |
| IDP-12-063 | Scoped, expiring broker authorization, exact content type and optional length/condition checks; credential-bearing headers refused | Actual create-only native signer, exact byte/type enforcement, expired/replayed grant and browser tests |
| IDP-12-064 | Exact version/head and short-lived link, HTTPS/no userinfo/no fragment, headerless download grant | Actual native object-level authorization and signed download acceptance |
| IDP-12-065 | Validated allowlisted control-plane metadata, safe integer CAS revision and overflow denial | HTTP/browser CAS and provider-native metadata synchronization only if required |
| IDP-12-066 | Committed/reserved bytes and count, safe-integer aggregate validation, quota visible in UI | Complete historical inventory migration, all writers ledger enrollment, reconciliation |
| IDP-12-067 | Persisted canonical quota digest, transaction-scoped policy fence, malformed/overflow ledger denial | Real multi-replica database concurrency and rollback, approved policy migration, native write enforcement |
| IDP-12-068 | Existing scheduled recovery and terminal evidence settlement; stale policy fails closed | Indexed recovery queue or bounded revisit acceptance at scale, native terminal evidence, restart and tenant lifecycle recovery |
| IDP-12-070 | Exact key/version/reason proposal, collision-checked operation ID, scoped review projection | HTTP/browser proposal and invalid request cases |
| IDP-12-071 | Reviewer sees exact key/version/reason/requester/expiry; HTTP requires digest; independent actor and hold/retention checks preserved | Persistent-store race and HTTP/browser acceptance; host/native protection proof |
| IDP-12-072 | Reauthorize and verify exact durable claim, approval and expiry immediately before dispatch; known pre-dispatch block settles failed without quota release | Real conditional provider deletion, version drift and crash/restart tests |
| IDP-12-073 | Unknown provider outcome remains executing/reconciling; only authoritative receipt and head settle usage; no redispatch | Live receipts, interrupted claims and worker reconciliation under faults |
| IDP-12-079 | Existing timeout/missing/version/denial fixtures retained; new policy, corrupted ledger, digest and expiry tests added | Execute expanded SDK and native provider fault matrix |
| IDP-12-080 | Existing transaction fixture and aggregate/domain rollback, policy fingerprint enforced | Execute new and historical tests with actual PostgreSQL store across independent replicas |
| IDP-12-081 | Legal hold at proposal/approval/execute and immediate dispatch recheck; known blocked claim restored without deleting | Persistent hold race, provider-native hold proof and actual dispatch count acceptance |

Fresh exact-source Node v22.16.0 isolated test: **5/5 passed**, 0 failed, 0 skipped. Both files reconstructed locally and checked with git hash-object before execution:
- `templates/starter/backend/src/deployment/providers/storage-policy.ts` blob `d95e961b1eeffa9f2d95a135def3b1f6adccd2d9`.
- `console/test/batch-10-storage-policy.test.mjs` blob `86d0277e52775cf48ccc26a94d703bc03176510e`.

Command: `node --experimental-strip-types --test console/test/batch-10-storage-policy.test.mjs`. The five cases cover cursor key configuration, deterministic quota fingerprint, stale policy rejection, reservation-bound signed headers, and headerless download grants. Historical 15 isolated cases are not fresh results. Expanded governance, composition and HTTP tests are committed but unexecuted; Node 22.16.0 is available, pnpm is unavailable and GitHub checkout DNS fails. No workspace build, persistent DB concurrency, browser transfer or live broker/native provider result is claimed.

Upgrade: configure `SAPLINGS_STORAGE_CURSOR_KEY` (separate random 32-byte lowercase hex) across durable storage replicas. A prior namespace binding without quotaDigest, or changed limits, fails closed; do not invent a digest or reset ledgers. A reviewed quiesced migration/backfill and coordinated rollout are pending. HTTP delete-approve now requires reviewDigest from delete-review; existing clients must be updated together. No real provider implementation or browser file transfer added. See [broker contract](../../docs/CONSOLE_GOVERNED_STORAGE_BROKER.md).

Canonical Batch 10: 15 Open, 0 Closed; 4 P0, 11 P1, 60 original estimated hours. No status promotion.

## PR #100 — quota migration and pending recovery indexes

- IDP-12-067: PR #100 13bb284, c02c8f9, 46ae2cb: host-only quota migration for existing digest-bound ledgers; persisted independent review, ledger and pending-work checks, CAS and audit. Composition tests committed, not executed. Historical backfill, maintenance-host wiring, all-writer/native enforcement and persistent-store acceptance remain.
- IDP-12-068: PR #100 7350811: transactional pending upload/delete projections, bounded prioritized recovery with deduplication and legacy revisit/backfill lanes. Composition regression committed, not executed. Native terminal evidence, persistent-store concurrency/restart and scale acceptance remain.

Migration is host-only, requires quiesced workers and reconciled native namespace, and cannot import historical objects or migrate missing legacy quota digests. Pending projections are maintained in authoritative tenant transactions; legacy scans continue for pre-index records. New tests are committed but not executed here. Native signer, version-specific download, historical inventory/all-writer parity, conditional deletion and terminal receipts remain outstanding. Canonical disposition: 8 Verification pending, 7 Partial, 0 Closed.

## PR #100 — shared native SQLite broker and frozen inventory migration

- IDP-12-063: PR #100 cc274fa, 0df26cb: real SQLite native broker with authenticated scoped control, signed expiring create-only PUT, exact byte and declared MIME checks, native actor/domain ACL, replay protection and durable grants; exact-source native tests 7/7 passed including real loopback HTTP. Full Starter/browser/TLS and separate AWS S3 acceptance pending.
- IDP-12-064: PR #100 cc274fa, 0df26cb: native version-specific short-lived GET capability, scoped actor/domain ACL, immutable version and content hash check, no application credentials on transfer. Exact-source native tests 7/7 passed. Full Starter/browser/TLS and separate AWS S3 acceptance pending.
- IDP-12-066: PR #100 9716c98, 0df26cb: native tenant/domain accounting, frozen actual-byte verified inventory, bounded historical import and independently reviewed transactional SDK ledger adoption preserving metadata/history. Native suite 7/7 and adapted isolated migration suite 2/2 passed. Remaining development: actual legacy S3 inventory extraction and complete writer cutover/parity outside the dedicated broker namespace; production durable ledger and integration acceptance pending.
- IDP-12-067: PR #100 cc274fa, 9716c98, 0df26cb: native quota checks serialize reservations and actual writes, frozen native quota migration and existing independent SDK quota approval share digest; native tests 7/7 and adapted isolated migration tests 2/2 passed. Remaining development: enforce all legacy writer paths/cutover outside the exclusive broker namespace and production provider-specific policy migration wiring; durable app-store multi-replica acceptance pending.
- IDP-12-068: PR #100 cc274fa, 0df26cb: native durable upload completion and expiry tombstones fence late grants, terminal evidence supports existing transactional pending-work recovery. Native tests 7/7 passed including reopen, expiry and independent DB handles. Starter recovery integration, DB scale and separate AWS provider acceptance pending.
- IDP-12-072: PR #100 cc274fa, 0df26cb: native conditional delete executes exact current version, native hold and retention checks atomically with durable operation receipt; pre-dispatch receipt fence denies later execution. Native tests 7/7 passed including holds, drift and replay. Full SDK durable DB/HTTP, cloud-native hold and provider acceptance pending.
- IDP-12-073: PR #100 cc274fa, 0df26cb: exact operation/key/version terminal deletion receipts persist across restart and commit atomically with deletion; unknown absence stays pending, recovery can fence an unissued operation. Native tests 7/7 passed. Full SDK recovery/fault acceptance and separate AWS S3 provider receipts pending.

Executed 7/7 exact-source Node v22.16.0 broker tests (persistent SQLite and real loopback HTTP, zero failures/skips). Reconstructed Git blobs: native-broker.mjs `84f25493f9d31f1b8aa501e8a38746b3bbf32db1`, server.mjs `01c70dd5d9db1e9f1c727b9a5e2455f567087b27`, native-broker.test.mjs `5c6d49cd814a64b03ee2ca6daf14ae0cf2299281`. Command: `node --test native-broker.test.mjs` in reconstructed directory. Native actor/domain rules, signed actual byte transfers, replay/overwrite, separate DB handles, restart receipts, hold/retention, exact delete and frozen import/quota reviewed in test scope.

Executed 2/2 adapted isolated inventory migration tests. Exact source blobs: migration `bb49e3c6896a8bb5c2a1c28b200171697b72005b`, storage-policy `d95e961b1eeffa9f2d95a135def3b1f6adccd2d9`, SDK InMemoryStore `1845c8944e5247cd62243b59e57d048ffa0dd448`, test `386129086c47a4402aaa00641f39b6152bd6c12d`. Transpiled TS with TypeScript 5.8.3 transpileModule; adapted Vitest import to node:test, remapped imports to reconstructed exact sources and supplied minimal SaplingError stub. No full workspace test, persistent application DB or distributed transaction proof. Full Starter-to-native-broker integration regression submitted, unexecuted.

Native broker is a bounded single-node reference provider, not AWS S3, distributed HA or privileged-admin WORM. All writes in its exclusive namespace are governed; legacy S3 source extraction and complete writer cutover/parity outside that namespace remain. See [deployment and migration contract](../../docs/CONSOLE_GOVERNED_STORAGE_BROKER.md). Current canonical disposition: 13 Verification pending, 2 Partial (066/067), 0 Closed. Previous dispositions above are historical. No CI changes.

### Legacy S3 extraction and one-way writer cutover (current)

- IDP-12-066: PR #100 50a6115, 7a5a5a3, 4480c93, 446cedc: bounded tenant-scoped legacy S3 extraction uses current inventory, expected bucket owner, ETag/version checks, actual byte hashes, legal hold/retention, stable native version aliases and preserved actor ownership. Independently approved persisted manifest staging is wired to frozen native import; prior reviewed SDK ledger adoption remains mandatory. Source extraction/import and native owner regression tests submitted, not executed. Live IAM freeze, source-specific compatibility, archive retention, persistent-store parity and integrated acceptance remain.
- IDP-12-067: PR #100 80ddf0f, 50a6115: mutually exclusive legacy S3/governed startup settings, durable one-way binding, transaction-fenced legacy CRUD and guarded signing, disabled direct SDK fallback. Existing reviewed native/SDK quota migration and native reservation enforcement retained. Four isolated Node v22.16.0 tests passed against exact storage-cutover.ts blob 7624be8e4649b19750da981adbf73df82f5ea9d3 using a serial transaction fixture. Workspace composition tests submitted, not run; old binaries, external IAM writers and grants must be revoked at cutover. Multi-replica database, real AWS and production acceptance pending.

Current development: 23 tasks (10 P0, 13 P1). Batch 09 and Batch 10: each 15 verification, 0 development, 0 Closed. Implementation queue exhausted for the bounded reference scope, not deployment readiness. No new Closed claims. No production AWS migration, full workspace or integrated browser/transport result.

Cutover isolated validation: exact source blob 7624be8e4649b19750da981adbf73df82f5ea9d3, Node v22.16.0 `node --experimental-strip-types --test cutover.test.mjs` in a reconstructed directory with a minimal serial transaction fixture. Four tests passed: mode exclusivity, disabled fallback, in-flight legacy writer enrollment fence and nontransactional-store rejection. New native ACL and real SDK composition regressions are committed but unexecuted. Historical broker 7/7 results do not apply to the latest changed broker blob. Full Batch 10 disposition: 15 Verification pending, 0 Partial, 0 Closed.
