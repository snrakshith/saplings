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
