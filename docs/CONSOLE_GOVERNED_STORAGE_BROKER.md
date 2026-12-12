# Governed storage broker deployment contract

This opt-in Starter integration is distinct from the existing S3 storage adapter. Do not activate it until the broker implements and independently demonstrates the full contract below. A bounded native SQLite broker is now bundled at `console/storage-broker/`; it is not an S3 adapter or production deployment certification.

## Trusted settings

Set both `SAPLINGS_GOVERNED_STORAGE` (JSON) and `SAPLINGS_GOVERNED_STORAGE_TOKEN` (32–4096 non-whitespace characters, injected from a secret manager). Example configuration shape; placeholder hosts are deliberately invalid:

```json
{
  "endpoint": "https://broker.example.invalid/governed",
  "namespace": "starter-governed-v1",
  "uploadOrigin": "https://upload.example.invalid",
  "downloadOrigin": "https://download.example.invalid",
  "limits": {
    "all": {"bytes": 104857600, "count": 1000},
    "documents": {"bytes": 52428800, "count": 500},
    "reports": {"bytes": 20971520, "count": 200},
    "attachments": {"bytes": 20971520, "count": 200},
    "exports": {"bytes": 10485760, "count": 100}
  }
}
```

The byte and object limits are enforced by the governed SDK for both the domain and total namespace, not a statement about existing S3 storage. Configure identical limits across replicas. The production namespace must be new and exclusively controlled by this broker. First enrollment refuses nonempty namespaces or preexisting governed ledgers; never reset the binding or counters to enable a migration.

## HTTPS protocol

POST JSON with bearer authentication. Request envelope: requestId, schema (saplings-governed-storage-v1), scope (projectId, tenantId, environment), namespace, action, actor (except attest), input. Response envelope must echo requestId, schema, scope, namespace, action exactly, plus result. No redirects; no client-supplied provider endpoint; response <=32 KiB; request <=16 KiB; timeout 4 seconds.

| Action | Input | Result |
|---|---|---|
| attest | {} | exclusiveNamespace, createOnly, exactSizeAndType, terminalEvidence, conditionalDelete, nativeProtection (all true), empty (boolean) |
| head | key | null or version, bytes, legalHold, retainedUntil |
| issue-upload | persisted upload reservation | url, expiresAt, headers |
| inspect-upload | persisted upload reservation | status pending/failed, or complete with version, bytes, contentType |
| issue-download | key, version, expiresAt | url, expiresAt, headers |
| delete-if-version | key, version, operation | accepted: true |
| inspect-deletion | key, version, operation | pending / deleted / not-deleted |

Versions must be opaque, bounded and stable; time values are epoch milliseconds. Grants must use the configured HTTPS origins, exact expiry and restricted headers. The broker MUST independently enforce tenant/namespace/object authorization, immutable create-only upload, exact bytes/type, authorization expiry, terminal invalidation before reporting failed, version-conditional deletion, native retention/hold, and durable operation evidence. Unknown evidence must stay pending. Never infer failure from an HTTP timeout or a missing object alone. A successful attestation is not proof of implementation.

The internal recovery actor starter-storage-recovery requires broker-side evidence and HEAD access for the exact tenant and namespace only; it must not be authorized to sign or dispatch writes. Application users are not this actor.

## Operational checks

- Verify namespace IAM denies all legacy and direct writers and that the broker cannot cross project, environment or tenant boundaries.
- Use a disposable namespace to validate wrong byte/type uploads, expired and replayed grants, conflicting object versions, legal hold, concurrent delete requests, timeout after side effect, worker restart, database restore and multi-replica quota accounting.
- Keep configuration disabled if any acceptance fails. Removing broker configuration after durable enrollment now fails Starter startup closed, rather than reactivating legacy writes. Preserve the binding and ledger; resolve pending operations before planned maintenance. Never recreate counters from zero.
- Do not use ordinary upload requests to import existing objects. The separate frozen-inventory migration below establishes a complete reviewed snapshot and reconciles versions and totals before allowing writes.

## Batch 10 policy fencing and upgrade requirements

