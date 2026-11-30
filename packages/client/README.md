# @saplings/client

Typed, application-defined JSON endpoints for browser and Node fetch clients.

## Install

```bash
npm install @saplings/client
```

## Quick start

```ts
import { createClient, type Endpoint } from '@saplings/client';

type Project = { id: string };
const getProject: Endpoint<string, Project> = {
  method: 'GET',
  path: (id) => `/api/projects/${encodeURIComponent(id)}`,
  parse(value) {
    if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string')
      throw new Error('Invalid project response');
    return { id: value.id };
  },
};
const client = createClient({ baseUrl: 'https://api.example.com' });
const project = await client.request(getProject, 'project-1');
```

## API and operational notes

Request paths must remain on the configured origin and redirects are rejected. The supplied parser must validate response data. Configure authentication, CSRF protection, cross-origin credentials, retries and API policy in the consuming application. Requests time out after 12 seconds by default and support AbortSignal. Errors expose the HTTP status, not response bodies.

## Validation

Run the workspace build and `pnpm test` after making changes. Confirm application-specific behavior and accessibility in the consuming environment.

## Query parameters

```ts
import { withQuery } from '@saplings/client';
const path = withQuery('/api/projects', { query: 'design & research', page: 0 });
```

Query values are URL-encoded; null and undefined values are omitted. Choose
retry, caching, CSRF and authentication behavior explicitly for your API.

Use `getHeaders(signal)` to resolve short-lived authorization or CSRF headers
for each request. Dynamic headers override static headers. The callback receives
the request cancellation signal; it must avoid logging credentials. The client
does not automatically retry unsafe operations.
