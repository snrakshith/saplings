# @saplings/state

A tiny framework-independent store with subscriptions and selectors.

## Install

```bash
npm install @saplings/state
```

## Quick start

```ts
import { createStore, subscribeSelector } from '@saplings/state';

const store = createStore({ count: 0 });
const unsubscribe = subscribeSelector(store, (s) => s.count, (count) => console.log(count));
store.setState((previous) => ({ count: previous.count + 1 }));
unsubscribe();
```

## API and operational notes

Updates replace state; use immutable values. Subscribers run synchronously. A selector listener runs only when its result changes according to the provided equality function. Persistence is opt-in using a supplied storage adapter. Use the replication API below for cross-tab updates. Avoid storing credentials in browser storage.

## Validation

Run the workspace build and `pnpm test` after making changes. Confirm application-specific behavior and accessibility in the consuming environment.

## Explicit persistence

```ts
import { createStore, persistStore } from '@saplings/state';

const store = createStore({ count: 0 });
const persistence = persistStore(store, {
  storage: localStorage,
  key: 'counter',
  parse(value) {
    if (!value || typeof value !== 'object' || !('count' in value) || typeof value.count !== 'number')
      throw new Error('Invalid saved state');
    return { count: value.count };
  },
});
persistence.hydrate();
persistence.dispose();
```

Hydrate after the browser becomes available. Parse and validate untrusted stored
data; the adapter catches storage and parse failures and invokes `onError`
when supplied. Persistence is synchronous and is not cross-tab synchronization.
Never persist credentials or secrets.

For cross-tab or other external updates, `syncExternalState(store, subscribe,
parse, onError)` accepts an application-owned channel and validates each
serialized update. Unsubscribe when finished. Coordinate ordering and echo
suppression in the channel; this helper does not resolve concurrent edits.

## Synchronize open browser tabs

```ts
import { broadcastStateChannel, replicateStore } from '@saplings/state';

const channel = new BroadcastChannel('project/theme');
const stop = replicateStore(store, crypto.randomUUID(), broadcastStateChannel(channel), parseTheme);
// On unmount
stop();
channel.close();
```

Use a distinct writer ID per tab and scope channel names to the account and store. A logical clock orders updates; writer ID breaks ties. Duplicate or older updates are ignored. The channel delivers changes to open tabs. Hydrate newly opened tabs from persisted state before subscribing. Each update replaces the complete state.

## Manage local UI state

1. Create a store per application instance or SSR request rather than sharing one mutable singleton across users. Subscribe to small derived values with subscribeSelector.
2. Use immutable replacement updates and unsubscribe when the consuming view is disposed. Choose an explicit storage key and parser for optional persistence.
3. On sign-out or tenant switch, clear or isolate user-specific state and avoid storing credentials. Cross-tab replication is not a distributed database.
4. Test no-change selector updates, malformed saved state, concurrent tab updates and teardown.

## Asynchronous persistence

`persistAsyncStore` supports injected asynchronous storage, explicit hydration and ordered
writes. Call hydrate before accepting updates, flush before shutdown when possible, and dispose
on unmount. Unreadable state is not overwritten automatically.

## Local document repository

Use `createAsyncDocumentStore` with an injected asynchronous storage adapter, validated seed and parser. Load once, subscribe to snapshots and call update for serialized mutations. A failed storage write leaves the previous snapshot intact. One repository instance owns a storage key; this is not a multi-process database. Do not store secrets.
