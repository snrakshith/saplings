import { useState } from 'react';
import type { ConsoleSession } from '../../../contracts.js';
import { message, type consoleApi } from '../../api.js';
type Plugin = {
  id: string;
  version: string;
  digest: string;
  permissions: string[];
  dependencies: Record<string, string>;
  compatible: boolean;
  state: { revision: number; state: string; reviewer: string } | null;
};
type Inventory = {
  plugins: Plugin[];
  audit: Record<string, unknown>[];
  indexes: {
    id: string;
    provider: string;
    job: {
      revision: number;
      status: string;
      processed: number;
      total: number;
      freshAt: number | null;
      error: string | null;
    } | null;
  }[];
};
export function IntegrationToolsWorkspace({
  api,
  operator,
  endpoint,
}: {
  api: ReturnType<typeof consoleApi>;
  operator: ConsoleSession;
  endpoint: string;
}) {
  const [data, setData] = useState<Inventory>();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [query, setQuery] = useState(''),
    [limit, setLimit] = useState(10),
    [result, setResult] = useState<unknown>();
  const review = ['admin', 'editor'].includes(operator.role),
    manage = ['admin', 'operator'].includes(operator.role);
  async function load() {
    setData(await api<Inventory>(endpoint));
  }
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function mutation(action: string, body: unknown) {
    setResult(undefined);
    await api(endpoint + '/' + action, 'POST', body);
    await load();
  }
  const pluginBody = (p: Plugin) => ({
    id: p.id,
    version: p.version,
    digest: p.digest,
    expected: p.state?.revision ?? 0,
  });
  return (
    <section aria-label="Plugin and search governance">
      <h3>Trusted plugins and local search indexes</h3>
      <p>
        Host-installed local capabilities only; no remote code installation or live search-provider
        claims.
      </p>
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={busy}>
        <legend>Integration inventory</legend>
        <button type="button" onClick={() => void run(load)}>
          Load integration inventory
        </button>
        {data?.plugins.map((p) => (
          <section key={p.id}>
            <h4>
              {p.id} · {p.version}
            </h4>
            <p>
              {p.state?.state ?? 'not reviewed'} ·{' '}
              {p.compatible ? 'dependencies compatible' : 'dependencies unavailable'}
            </p>
            <p>
              Permissions: {p.permissions.join(', ')} · Dependencies:{' '}
              {Object.entries(p.dependencies)
                .map(([id, v]) => id + '@' + v)
                .join(', ') || 'none'}
            </p>
            <p>
              Manifest digest: <code>{p.digest}</code>
            </p>
            {review && p.state?.state !== 'active' && (
              <button
                type="button"
                onClick={() => void run(() => mutation('review-plugin', pluginBody(p)))}
              >
                Review manifest
              </button>
            )}
            {manage &&
              p.state?.state === 'reviewed' &&
              p.state.reviewer !== operator.id &&
              p.compatible && (
                <button
                  type="button"
                  onClick={() => void run(() => mutation('activate-plugin', pluginBody(p)))}
                >
                  Activate exact version
                </button>
              )}
            {manage && p.state?.state === 'active' && (
              <>
                <button
                  type="button"
                  onClick={() => void run(() => mutation('revoke-plugin', pluginBody(p)))}
                >
                  Revoke
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void run(async () => {
                      setResult(
                        await api(endpoint + '/invoke-plugin', 'POST', {
                          id: p.id,
                          version: p.version,
                        }),
                      );
                    })
                  }
                >
                  Run read-only plugin
                </button>
              </>
            )}
          </section>
        ))}
        {data && (
          <details>
            <summary>Latest 100 plugin audit events</summary>
            <pre>{JSON.stringify(data.audit, null, 2)}</pre>
          </details>
        )}
        {data?.indexes.map((index) => (
          <section key={index.id}>
            <h4>
              {index.id} · {index.provider}
            </h4>
            <p>
              {index.job?.status ?? 'not built'} · {index.job?.processed ?? 0}/
              {index.job?.total ?? 0} indexed · Freshness{' '}
              {index.job?.freshAt ? new Date(index.job.freshAt).toISOString() : 'not available'}
            </p>
            {index.job?.error && <p role="alert">{index.job.error}</p>}
            {manage && index.job?.status !== 'building' && (
              <button
                type="button"
                onClick={() =>
                  void run(() =>
                    mutation('rebuild-index', { id: index.id, expected: index.job?.revision ?? 0 }),
                  )
                }
              >
                {index.job?.status === 'failed' ? 'Retry rebuild' : 'Create or rebuild index'}
              </button>
            )}
            {manage && index.job?.status === 'building' && (
              <button
                type="button"
                onClick={() =>
                  void run(() =>
                    mutation('advance-index', { id: index.id, expected: index.job?.revision }),
                  )
                }
              >
                Process next 25 documents
              </button>
            )}
            <label className="field">
              Query
              <input value={query} maxLength={200} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <label className="field">
              Result limit
              <input
                type="number"
                min={1}
                max={50}
                value={limit}
                onChange={(e) => setLimit(Number(e.target.value))}
              />
            </label>
            <button
              type="button"
              onClick={() =>
                void run(async () => {
                  setResult(
                    await api(endpoint + '/query-index', 'POST', {
                      id: index.id,
                      text: query,
                      limit,
                    }),
                  );
                })
              }
            >
              Search scoped index
            </button>
          </section>
        ))}
      </fieldset>
      {result !== undefined && (
        <pre aria-label="Integration result">{JSON.stringify(result, null, 2)}</pre>
      )}
    </section>
  );
}
