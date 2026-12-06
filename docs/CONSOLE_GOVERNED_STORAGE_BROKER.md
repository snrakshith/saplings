# Governed storage broker deployment contract

This opt-in Starter integration is distinct from the existing S3 storage adapter. Do not activate it until the broker implements and independently demonstrates the full contract below. No live broker is bundled by this change.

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

The internal recovery actor starter-storage-recovery requires broker-side evidence/head access for the exact tenant and namespace only; it must not be authorized to sign or dispatch writes. Application users are not this actor.

## Operational checks

- Verify namespace IAM denies all legacy and direct writers and that the broker cannot cross project, environment or tenant boundaries.
- Use a disposable namespace to validate wrong byte/type uploads, expired and replayed grants, conflicting object versions, legal hold, concurrent delete requests, timeout after side effect, worker restart, database restore and multi-replica quota accounting.
- Keep configuration disabled if any acceptance fails. Removing configuration disables the API and recovery; preserve the durable binding and ledger, resolve pending reservations and claims before planned disablement, and never recreate them from zero.
- Do not use this workflow to import existing objects. A separate migration must establish a complete inventory and reconcile versions and totals without allowing concurrent unmanaged writes.

## Batch 10 policy fencing and upgrade requirements

- Durable Starter with configured ordinary storage requires `SAPLINGS_STORAGE_CURSOR_KEY`, a dedicated random 32-byte lowercase hex secret, identical across replicas and distinct from visitor, encryption, and signing secrets. Missing/malformed key prevents startup with storage. Changing it invalidates earlier inventory cursors; it does not change objects or versions.
- First governed namespace enrollment stores a deterministic quotaDigest of all five domain byte/count limits in the immutable binding. Readiness and each tenant transaction fail closed if identity or digest differs. Existing bindings lacking quotaDigest require separate historical migration; changed limits on an existing digest-bound ledger can use the reviewed, quiesced host-only migration below. There is no automatic policy mutation or backfill. Drain writers/recovery workers, reconcile committed and reserved bytes/counts with provider evidence, review new limits and persist a coordinated migration before restart. Never delete or reset the ledger or binding as a workaround. Native enforcement and exclusive ownership must be independently verified.
- Upload response headers must include exact content-type; optional content-length must equal reserved bytes, optional if-none-match must be '*'. Only explicit checksum headers plus these three fields are accepted. No bearer/security-token/customer-key or arbitrary x-amz headers. Download grants require an empty header map. The broker must still enforce actual byte count/type, create-only and expiry atomically. Console displays signed grants and does not directly transfer bytes. Do not relax CSP or forward Console credentials to the object provider without a separate reviewed transfer design.
- New storage audit records use the standard append-only audit collection. Existing storage-governed-audit records are retained separately; export/reconciliation remains pending. No signed URLs, headers or file contents in these events.
- Deletion review API: POST storage-governance with action 'delete-review' and requestId, then action 'delete-approve', requestId and returned reviewDigest. Digest binds tenant, operation ID, key, version, reason, requester and expiry. SDK direct trusted callers can still use the original approval method; HTTP requires digest. Approval/hold/version/current claim are checked before destructive dispatch. If checks fail before provider call and claim ownership remains exact, restore object ledger readiness and fail the request without releasing quota; drift or missing version requires reconciliation. If a provider method was called, retain ambiguous claim until authoritative terminal evidence; never redispatch blindly.
- Follow-up: actual native broker, historical inventory migration, all-writer quota enforcement, large-scale recovery scheduling, persistent DB fault/hold race and browser/provider acceptance. No production readiness claim.

## Reviewed quota policy migration (host-only)

`templates/starter/backend/src/deployment/providers/storage-quota-migration.ts` provides `reviewStorageQuotaMigration` and `applyStorageQuotaMigration` for an existing, digest-bound ledger. This is not an HTTP endpoint or automatic startup migration. A trusted maintenance host must quiesce writers and workers, reconcile exclusive native inventory, and supply the original binding identity and current/next limit sets. Use separate authorized principals (`storage:quota:propose` and `storage:quota:approve`). The exact five-domain usage snapshot, old/new digest, tenant, requester and expiry are bound to the review digest. Review is persisted as a pending record by the proposer. Apply requires that exact persisted record and consumes it atomically to prevent fabrication and replay; it rechecks the snapshot and old binding under the tenant transaction, rejects outstanding reservations or uncertain deletions, preserves counters and adds an audit event. Old replicas fail their existing digest fence; restart with the reviewed limits. The deletion-ledger scan is bounded to 4,000 records and fails closed beyond the bound. Missing legacy digests, historical backfill, all-writer/native enforcement and actual provider evidence remain separate prerequisites. Run the composition tests before enabling a maintenance host.

## Pending recovery indexes

New governed uploads and executing/reconciling delete claims maintain pending-work collections transactionally. Terminal settlement removes the projection, not authoritative history. The worker prioritizes pending indexes and retains independent bounded historical lanes, deduplicating observations in one tick. Each lane reads at most the configured limit; total work per tick is bounded by four times that limit. Provider evidence is mandatory and unknown outcomes remain pending. Verify persistent restart, replica contention and native receipts before activation.
