import { useCallback, useState, useSyncExternalStore } from 'react';
import { Button } from '@saplings/murphi-ui';
import { createStore } from '../../../../../packages/state/src/store.js';
import { useAsyncResource } from '../../../../../packages/react/src/async.js';

type Scenario = 'success' | 'empty' | 'error';
export function StateResourcePlayground() {
  const [store] = useState(() => createStore({ count: 0 }));
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const [scenario, setScenario] = useState<Scenario>('success');
  const [attempt, setAttempt] = useState(0);
  const load = useCallback(
    async (signal: AbortSignal) => {
      await new Promise<void>((resolve, reject) => {
        if (signal.aborted) {
          reject(Error('Cancelled'));
          return;
        }
        const timer = setTimeout(() => {
          signal.removeEventListener('abort', abort);
          resolve();
        }, 150);
        function abort() {
          clearTimeout(timer);
          reject(Error('Cancelled'));
        }
        signal.addEventListener('abort', abort, { once: true });
      });
      if (scenario === 'error') throw Error('Synthetic request failure');
      return scenario === 'empty' ? [] : [{ id: 'demo', name: 'Fixture record', attempt }];
    },
    [scenario, attempt],
  );
  const resource = useAsyncResource(load);
  return (
    <details className="panel">
      <summary>Hooks, state and data-fetching playground</summary>
      <p>
        Actual Saplings store and asynchronous resource hook. No network requests or persisted data.
      </p>
      <p role="status">Store count: {state.count}</p>
      <Button
        type="button"
        onClick={() => store.setState((current) => ({ count: current.count + 1 }))}
      >
        Increment store
      </Button>
      <Button type="button" onClick={() => store.setState({ count: 0 })}>
        Reset store
      </Button>
      <label className="field">
        Fixture response
        <select value={scenario} onChange={(event) => setScenario(event.target.value as Scenario)}>
          <option value="success">Success</option>
          <option value="empty">Empty</option>
          <option value="error">Error</option>
        </select>
      </label>
      <Button type="button" onClick={() => setAttempt((n) => n + 1)}>
        Refetch fixture
      </Button>
      {resource.status === 'loading' ? (
        <p role="status">Loading…</p>
      ) : resource.status === 'error' ? (
        <p role="alert">Fixture request failed.</p>
      ) : resource.status === 'ready' ? (
        resource.data.length ? (
          <pre>{JSON.stringify(resource.data, null, 2)}</pre>
        ) : (
          <p role="status">No results.</p>
        )
      ) : null}
    </details>
  );
}
