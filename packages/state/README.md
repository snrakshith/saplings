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

Updates replace state; use immutable values. Subscribers run synchronously. A selector listener runs only when its result changes according to the provided equality function. The store does not persist data or synchronize across tabs; avoid storing credentials in browser storage.

## Validation

Run the workspace build and `pnpm test` after making changes. Confirm application-specific behavior and accessibility in the consuming environment.
