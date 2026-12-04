# @saplings/types

Dependency-free, type-only public contracts for Saplings runtime packages, providers, infrastructure and application consumers. Implementations and runtime validation remain in their owning packages.

## Architecture and ownership

Consumers import from the root or focused subpaths. The package has no runtime dependency on SDK, infra, Express, React, cloud SDKs or Node-specific APIs. TypeScript erases the contracts at runtime.

| Subpath | Contracts |
| --- | --- |
| core | Actor context, resource records, cursor and tenant-aware store |
| providers | Storage, notifications, payments, authentication, telemetry and feature adapters |
| infra | Workload, deployment state, provider and store |
| security | HTTP contracts, defender rules, rate state and runtime policy |
| observability | Structured log events and logger options |
| adapters | Queue and analytics contracts |
| console | Projects, session roles and audit events |

## Usage

```ts
import type { ActorContext } from '@saplings/types/core';
import type { DeploymentTarget } from '@saplings/types/infra';

const actor: ActorContext = { tenantId: 'tenant-a', actorId: 'operator-a' };
const target: DeploymentTarget = {
  project: 'portal',
  environment: 'staging',
  namespace: 'portal',
  name: 'api',
};
```

Existing published SDK and infrastructure type exports point to these same declarations. New integration code should import type contracts from the canonical package when it does not need runtime functionality. Runtime classes, provider-specific configuration and SDK composition types stay in their owners. SDK runtime environments include test; infrastructure environments include staging. Do not merge these distinct semantics.

## Contribution rules

Move a contract only when it has a clear cross-package consumer or provider boundary. Use type-only imports, preserve existing shapes, and never import higher-level runtime packages or add runtime validators here. Validate untrusted values in the owning runtime. Add compile-time compatibility and dependency-boundary tests for every migration. Use Changesets only for directly affected published packages.
