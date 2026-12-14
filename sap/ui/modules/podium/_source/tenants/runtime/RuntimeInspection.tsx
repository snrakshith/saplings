import { useState, useEffect } from 'react';
import { message, type consoleApi } from '../../api.js';
import { FormError } from '../../forms/FormError.js';
type Kingsman = {
  realm: string;
  state: string;
  issuer: string;
  refreshReuseDetection: string;
  clients: { clientId: string; enabled: boolean; accessType: string; redirectCount: number }[];
};
type Harbor = {
  configDigest: string;
  instance: string;
  windowMinutes: number;
  observedAt: number;
  routes: {
    service: string;
    route: string;
    requests: number;
    errors: number;
    latencyTotalMs: number;
  }[];
};
type Response = { configured: false } | { configured: true; result: Kingsman | Harbor };
export function RuntimeInspection({
  api,
  path,
  view,
}: {
  api: ReturnType<typeof consoleApi>;
  path: string;
  view: 'kingsman' | 'harbor';
}) {
  const [result, setResult] = useState<Response | null>(null),
    [error, setError] = useState(''),
    [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    setResult(null);
    setError('');
    api<Response>(path, 'GET', undefined, undefined, undefined, c.signal)
      .then((r) => {
        if (!c.signal.aborted) setResult(r);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(message(e));
      });
    return () => c.abort();
  }, [api, path, refresh]);
  return (
    <section className="panel">
      <h2>{view === 'kingsman' ? 'Live Kingsman realm' : 'Live Harbor traffic'}</h2>
      <button type="button" onClick={() => setRefresh((n) => n + 1)}>
        Refresh live status
      </button>
      <FormError error={error} />
      {!result && !error && <p>Loading runtime status…</p>}
      {result && !result.configured && <p>No trusted runtime inspection target is configured.</p>}
      {result?.configured &&
        ('realm' in result.result ? (
          <>
            <p>
              Realm: {result.result.realm} · {result.result.state}
            </p>
            <p>Issuer: {result.result.issuer}</p>
            <p>Refresh reuse policy: {result.result.refreshReuseDetection}</p>
            <table>
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Type</th>
                  <th>State</th>
                  <th>Redirects</th>
                </tr>
              </thead>
              <tbody>
                {result.result.clients.map((c) => (
                  <tr key={c.clientId}>
                    <td>{c.clientId}</td>
                    <td>{c.accessType}</td>
                    <td>{c.enabled ? 'Enabled' : 'Disabled'}</td>
                    <td>{c.redirectCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <>
            <p>
              Last {result.result.windowMinutes} minutes · one running gateway instance, not
              cluster-wide
            </p>
            <p>
              Configuration digest: <code>{result.result.configDigest}</code>
            </p>
            <table>
              <thead>
                <tr>
                  <th>Service / route</th>
                  <th>Requests</th>
                  <th>Errors</th>
                  <th>Mean ms</th>
                </tr>
              </thead>
              <tbody>
                {result.result.routes.map((r) => (
                  <tr key={r.service + '/' + r.route}>
                    <td>
                      {r.service} / {r.route}
                    </td>
                    <td>{r.requests}</td>
                    <td>{r.errors}</td>
                    <td>{r.requests ? (r.latencyTotalMs / r.requests).toFixed(1) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ))}
    </section>
  );
}
