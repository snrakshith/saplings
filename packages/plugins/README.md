# @saplings/plugins

Versioned registration and permission checks for trusted application-installed plugins.

## Usage

```ts
import { createPluginRegistry } from '@saplings/plugins';

const registry = createPluginRegistry(authorize);
registry.register({ manifest: { id: 'reports', apiVersion: 1, permissions: ['reports.read'] }, execute });
await registry.invoke({ tenantId: 'a', actorId: 'user' }, 'reports', {});
```

The authorizer must use verified actor context. Every invocation requires an invoke grant and every declared permission. Revocation prevents future calls and checks again before dispatch. Already-running code is not interrupted. Registered functions run in the host process; do not load untrusted code. Signed distribution, isolation and marketplace lifecycle are not implemented.
