import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ConsoleSession, EnvironmentPlatformDraft } from '../../../contracts.js';
import type { GatewayConfig } from '@saplings/sdk/harbor';
import { type consoleApi, message } from '../../api.js';
type Route = {
  service: string;
  route: string;
  methods: string[];
  paths: string[];
  policies: { name: string; enabled: boolean }[];
};
type Preview = { revision: number; digest: string; routes: Route[]; applied: false };
type Inventory = {
  revision: number;
  digest: string | null;
  routes: Route[];
  review: {
    revision: number;
    digest: string;
    requestedBy: string;
    rollback: number | null;
    routes: Route[];
  } | null;
  history: {
    revision: number;
    digest: string;
    actor: string;
    at: number;
    rollback: number | null;
  }[];
  metrics: { route: string; requests: number; errors: number; latencyTotalMs: number }[];
};
type Status = { configured: boolean; mode?: 'mock' | 'live'; inventory?: Inventory };
function Routes({ routes }: { routes: Route[] }) {
  return routes.length ? (
    <table>
      <caption>Route and policy inventory</caption>
      <thead>
        <tr>
          <th>Service / route</th>
          <th>Paths</th>
          <th>Methods</th>
          <th>Policies</th>
        </tr>
      </thead>
      <tbody>
        {routes.map((r) => (
          <tr key={r.route}>
            <td>
              {r.service} / {r.route}
            </td>
            <td>{r.paths.join(', ')}</td>
            <td>{r.methods.join(', ') || 'Any'}</td>
            <td>
              {r.policies.map((p) => p.name + (p.enabled ? '' : ' (disabled)')).join(', ') ||
                'None'}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  ) : (
    <p>No routes in this revision.</p>
  );
}
export function HarborRuntimeWorkspace({
  api,
  path,
  platformPath,
  operator,
}: {
  api: ReturnType<typeof consoleApi>;
  path: string;
  platformPath: string;
  operator: ConsoleSession;
}) {
  const [state, setState] = useState<Status>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [review, setReview] = useState<{ preview: Preview; config: GatewayConfig }>(),
    [prior, setPrior] = useState('');
  useEffect(() => {
    let active = true;
    void api<Status>(path).then(
      (v) => {
        if (active) setState(v);
      },
      (e) => {
        if (active) setError(message(e));
      },
    );
    return () => {
      active = false;
    };
  }, [api, path]);
  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const refresh = async () => {
    setState(await api<Status>(path));
    setReview(undefined);
  };
  const i = state?.inventory,
    editor = ['admin', 'editor'].includes(operator.role),
    approver = ['admin', 'operator'].includes(operator.role);
  return (
    <section className="panel" aria-label="Harbor runtime policies">
      <h2>Harbor runtime policies</h2>
      <p>Saved configuration is not applied runtime state. A dry run never changes traffic.</p>
      <Button type="button" disabled={busy} onClick={() => void run(refresh)}>
        Refresh Harbor runtime
      </Button>
      {error && <p role="alert">{error}</p>}
      {!state ? (
        <p role="status">Runtime inventory unavailable until loaded.</p>
      ) : !state.configured || !i ? (
        <p>No Harbor runtime provider configured for this scope.</p>
      ) : (
        <>
          <p>
            {state.mode === 'mock'
              ? 'Mock policy runtime — no listener or live traffic is changed.'
              : 'Host-configured runtime'}
          </p>
          <p>Accepted revision: {i.revision || 'None'}</p>
          <p>
            Digest: <code>{i.digest ?? 'None'}</code>
          </p>
          <Routes routes={i.routes} />
          {editor && !i.review && (
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const { draft } = await api<{ draft: EnvironmentPlatformDraft | null }>(
                    platformPath,
                  );
                  if (!draft) throw Error('Save an environment platform draft first.');
                  const config = draft.config.harbor;
                  const preview = await api<Preview>(path + '/preview', 'POST', {
                    revision: i.revision,
                    config,
                  });
                  setReview({ preview, config });
                })
              }
            >
              Dry run saved Harbor draft
            </Button>
          )}
          {review && (
            <section>
              <h3>Reviewed candidate (not applied)</h3>
              <p>Expected runtime revision: {review.preview.revision}</p>
              <p>
                Review digest: <code>{review.preview.digest}</code>
              </p>
              <Routes routes={review.preview.routes} />
              <Button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await api(path + '/propose', 'POST', {
                      revision: review.preview.revision,
                      config: review.config,
                      digest: review.preview.digest,
                    });
                    await refresh();
                  })
                }
              >
                Request exact policy approval
              </Button>
            </section>
          )}
          {i.review && (
            <section>
              <h3>Pending policy approval</h3>
              <p>
                Requested by {i.review.requestedBy} · expected revision {i.review.revision}
                {i.review.rollback !== null ? ' · rollback to ' + i.review.rollback : ''}
              </p>
              <p>
                <code>{i.review.digest}</code>
              </p>
              <Routes routes={i.review.routes} />
              {approver && i.review.requestedBy !== operator.id && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('Activate this exact reviewed policy revision?'))
                      void run(async () => {
                        await api(path + '/approve', 'POST', {
                          revision: i.review!.revision,
                          digest: i.review!.digest,
                        });
                        await refresh();
                      });
                  }}
                >
                  Approve exact revision
                </Button>
              )}
            </section>
          )}
          {editor && !i.review && i.history.some((h) => h.revision < i.revision) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  await api(path + '/rollback', 'POST', {
                    revision: i.revision,
                    prior: Number(prior),
                  });
                  await refresh();
                });
              }}
            >
              <label>
                Accepted revision to restore
                <select required value={prior} onChange={(e) => setPrior(e.target.value)}>
                  <option value="">Select prior revision</option>
                  {i.history
                    .filter((h) => h.revision < i.revision)
                    .map((h) => (
                      <option key={h.revision} value={h.revision}>
                        {h.revision}
                      </option>
                    ))}
                </select>
              </label>
              <Button type="submit" disabled={busy || !prior}>
                Request rollback review
              </Button>
            </form>
          )}
          <h3>Accepted revision history</h3>
          <ul>
            {i.history.map((h) => (
              <li key={h.revision}>
                Revision {h.revision} · {h.actor} · {new Date(h.at).toISOString()}
                {h.rollback !== null ? ' · restored ' + h.rollback : ''}
              </li>
            ))}
          </ul>
          <h3>Bounded route diagnostics (last 60 minutes)</h3>
          {!i.metrics.length ? (
            <p>No observed traffic metrics.</p>
          ) : (
            <table>
              <caption>Redacted route aggregates</caption>
              <thead>
                <tr>
                  <th>Route</th>
                  <th>Requests</th>
                  <th>Errors</th>
                  <th>Mean latency (ms)</th>
                </tr>
              </thead>
              <tbody>
                {i.metrics.map((m) => (
                  <tr key={m.route}>
                    <td>{m.route}</td>
                    <td>{m.requests}</td>
                    <td>{m.errors}</td>
                    <td>{m.requests ? Math.round(m.latencyTotalMs / m.requests) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}
