# @saplings/plugins

Versioned registration and permission checks for trusted application-installed plugins.

## Usage

```ts
import { createPluginRegistry } from '@saplings/plugins';

const registry = createPluginRegistry(authorize);
registry.register({ manifest: { id: 'reports', apiVersion: 1, permissions: ['reports.read'] }, execute });
await registry.invoke({ tenantId: 'a', actorId: 'user' }, 'reports', {});
```

The authorizer must use verified actor context. Every invocation requires an invoke grant and every declared permission. Revocation prevents future calls and checks again before dispatch. Already-running code is not interrupted. Registered functions run in the host process; do not load untrusted code. Isolation and marketplace lifecycle are not implemented.

## Artifact signature verification

`verifyPluginArtifact(bytes, signed, publicKey)` verifies an Ed25519 signature and SHA-256 digest. The signed UTF-8 message is JSON encoding of `['saplings-plugin-v1', id, apiVersion, sortedPermissions, sha256]`. The caller must pin trusted publisher keys, implement revocation, and load exactly the verified bytes without a time-of-check/time-of-use race. Signature verification does not sandbox code or automatically register it.

## Adopt a trusted extension

1. Register only reviewed host-controlled plugin code with a stable ID, API version and minimum permissions. Validate plugin inputs in the host and verify actor grants on each call.
2. Pin publisher keys for signed artifacts and load the exact verified bytes. An approved signature does not isolate code or guarantee safe behavior.
3. Test missing grants, revocation, incompatible versions and modified artifacts. Use a separate isolation boundary for untrusted extensions.