- Durable Starter with configured ordinary storage requires `SAPLINGS_STORAGE_CURSOR_KEY`, a dedicated random 32-byte lowercase hex secret, identical across replicas and distinct from visitor, encryption, and signing secrets. Missing/malformed key prevents startup with storage. Changing it invalidates earlier inventory cursors; it does not change objects or versions.
- First governed namespace enrollment stores a deterministic quotaDigest of all five domain byte/count limits in the immutable binding. Readiness and each tenant transaction fail closed if identity or digest differs. Existing bindings lacking quotaDigest require separate historical migration; changed limits on an existing digest-bound ledger can use the reviewed, quiesced host-only migration below. There is no automatic policy mutation or backfill. Drain writers/recovery workers, reconcile committed and reserved bytes/counts with provider evidence, review new limits and persist a coordinated migration before restart. Never delete or reset the ledger or binding as a workaround. Native enforcement and exclusive ownership must be independently verified.
- Upload response headers must include exact content-type; optional content-length must equal reserved bytes, optional if-none-match must be '*'. Only explicit checksum headers plus these three fields are accepted. No bearer/security-token/customer-key or arbitrary x-amz headers. Download grants require an empty header map. The broker must still enforce actual byte count/type, create-only and expiry atomically. Console displays signed grants and does not directly transfer bytes. Do not relax CSP or forward Console credentials to the object provider without a separate reviewed transfer design.
- New storage audit records use the standard append-only audit collection. Existing storage-governed-audit records are retained separately; export/reconciliation remains pending. No signed URLs, headers or file contents in these events.
- Deletion review API: POST storage-governance with action 'delete-review' and requestId, then action 'delete-approve', requestId and returned reviewDigest. Digest binds tenant, operation ID, key, version, reason, requester and expiry. SDK direct trusted callers can still use the original approval method; HTTP requires digest. Approval/hold/version/current claim are checked before destructive dispatch. If checks fail before provider call and claim ownership remains exact, restore object ledger readiness and fail the request without releasing quota; drift or missing version requires reconciliation. If a provider method was called, retain ambiguous claim until authoritative terminal evidence; never redispatch blindly.
- Follow-up: verify Starter integration, persistent application DB fault/hold races, deployment ingress and browser/provider acceptance. Native SQLite broker and bounded inventory migration are provided below; S3 and HA remain separate provider-specific work. No production readiness claim.

## Reviewed quota policy migration (host-only)

`templates/starter/backend/src/deployment/providers/storage-quota-migration.ts` provides `reviewStorageQuotaMigration` and `applyStorageQuotaMigration` for an existing, digest-bound ledger. This is not an HTTP endpoint or automatic startup migration. A trusted maintenance host must quiesce writers and workers, reconcile exclusive native inventory, and supply the original binding identity and current/next limit sets. Use separate authorized principals (`storage:quota:propose` and `storage:quota:approve`). The exact five-domain usage snapshot, old/new digest, tenant, requester and expiry are bound to the review digest. Review is persisted as a pending record by the proposer. Apply requires that exact persisted record and consumes it atomically to prevent fabrication and replay; it rechecks the snapshot and old binding under the tenant transaction, rejects outstanding reservations or uncertain deletions, preserves counters and adds an audit event. Old replicas fail their existing digest fence; restart with the reviewed limits. The deletion-ledger scan is bounded to 4,000 records and fails closed beyond the bound. Missing legacy digests, historical backfill, all-writer/native enforcement and actual provider evidence remain separate prerequisites. Run the composition tests before enabling a maintenance host.

## Pending recovery indexes

New governed uploads and executing/reconciling delete claims maintain pending-work collections transactionally. Terminal settlement removes the projection, not authoritative history. The worker prioritizes pending indexes and retains independent bounded historical lanes, deduplicating observations in one tick. Each lane reads at most the configured limit; total work per tick is bounded by four times that limit. Provider evidence is mandatory and unknown outcomes remain pending. Verify persistent restart, replica contention and native receipts before activation.


## Bundled native reference broker

The executable broker is a separate, real object service (not the old signed simulation). It stores object bytes, immutable versions, SHA-256, native hold/retention state, upload grants and deletion receipts in a private SQLite database. A single SQLite transaction serializes grant reservations, actual creates, quota checks and conditional deletion. The ordinary S3 adapter cannot write into this database. The Starter application continues to call the existing HTTPS protocol and also enforces its independent ledger.

This is a bounded single-node provider choice for this iteration, not a claim of AWS S3 support, distributed HA, privileged-admin-resistant WORM, malware detection, content sniffing, or global parity across unrelated legacy storage namespaces. The declared MIME type and exact byte count are enforced, not an assertion that arbitrary bytes are safe. Capabilities are short-lived bearer URLs: the service-to-service token must never reach browser users, signed paths must not appear in access logs, and download URLs are read-only and version scoped. Application object-level permission checks remain mandatory; native actor rules independently restrict actions and domains. Each database is bound to one exact project/tenant/environment/namespace and immutable actor policy. Unknown actors and unauthorized domains fail closed. Actor policy changes require a separate reviewed migration; do not edit the database or reset binding to bypass it.

### Run locally / deploy to an isolated durable host

Provision a dedicated private directory and mode-0600 database file owned by the broker process, on a local durable filesystem with reliable locking (not NFS). Use separate random secrets, private control-plane network access and a trusted TLS reverse proxy. Example native configuration (replace placeholders with actual operator-approved values):

