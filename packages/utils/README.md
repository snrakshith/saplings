# @saplings/utils

Use typed helpers for collection transforms, dates, identifiers, i18n, and permissions.

## Install

```bash
npm install @saplings/utils
```

## Quick start

```ts
import { chunk, groupBy, nanoid, unique } from '@saplings/utils';

const ids = unique(['draft', 'draft', 'published']);
console.log(chunk(ids, 1));
console.log(groupBy([{ status: 'draft' }, { status: 'published' }], (item) => item.status));
console.log(nanoid());
```

## API and integration

- `chunk(items, size)` splits a list. `unique(items)` deduplicates using JavaScript set semantics. `groupBy(items, keyOf)` groups records by their derived key.
- The root exports named functions and namespaces such as `fp`, `date`, and `permissions`. Check the manifest for supported subpaths before deep-importing.
- Keep server-only helpers in Node.js entry points. Use `@saplings/hooks` for the React hooks library.

Read the [integration guide](https://github.com/snrakshith/saplings/blob/main/docs/UTILITIES_CATALOG.md) for configuration and operational details.

## JSON HTTP client

`createJsonClient` provides a small browser-compatible client with structured HTTP errors, a bounded timeout, and caller cancellation. Applications still own authentication, CSRF policy, validation and retry decisions.

```ts
import { createJsonClient, HttpRequestError } from '@saplings/utils/http';

const request = createJsonClient({ baseUrl: 'https://api.example.com', timeoutMs: 10000 });
try {
  const projects = await request<{ id: string }[]>('/projects');
  console.log(projects);
} catch (error) {
  if (error instanceof HttpRequestError) console.error(error.status);
}
```

Only root-relative paths are accepted. A caller's `AbortSignal` and the timeout both cancel the request. Responses with status 204 or 205 return `undefined`.

## Application adapters (Node.js only)

GraphQL execution and Sharp image transformation formerly shipped as `@saplings/adapter-app`.
Use `@saplings/utils/graphql`, `@saplings/utils/image`, or the combined
`@saplings/utils/adapter-app` entry point. Install the corresponding optional peer dependency
(`graphql` or `sharp`); the browser-safe root is unchanged.

```ts
import { graphqlExecutor } from '@saplings/utils/graphql';
import { SharpTransformer } from '@saplings/utils/image';
```

See the [application adapter migration and integration README](https://github.com/snrakshith/saplings/blob/main/packages/utils/ADAPTER_APP_README.md) for setup, SDK wiring, examples, security and rollback.

## Choose portable and server-only utilities

1. Use collection helpers on already authorized records and preserve application-specific ordering and equality semantics. An identifier helper alone does not enforce uniqueness or permissions.
2. Use explicit Node-only entry points for media or other server dependencies instead of bundling them into browser code. Check package exports before importing a subpath.
3. Use createJsonClient with trusted origins, explicit timeout and cancellation. Keep server-only secrets out of shared utilities.
4. Test empty collections, duplicate keys, invalid input, canceled network requests and the target runtime's import behavior.
