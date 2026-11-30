# @saplings/testing

Small, isolated fetch fixtures for exercising HTTP clients without a network.

## Install

```bash
npm install @saplings/testing
```

## Quick start

```ts
import { createMockFetch, jsonResponse } from '@saplings/testing';

const mock = createMockFetch((request) => {
  if (request.method === 'GET' && new URL(request.url).pathname === '/projects')
    return jsonResponse({ items: [] });
  return jsonResponse({ error: 'Not found' }, { status: 404 });
});
const response = await mock.fetch('https://example.test/projects');
console.log(await response.json(), mock.calls.length);
mock.reset();
```

## API and operational notes

Each fixture owns its call history and records method, URL, headers and body. Supply synthetic credentials and tenant data only. The fixture is an in-process fetch stub, not a provider simulator, browser or server integration test.

## Validation

Run the workspace build and `pnpm test` after making changes. Confirm application-specific behavior and accessibility in the consuming environment.

## Route fixtures

```ts
import { createMockRouter, jsonResponse } from '@saplings/testing';

const mock = createMockRouter([
  { method: 'GET', path: '/api/projects', handler: () => jsonResponse({ items: [] }) },
]);
const response = await mock.fetch('https://example.test/api/projects');
```

Routes match the method and pathname exactly. Unmatched calls return 404;
requests never fall through to the network. Inspect `mock.calls` and reset it
between tests.

`createMockAuthAdapter({ authenticate })` supplies an isolated in-memory
authentication fixture compatible with the React auth controller. Use synthetic
credentials only; the fixture is not an identity server.

## Test session changes through HTTP

```ts
import { createSessionFixture } from '@saplings/testing';
import { createStarterSessionClient } from '@saplings/client';

const anonymous = { profile: 'local', signedIn: false, consent: false,
  canReadActivity: false, canOperate: false };
const fixture = createSessionFixture({
  anonymous,
  authenticate: input => input && typeof input === 'object' && 'token' in input &&
    input.token === 'fixture' ? { ...anonymous, signedIn: true } : null,
});
const client = createStarterSessionClient({ baseUrl: 'https://app.test', fetch: fixture.fetch });
await client.change({ token: 'fixture' });
await client.change({ logout: true });
```

Create one fixture per simulated browser. Invalid credentials return HTTP 401. The fixture records request bodies in memory, so use synthetic credentials.
