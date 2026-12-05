# @saplings/types

Dependency-free, type-only public contracts for Saplings runtime packages, providers, infrastructure and application consumers. Implementations and runtime validation remain in their owning packages.

## Architecture and ownership

Consumers import from the root or focused subpaths. The package has no runtime dependency on SDK, infra, Express, React, cloud SDKs or Node-specific APIs. TypeScript erases the contracts at runtime.

| Subpath | Contracts |
| --- | --- |
| core | Actor context, resource records, cursor and tenant-aware store |
| providers | Storage, notifications, payments, authentication, telemetry and feature adapters |
| infra | Workload, deployment state, providers, secrets, telemetry, ingress, backup and cost inputs |
| security | HTTP contracts, defender rules, rate state and runtime policy |
| observability | Structured log events and logger options |
| adapters | Queue and analytics contracts |
| console | Projects, session roles and audit events |
| ui | Platform-neutral theme, component variants, density and responsive values |
| hooks | Async execution state, fetch options and storage codec |
| utility | Result, Option, Brand, identifiers, deep mappings and generic type utilities |
| client | Endpoint, HTTP client and Starter session contracts |
| forms | Field, validation issue, form schema, state and wizard step |
| state | Frontend stores, persistence and state channels |
| react | Async resource state, verified session and context values |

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

## Frontend contracts

Web and native components share platform-neutral theme and design contracts through ui-core. React-specific props, event handlers, view implementations and native StyleSheet details stay with their owning packages. Hook implementations and state transitions stay in hooks and React. Import these types without installing either UI runtime:

```ts
import type { MurphUITheme, ComponentSize, ResponsiveValue } from '@saplings/types/ui';
import type { AsyncState, StorageCodec } from '@saplings/types/hooks';
import type { FormSchema, ValidationIssue } from '@saplings/types/forms';
import type { Store } from '@saplings/types/state';
import type { Result, DeepPartial } from '@saplings/types/utility';
```

The root exports SDK Store and StorageAdapter; frontend equivalents are named StateStore and StateStorageAdapter at the root, or retain their original names under the state subpath. React resource AsyncState has different status values from the hook invocation state, so it is exported as AsyncResourceState at the root. No forced unification of incompatible meanings is performed. All runtime constructors, validation and behavior remain in owners. Existing SDK, UI-core, hooks, utilities, client, forms, React, state and domain type exports remain source compatible.

## Console management contracts

The `@saplings/types/console` subpath exports type-only managed grant contracts. Runtime operation metadata belongs to `@saplings/catalog`; this package remains dependency-free and has no runtime exports.

`ConsoleWorkspaceContext` describes non-secret project, tenant and environment selection. Runtime validation stays in the owning console and application; no runtime registry is exported here.
