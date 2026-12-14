import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { type consoleApi, message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

type History = {
  items: { revision: number; status: string; requestedBy: string; approvedBy: string | null }[];
  next: string | null;
};
type Health = {
  status: string;
  generation: number | null;
  observedGeneration: number | null;
  desired: number | null;
  ready: number;
  updated: number;
};
type Namespace = { namespace: string; phase: string };
type Remediation = {
  revision: number;
  reason: string;
  requiresApproval: boolean;
  detail: string;
  diff: {
    kind: string;
    name: string;
    action: string;
    fields?: { path: string; change: string }[];
    truncated?: boolean;
  }[];
};
type Rollback = {
  revision: number;
  verified: boolean;
  observedMatch: boolean;
  healthVerified: boolean;
  expectedImage: string;
};

export function InfrastructureDiagnostics({
  api,
  path,
  revision,
  expectedImage,
}: {
  api: ReturnType<typeof consoleApi>;
  path: string;
  revision?: number;
  expectedImage?: string;
}) {
  const [history, setHistory] = useState<History>(),
    [health, setHealth] = useState<Health>(),
    [namespaces, setNamespaces] = useState<Namespace[]>();
  const [remediation, setRemediation] = useState<Remediation>(),
    [rollback, setRollback] = useState<Rollback>();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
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
  async function page(cursor?: string) {
    setHistory(undefined);
    setHistory(
      await api<History>(
        path + '?view=history&limit=25' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''),
      ),
    );
  }
  return (
    <section aria-label="Infrastructure diagnostics">
      <h3>Infrastructure diagnostics</h3>
      <p>
        Read-only evidence for the selected target. Provider observations do not authorize
        deployment.
      </p>
      <FormError error={error} />
      <Button type="button" disabled={busy} onClick={() => void run(() => page())}>
        Load deployment history
      </Button>
      <Button
        type="button"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            setHealth(undefined);
            setHealth(await api<Health>(path + '?view=health'));
          })
        }
      >
        Load workload health
      </Button>
      <Button
        type="button"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            setNamespaces(undefined);
            setNamespaces(await api<Namespace[]>(path + '?view=namespaces'));
          })
        }
      >
        Load configured namespaces
      </Button>
      <Button
        type="button"
        disabled={busy || revision === undefined}
        onClick={() =>
          void run(async () => {
            setRemediation(undefined);
            setRemediation(await api<Remediation>(path + '?view=remediation&revision=' + revision));
          })
        }
      >
        Preview drift remediation
      </Button>
      <Button
        type="button"
        disabled={busy || !expectedImage}
        onClick={() =>
          void run(async () => {
            setRollback(undefined);
            setRollback(
              await api<Rollback>(
                path + '?view=rollback&expectedImage=' + encodeURIComponent(expectedImage ?? ''),
              ),
            );
          })
        }
      >
        Verify observed deployed image
      </Button>
      {history && (
        <>
          <table>
            <caption>Deployment revision history</caption>
            <thead>
              <tr>
                <th>Revision</th>
                <th>State</th>
                <th>Requester</th>
                <th>Reviewer</th>
              </tr>
            </thead>
            <tbody>
              {history.items.map((r) => (
                <tr key={r.revision}>
                  <td>{r.revision}</td>
                  <td>{r.status}</td>
                  <td>{r.requestedBy}</td>
                  <td>{r.approvedBy ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {history.items.length === 0 && <p>No revisions.</p>}
          {history.next && (
            <Button
              type="button"
              disabled={busy}
              onClick={() => void run(() => page(history.next!))}
            >
              Next history page
            </Button>
          )}
        </>
      )}
      {health && (
        <p role="status">
          Workload {health.status} · generation {health.observedGeneration ?? 'unknown'}/
          {health.generation ?? 'unknown'} · ready {health.ready}/{health.desired ?? 'unknown'} ·
          updated {health.updated}
        </p>
      )}
      {namespaces && (
        <ul aria-label="Configured namespaces">
          {namespaces.map((n, i) => (
            <li key={n.namespace + ':' + i}>
              {n.namespace} · {n.phase}
            </li>
          ))}
        </ul>
      )}
      {remediation && (
        <>
          <p>
            {remediation.reason}. {remediation.detail} Independent approval required.
          </p>
          <ul>
            {remediation.diff.map((d, i) => (
              <li key={i}>
                {d.kind}/{d.name} · {d.action}
                {d.fields && d.fields.length > 0 && (
                  <ul>
                    {d.fields.map((f) => (
                      <li key={f.path}>
                        {f.path} · {f.change}
                      </li>
                    ))}
                  </ul>
                )}
                {d.truncated && <span> · additional differences omitted</span>}
              </li>
            ))}
          </ul>
        </>
      )}
      {rollback && (
        <p role="status">
          {rollback.verified
            ? 'Expected deployed image, provider match and workload health verified.'
            : 'Expected image and workload health not independently verified.'}{' '}
          Revision {rollback.revision}.
        </p>
      )}
    </section>
  );
}
