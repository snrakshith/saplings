# Batch 10 coordinator integration patch (not applied)

The isolated commit adds the SDK domain service, route factory and upload request form. `integration.patch` is the unapplied unified diff against the pinned base for the Console proxy, Starter route registration and capability-gated upload form. Apply or reconcile it on the combined branch with `git apply --check console/batch-10/integration.patch` before `git apply console/batch-10/integration.patch`. The factory remains optional and the route fails closed until the coordinator wires the provider. This handoff intentionally leaves shared entry points, auth policy, workflows, manifests, trackers and PR description unchanged. Apply the following changes to the combined branch only after provider and security review.

## Console proxy (console/src/server/routes/services.ts)
In the existing fixed POST section allowlist add:
```diff
@@
     'approvals',
+    'storage-governance',
```
The existing proxy forwards bearer credentials and project/tenant/environment scope. Never forward arbitrary routes. Do not log response links or headers. Restrict access at the application bearer authorization and object policy layers.

## Starter operations router (templates/starter/backend/src/services/operations-routes.ts)
```diff
@@
+import { storageGovernanceRoutes } from './storage-governance-routes.js';
@@
   ai?: ReturnType<typeof consoleAI>,
+  storage?: () => Promise<ReturnType<typeof import('@saplings/sdk/storage').createGovernedStorage> | undefined>,
@@
   function cursor(req: Request) {
```
Insert `router.use(storageGovernanceRoutes(actor, storage ?? (async () => undefined)));` immediately after the existing scoped actor helper, before the cursor helper. Wire the optional storage factory through the Starter caller with the exact runtime SDK store; return undefined if not configured. Add least privilege grants explicitly for storage:write, storage:read, storage:usage, storage:recover, storage:delete:propose, storage:delete:approve, storage:delete:execute; separate proposer and reviewer, deny missing grants. Map domain errors to safe response status codes; do not emit provider details. Scope all keys to the authenticated tenant and existing object policy, including actor ownership rules; the provider maps logical keys to scoped physical keys.

## Console upload UI (console/src/web/services/Operations.tsx)
```diff
@@
+import { StorageUploadRequest } from './StorageUploadRequest.js';
@@
           {section === 'storage-inventory' &&
```
Mount `<StorageUploadRequest request={request} />` inside the storage-inventory workspace after a capability check from the runtime; hide when unauthorized. Add separate controls for download, metadata, usage, deletion proposals, approval and reconciliation only after route/provider acceptance; do not use the generic JSON result viewer for signed URLs. Existing Console CSP blocks arbitrary cross-origin upload; the component displays authorization rather than transferring content. For direct browser transfer, define a reviewed CSP/CORS policy and never forward the Console bearer to the object provider.

## SDK host adapter configuration
Use `createGovernedStorage` from `@saplings/sdk/storage` with the exact SDK transactional store, current access service, object policy, quota config, audit.record with transaction, clock and randomUUID. Cursor configuration uses a separately provisioned 32-byte secret (same across replicas, distinct from other crypto keys); inject `storage.cursorKey` into SDK config, never commit the secret. Rotation invalidates existing cursors. Existing storage provider interface does not prove one-time/create-only upload, version-CAS deletion, or authoritative outcome lookup; implement those advanced operations in a reviewed provider adapter. The existing S3PresignAdapter may be reused only where its constraints satisfy the contract. Do not implement a HEAD-then-unconditional-delete fallback. In production, ensure no alternate upload/delete paths bypass the ledger. Use the same transactional legal-holds collection and prevent retention sweeps from deleting storage ledger records. Existing SDK inventory may include unmanaged objects; migrate them before claiming full usage accounting. Implement a bounded scheduled recovery worker and provider-specific receipt reconciliation. 
