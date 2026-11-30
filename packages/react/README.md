# @saplings/react

React context bindings for application session, permissions and feature flags.

## Install

```bash
npm install @saplings/react react
```

## Quick start

```tsx
import { SaplingsProvider, usePermission, useFeatureFlag } from '@saplings/react';

function Dashboard() {
  const canEdit = usePermission('project:write');
  const showReports = useFeatureFlag('reports');
  return <div>{canEdit && 'Editor'} {showReports && 'Reports'}</div>;
}
const tree = <SaplingsProvider value={{
  session: { userId: 'u1', tenantId: 't1', permissions: ['project:write'] },
  flags: { reports: true },
}}><Dashboard /></SaplingsProvider>;
```

## API and operational notes

The application supplies verified session data and flag decisions. Missing sessions and flags fail closed in the hooks. These hooks only control presentation: the backend must independently authorize every operation. The provider does not implement login, session refresh, or flag fetching.

## Validation

Run the workspace build and `pnpm test` after making changes. Confirm application-specific behavior and accessibility in the consuming environment.

## Loading application data

```tsx
import { useCallback } from 'react';
import { useAsyncResource } from '@saplings/react';

function Profile() {
  const load = useCallback(async (signal: AbortSignal) => {
    const response = await fetch('/api/profile', { signal });
    if (!response.ok) throw new Error('Profile unavailable');
    return response.json() as Promise<{ name: string }>;
  }, []);
  const state = useAsyncResource(load);
  return <p>{state.status === 'ready' ? state.data.name : state.status}</p>;
}
```

Pass a stable loader. The hook aborts on unmount or loader change and ignores
superseded results. Authentication, data validation, retries and cache policy
belong to the application.

## Authentication lifecycle

`createAuthController(adapter)` coordinates refresh, sign-in and sign-out,
cancelling superseded operations and ignoring stale completions. The application
must supply an adapter backed by its own verified identity service, secure
cookies, refresh policy and CSRF protection. Subscribe to state changes and
dispose the controller when it is no longer needed. A failed sign-out clears the
local session and reports an error; revoke the server session separately.
