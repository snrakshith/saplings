# @saplings/uikit

The consolidated application entry point for React hooks, state, query caching, utility functions, schema validation, client services and UI integrations.

> **Status:** starter implementation / MVP. Review the limitations in `docs/ROADMAP.md` before production adoption. This package is not yet security-reviewed or fully parity-tested.

## Unified modules

One package now contains the original React hooks, state and query APIs, the complete ES utility toolkit and foundation schema validator. See [module map and migration guide](./docs/CONSOLIDATION.md) for every entry point, runtime boundary and preserved original file.

```ts
import { v } from "@saplings/uikit/validation";
import { chunk } from "@saplings/uikit/utils";
import { addDays } from "@saplings/uikit/utils/date";
```

For Node-only helpers use `@saplings/uikit/server`; for framework-free validation and utilities use their subpaths rather than the React-dependent root import.

## Existing UI kit modules

The existing modules are available through `@saplings/uikit/client`, `/forms`, `/react`, `/i18n`, `/validations`, `/validations/native`, `/hooks/standard`, `/state/standard`, `/remote-config/browser`, and the Node-only `/remote-config`, `/storage`, `/support` (support is also browser-safe), `/server` and server utility entries. All implementations now live under one src tree and one package manifest. The former module documentation is retained in docs/modules. The storage entry requires the optional SDK peer. See [consolidation decisions](./docs/UIKIT_CONSOLIDATION.md).

## Shared icon geometry

UIKit core includes 600 Lucide-derived icon definitions for custom renderers and tooling. Use `@saplings/uikit/core/icons` for the catalog and `@saplings/uikit/core/icons/house` (or another icon slug) for individual geometry without loading the entire catalog. The existing web and native renderer packages continue to expose their components. See the [icon geometry guide](./docs/modules/core/icons/README.md) and [catalog](./docs/modules/core/icons/ICONS.md).

## Requirements
- Node.js 22+
- React 18.2+ for React hooks, state, query and the root entry; optional for standalone utilities and validation
- TypeScript 5.8+ recommended

## Install locally
```bash
pnpm install
pnpm run build
pnpm test
pnpm run verify
```
Publishable package files are emitted to `dist/`. Install in another project using a registry package once it is published. In the monorepo, install from the root with `pnpm install --frozen-lockfile` and run `pnpm --filter @saplings/uikit run verify`.

## Hooks

```tsx
import { useDebounce, useToggle, useLocalStorage } from "@saplings/uikit/hooks";

function SearchBox() {
  const [value, setValue] = useState("");
  const debounced = useDebounce(value, 250);
  const [open, , toggleOpen] = useToggle();
  const [theme, setTheme] = useLocalStorage("theme", "light");
  return <section>
    <input value={value} onChange={e => setValue(e.target.value)} />
    <p>Search term: {debounced}</p>
    <button onClick={toggleOpen}>{open ? "Close" : "Open"}</button>
    <button onClick={() => setTheme(theme === "light" ? "dark" : "light")}>{theme}</button>
  </section>;
}
```

Included: `useDebounce`, `useDebouncedCallback`, `usePrevious`, `useToggle`, `useLatest`, `useEventListener`, `useMediaQuery`, `useLocalStorage`, `useSessionStorage`, `useOnClickOutside`, `useCopyToClipboard`, `useOnlineStatus`, `useWindowSize`, `useInterval`, `useTimeout`, `useMounted`, `useIsomorphicLayoutEffect`.

## State management

Create a store outside React and select the data needed by a component:

```tsx
import { createStore, useStore } from "@saplings/uikit/state";

type CounterState = { count: number; increment: () => void };
export const counterStore = createStore<CounterState>({
  count: 0,
  increment: () => counterStore.setState(s => ({ count: s.count + 1 }))
});

function Counter() {
  const count = useStore(counterStore, s => s.count);
  const increment = useStore(counterStore, s => s.increment);
  return <button onClick={increment}>Count: {count}</button>;
}
```

`setState` shallow-merges partial state. `subscribe` returns an unsubscribe function. `getState` reads the current state. Use selectors that return stable values; selectors creating a new object/array on every call may cause unnecessary renders and can conflict with `useSyncExternalStore` snapshot expectations.

## Query client and data fetching

```tsx
import { QueryClient, QueryClientProvider, useQuery } from "@saplings/uikit/query";

const queryClient = new QueryClient({ staleTime: 30_000, retry: 1 });
function Users() {
  const query = useQuery({
    queryKey: ["users"],
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/users", { signal });
      if (!response.ok) throw new Error(`Request failed: ${response.status}`);
      return response.json() as Promise<Array<{id:number;name:string}>>;
    }
  });
  if (query.isPending) return <p>Loading…</p>;
  if (query.isError) return <p>Could not load users.</p>;
  return <ul>{query.data?.map(user => <li key={user.id}>{user.name}</li>)}</ul>;
}
export function App() {
  return <QueryClientProvider client={queryClient}><Users /></QueryClientProvider>;
}
```

### Mutations and invalidation
```tsx
import { useMutation, useQueryClient } from "@saplings/uikit/query";

function CreateTodo() {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: async (title: string) => {
      const response = await fetch("/api/todos", {
        method: "POST", headers: {"content-type":"application/json"},
        body: JSON.stringify({title})
      });
      if (!response.ok) throw new Error("Could not create todo");
      return response.json() as Promise<{id:number;title:string}>;
    },
    onSuccess: () => client.invalidateQueries(["todos"])
  });
  return <button disabled={mutation.isPending} onClick={() => mutation.mutate("Read docs")}>
    {mutation.isPending ? "Saving…" : "Create todo"}
  </button>;
}
```

## Query API

- `QueryClient`: `getQueryData`, `setQueryData`, `fetchQuery`, `invalidateQueries`, `removeQueries`, `clear`, `getDefaultOptions`
- `QueryClientProvider`: shares a client with hooks.
- `useQuery`: `queryKey`, `queryFn`, `enabled`, `staleTime`, `gcTime`, `retry`, `retryDelay`, `initialData`, `refetchOnWindowFocus`, `refetchInterval`; result includes `data`, `error`, `status`, `isPending`, `isLoading`, `isFetching`, `isSuccess`, `isError`, `isStale`, `refetch`.
- `useMutation`: `mutationFn`, `onMutate`, `onSuccess`, `onError`, `onSettled`; result includes `data`, `error`, `status`, `isPending`, `mutate`, `mutateAsync`, `reset`.
- Query keys are arrays. Object key fields are sorted for stable hashing. Prefix invalidation/removal uses shallow key-prefix matching.

## Examples and guides
- `examples/basic-app/`: small integration sketch
- `docs/API.md`: API reference and behavior
- `docs/ARCHITECTURE.md`: design and internals
- `docs/TESTING.md`: local verification steps
- `docs/ROADMAP.md`: known gaps and next steps

## Important caveats
This is an educational MVP and not a complete TanStack Query replacement. Before production, address the roadmap items, run tests in your target environments, review SSR behavior and browser storage behavior, and add integration/e2e tests. Do not assume compatibility with TanStack Query APIs.

## Shared design core

Use `@saplings/uikit/core` for the platform-independent theme, palette, spacing, typography, breakpoints, component contracts and contrast helpers shared by Murphi UI and Murph App UI. The subpath does not import React, React Native or Emotion.

```ts
import { createTheme, getSemanticColors, spacingPx } from '@saplings/uikit/core';

const theme = createTheme('dark', { primary: '#2563eb' });
console.log(getSemanticColors(theme).surface, spacingPx(2));
```

The source lives in `src/core/`. See the [design core module guide](./docs/modules/core/README.md).
