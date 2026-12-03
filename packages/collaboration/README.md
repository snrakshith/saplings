# @saplings/collaboration

Tenant-scoped optimistic document revisions with a pluggable atomic storage contract.

## Usage

```ts
import { createCollaborationService, createMemoryRevisionStore } from '@saplings/collaboration';

const service = createCollaborationService({ store: createMemoryRevisionStore<string>(), authorize, parse: String });
await service.save(actor, { tenantId: 'a', documentId: 'draft' }, 0, 'Hello');
```

A stale write throws RevisionConflict instead of overwriting a newer revision. Authorize every operation with a trusted actor. The in-memory adapter is not durable or bounded; production requires an atomic persistent adapter, transactional authorization where needed, retention and quota policy. This is optimistic document editing, not a CRDT or multiplayer presence system.

## Save optimistic revisions

1. Load the current authorized document revision before editing. Submit the expected revision when saving; on RevisionConflict reload or offer an explicit merge rather than overwriting.
2. Use a durable atomic adapter for deployed workloads. Derive actor and tenant from verified identity and enforce document access for reads and writes.
3. Test simultaneous edits, stale writes, cross-tenant requests and restart behavior. This API is not a real-time CRDT or a multiplayer presence service.
