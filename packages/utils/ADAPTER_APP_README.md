# Application adapters — GraphQL and image processing

The former `@saplings/adapter-app` package is consolidated into `@saplings/utils`.
There is no separate workspace or new release of the old package. Existing published
versions are unchanged.

## Installation and migration

```bash
npm install @saplings/utils graphql sharp
```

Replace imports from `@saplings/adapter-app` with:

```ts
import { graphqlExecutor, SharpTransformer } from '@saplings/utils/adapter-app';
```

Prefer the individual Node-only entry points if only one provider is needed.
Install `graphql` for `@saplings/utils/graphql` or `sharp` for
`@saplings/utils/image`. Both are optional peer dependencies; the browser-safe
root does not import either library. Do not use these entry points in a browser.

## GraphQL

```ts
import { buildSchema } from 'graphql';
import { graphqlExecutor } from '@saplings/utils/graphql';

const schema = buildSchema('type Query { version: String }');
const executor = graphqlExecutor(schema, 6, 150);
const result = await executor.execute(
  { tenantId: 'tenant-a', actorId: 'operator-a' },
  { query: '{ version }', variables: {} },
);
```

To wire the SDK, use the executor as `services.operations.graphql` in the
existing SDK configuration. Enforce actor, tenant, and operation authorization
inside your schema resolvers. The executor bounds tokens, field depth and field
count; fragments are intentionally disabled. Resolver failures are sanitized.
The executor is not a replacement for request deadlines, rate limiting or
resolver-level authorization.

## Image processing

```ts
import { readFile } from 'node:fs/promises';
import { SharpTransformer } from '@saplings/utils/image';

const transformer = new SharpTransformer();
const bytes = await readFile('input.png');
const output = await transformer.transform(bytes, {
  width: 320,
  height: 240,
  format: 'webp',
});
```

The adapter auto-orients input, preserves aspect ratio, avoids enlargement,
limits decoded input pixels and returns encoded bytes. Enforce upload size,
supported formats, resource limits, concurrency and deployment-image native
binary verification at the application boundary.

## Upgrade and rollback

Upgrade imports and dependencies in the same application release. No data
migration is required. If rollback is necessary, use the previously published
adapter-app version and revert the import change. Test both subpaths in the
actual Node runtime before deploying.

The moved transformer also rejects empty or oversized encoded input (20 MiB),
non-integer or out-of-range dimensions (1–8192), and unsupported output formats.
The GraphQL executor rejects missing actor scope, queries larger than 64 KiB,
and invalid complexity-limit configuration. These bounds are upper limits,
not a substitute for tighter product-specific limits.