- database: /var/lib/saplings-storage/data.sqlite
- namespace: portal-v1
- scope: projectId portal, tenantId tenant-a, environment staging
- uploadOrigin / downloadOrigin: dedicated HTTPS object origin(s)
- limits: same exact five-domain limits as Starter
- actorRules: map of trusted actor IDs to nonempty domains and actions. Example: {"developer-1":{"domains":["documents"],"actions":["head","issue-upload","inspect-upload","issue-download"]},"reviewer-1":{"domains":["documents"],"actions":["head","delete-if-version","inspect-deletion"]}}. The reserved starter-storage-recovery actor is built in, read/reconcile only.

Serialize these as SAPLINGS_NATIVE_BROKER_CONFIG. Inject SAPLINGS_NATIVE_BROKER_SIGNING_KEY (32 random bytes as lowercase hex) and SAPLINGS_GOVERNED_STORAGE_TOKEN (independent random token, 32–256 URL-safe characters) from a secret manager. Run:

```sh
node console/storage-broker/server.mjs
node --test console/storage-broker/native-broker.test.mjs
```

The broker listens on 127.0.0.1:8791 (SAPLINGS_NATIVE_BROKER_PORT overrides the port). Configure TLS proxy forwarding /governed only from the authorized Starter service and /storage/* for signed data requests, strip application cookies/authorization from data requests, do not log signed URLs, enforce request limits and authentication/network policy. Do not expose the raw loopback server publicly. No automatic CORS allowance is provided. Configure Starter SAPLINGS_GOVERNED_STORAGE endpoint as the HTTPS /governed route; the two origin fields must match native config. New enrollment rejects nonempty namespaces until an explicit adoption. Keep the database, WAL and receipts durable; plan backup/restore and signed capability revocation during disaster recovery before any production activation.

The control token authenticates the trusted application service; actor labels are supplied by that service, not end users. Upload transfer is PUT with exactly the returned content-type and if-none-match: * and the reserved byte count. Download is GET with no application credentials. Direct native service tests exercise the data endpoints over loopback HTTP; actual ingress/TLS, CORS and browser integration remain acceptance gates.

### Historical inventory and coordinated quota migration

Host-only maintenance functions are intentionally not exposed as HTTP mutation routes. Take a backup, stop all Starter writers and recovery workers, revoke unmanaged legacy write access, verify source versions, sizes, media types and hold/retention evidence, and keep the broker frozen throughout migration. Do not use caller-supplied snapshots as authority.

1. Open the native broker against the exact private database and trusted configuration. freezeInventory() expires terminal grants, rejects active grants, freezes mutations and produces a deterministic evidence digest after rehashing actual bytes. The migration boundary is at most 1,000 objects and 64 MiB verified bytes; larger datasets need a separately designed offline migration.
2. For an unused frozen namespace, importInventory(frozenDigest, entries, reviewedManifestDigest) imports the reviewed actual byte arrays, never overwrites, preserves version and protection, checks exact hash and native quota, and returns a new frozen inventory. The reviewed digest is SHA-256 over the JSON array sorted by key, each row in exact field order key, domain, version, bytes, contentType, sha256, legalHold, retainedUntil. Source versions must be unique in this provider; incompatible legacy inventories fail closed. The reviewed S3 extractor and import coordinator below provide the supported Starter legacy-key path.
3. In the trusted Starter maintenance host, call reviewNativeInventoryMigration with an authenticated storage:inventory:propose principal, exact binding target and callback that reads the same live frozen broker (frozenInventory). A different storage:inventory:approve principal calls applyNativeInventoryMigration with the persisted review and exact digest. It verifies native/ledger snapshot, rejects outstanding operations and conflicting objects, preserves existing metadata/history, creates only missing rows, recomputes five usage counters and records an audit event. The SDK historical collection scan is capped at 4,000 records per collection. Do not treat an arbitrary file as native evidence.
4. For quota changes to an enrolled namespace: keep both application and native broker quiesced, review and apply the existing independent SDK quota migration and the host-only native migrateQuota against the frozen native digest. Both use the same quota digest algorithm and reject limits below usage. Close old broker handles and reopen with the exact new limits; old handles fail policy checks. There is no distributed transaction across the two databases: never unfreeze until both policies, ledger and actual inventory match. On interruption, leave the broker frozen and resolve the reviewed state before retrying.
5. Verify exact parity, then call resumeInventory with the current frozen digest and restart the application/recovery workers. Preserve receipt history and the source backup. Never unfreeze merely because one side of migration succeeded.

Native terminal upload evidence is a durable completed grant or an expired, permanently fenced grant; native deletion evidence is an exact operation/key/version receipt written atomically with the delete. A recovery observation may atomically fence a not-yet-dispatched operation while the exact object is still present; a later dispatch cannot delete it. Missing object without a receipt remains unknown. Direct database writers, root-level tampering, clock drift, rollback to older backups, large-scale retention, AWS S3 native Object Lock, distributed service identity and HA acceptance remain outside this reference implementation. Keep production disabled until verified.

## Legacy S3 extraction and one-way Starter cutover (PR #100)

The source maintenance path is read-only: `templates/starter/backend/src/deployment/providers/storage-legacy-s3.ts` exports `extractLegacyStarterInventory(client,{bucket,expectedBucketOwner,tenantId})`. Supply a trusted AWS SDK S3 client with read-only permissions for the exact expected account, bucket and tenant prefix; source credentials must not have write/delete privileges. It enumerates current objects under the actual SDK tenant prefix, rejects unknown key layouts, checks ETag and version before/during/after the streamed read, hashes the bytes, checks Object Lock and obtains explicit legal hold/retention evidence when enabled. A missing bucket lock configuration is accepted only for the documented AWS error; unexpected denial or ambiguity fails closed. The bounds are 1,000 current objects, 64 MiB total and 10 MiB per object. Historical noncurrent versions and delete markers stay in the original retained source; this is not full S3 version-history or WORM migration. For an unversioned/null-version object, the exact ETag, bytes, source key and source identity are bound to a deterministic alias; source freeze is mandatory. Preserve the reviewed manifest and source backup under their original protections. Unsupported layouts, media types, lock responses, large inventories or incompatible source policies require separate reviewed migration; do not weaken the checks.

Legacy Starter keys `starter/<actor>/<uuid>.txt` become `documents/legacy/<base64url(actor)>/<uuid>.txt`. Source key/version and target alias are retained in the exact source manifest. Configure each owner with native documents/head/download access before creating the target binding; import fails if an owner has no explicit native read rule. Nonowners cannot obtain content even with generic domain access. For independently reviewed deletion, a designated native actor rule may explicitly include `legacyOwners: ["owner-id"]` and the relevant head/delete/inspect actions; that delegation permits review metadata, not download or upload. The legacy owner namespace is reserved. The SDK application also checks ownership for legacy read/write/propose actions. Existing actor-policy bindings are immutable: provision reviewed rules before enrollment; do not edit a live binding or broaden access to make an import succeed.

Operational order (trusted host only, no HTTP maintenance mutation endpoint):

1. Stop and drain all legacy and governed writers/workers, revoke legacy external IAM write/delete and outstanding direct capabilities, stop old binaries, retain a source backup and verify exact frozen tenant scope. Two consistent scans detect drift but do not prove IAM exclusivity. The source remains under its original retention and legal hold; never delete it as part of this workflow.
2. Freeze an unused target native broker with the exact destination scope and quota, then use `reviewLegacyS3Import(store,proposer,broker,extract)` from `storage-legacy-import.ts`, where `extract` is a trusted callback invoking the extractor. Review the persisted exact source and target manifests. A separate authorized `storage:inventory:approve` principal calls `applyLegacyS3Import(store,approver,broker,extract,review,review.reviewDigest)`. It re-extracts and validates the same source, expiry, target freeze identity and quota; stages exact bytes in the broker and records a durable receipt/audit. A crash after native import but before application commit can acknowledge matching frozen bytes without rewriting them, within the still-valid review; otherwise leave frozen and reconcile. No distributed transaction across stores is claimed.
3. Use existing `reviewNativeInventoryMigration` and `applyNativeInventoryMigration` with separate authorized principals to adopt the frozen native inventory into the governed SDK ledger, verify exact bytes/count/versions, and coordinate any approved quota migration. Keep the target frozen until both stores match; then resume by exact digest. Do not use the staged import receipt alone to enable serving.
4. Remove `S3_BUCKET` and old direct-storage configuration from the deployment, enable only the governed broker settings, and restart the new release. New legacy adapter operations check the durable binding inside the same tenant transaction; the direct SDK in-memory fallback is explicitly disabled, legacy signing is guarded, and simultaneous legacy S3/native configuration fails startup. A durable governed binding also denies restart without broker configuration. This is an intentional one-way cutover, not automatic legacy UI/API redirection. Use governed storage routes and reviewed target keys. Old binaries, externally issued credentials and existing S3 links require operational revocation; this code cannot revoke third-party IAM. Verify negative bypass cases, multi-replica concurrency, backup/restore, TLS/browser and exact post-cutover ledger/provider parity before enabling production.

Existing unbound legacy deployments can still use their legacy S3 provider until a reviewed cutover. The bounded native service is not a distributed S3 replacement, privileged-admin WORM service, or a certified production provider. Actual AWS/source IAM and live acceptance are separate gates.
