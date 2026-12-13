import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { type consoleApi, message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

type Scope = { account: string; region: string };
type Graph = {
  nodes: { id: string; kind: string; dependencies: string[] }[];
  edges: { from: string; to: string; resolved: boolean }[];
  truncatedServices: string[];
  complete: boolean;
  checkedAt: string;
};
export function AwsDependencyInventory({ api }: { api: ReturnType<typeof consoleApi> }) {
  const [scopes, setScopes] = useState<Scope[]>([]),
    [selection, setSelection] = useState(''),
    [graph, setGraph] = useState<Graph>();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [loaded, setLoaded] = useState(false);
  async function loadScopes() {
    setBusy(true);
    setError('');
    setGraph(undefined);
    setScopes([]);
    setSelection('');
    setLoaded(false);
    try {
      const result = await api<{ configured: boolean; scopes: Scope[] }>('/aws-inventory');
      setScopes(result.scopes);
      setSelection(result.scopes.length ? '0' : '');
      setLoaded(true);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function loadGraph() {
    const scope = scopes[Number(selection)];
    if (!scope || selection === '') return;
    setBusy(true);
    setError('');
    setGraph(undefined);
    try {
      const query = new URLSearchParams({
        account: scope.account,
        region: scope.region,
        view: 'graph',
      });
      setGraph(await api<Graph>('/aws-inventory?' + query.toString()));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const visibleIds = new Set(graph?.nodes.map((n) => n.id) ?? []);
  return (
    <section aria-label="AWS dependency inventory">
      <h3>AWS dependency inventory</h3>
      <p>
        Read-only graph for one host-authorized account and region. Configured workload links are
        host declarations, not live workload discovery.
      </p>
      <FormError error={error} />
      <Button type="button" disabled={busy} onClick={() => void loadScopes()}>
        Load configured AWS scopes
      </Button>
      {loaded && !scopes.length && <p role="status">No AWS inventory scopes configured.</p>}
      {scopes.length > 0 && (
        <>
          <label>
            Account and region{' '}
            <select
              disabled={busy}
              value={selection}
              onChange={(e) => {
                setSelection(e.target.value);
                setGraph(undefined);
                setError('');
              }}
            >
              {scopes.map((s, i) => (
                <option value={String(i)} key={s.account + ':' + s.region}>
                  {s.account} · {s.region}
                </option>
              ))}
            </select>
          </label>
          <Button
            type="button"
            disabled={busy || selection === ''}
            onClick={() => void loadGraph()}
          >
            Load dependency graph
          </Button>
        </>
      )}
      {graph && (
        <>
          <p role="status">
            {graph.nodes.length} resources · {graph.edges.length} relationships · checked{' '}
            {graph.checkedAt}
          </p>
          {!graph.complete && (
            <p role="status">
              Partial inventory: additional pages exist for {graph.truncatedServices.join(', ')}.
              Unresolved dependencies may be outside the bounded sample.
            </p>
          )}
          <table>
            <caption>Resource dependencies</caption>
            <thead>
              <tr>
                <th>Resource</th>
                <th>Kind</th>
                <th>Depends on</th>
                <th>Evidence</th>
              </tr>
            </thead>
            <tbody>
              {graph.nodes.map((n) => (
                <tr key={n.id}>
                  <td>{n.id}</td>
                  <td>{n.kind}</td>
                  <td>{n.dependencies.join(', ') || '—'}</td>
                  <td>
                    {n.kind === 'configured-workload'
                      ? 'Host binding'
                      : n.dependencies.some((dep) => !visibleIds.has(dep))
                        ? 'Unresolved relationship'
                        : 'Inventory observation'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
