import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message, type consoleApi } from '../../api.js';
type Plan = {
  id: string;
  digest: string;
  revision: number;
  state: string;
  expiresAt: number;
  author: string;
  reviewer?: string;
  summary: { add: number; change: number; destroy: number; replace: number };
};
type Reference = {
  name: string;
  path: string;
  revision: number;
  state: string;
  author: string;
  reviewer?: string;
};
type View = { binding: { workspace: string } | null; plans: Plan[]; references: Reference[] };
export function InfrastructureGovernance({
  api,
  path,
  canPropose,
  canOperate,
}: {
  api: ReturnType<typeof consoleApi>;
  path: string;
  canPropose: boolean;
  canOperate: boolean;
}) {
  const [view, setView] = useState<View>(),
    [name, setName] = useState(''),
    [secretPath, setSecretPath] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const endpoint = path + '/governance';
  async function run(body?: object) {
    setBusy(true);
    setError('');
    try {
      if (body) await api(endpoint, 'POST', body);
      setView(await api<View>(endpoint));
    } catch (e) {
      setError(message(e));
      try {
        setView(await api<View>(endpoint));
      } catch {
        /* retain explicit failure */
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Infrastructure governance">
      <h3>Infrastructure governance</h3>
      <Button disabled={busy} onClick={() => void run()}>
        Load deployment binding and plans
      </Button>
      {error && <p role="alert">{error}</p>}
      {view && (
        <>
          <p>
            {view.binding
              ? 'Bound workspace: ' + view.binding.workspace
              : 'Governance host not configured for this target.'}
          </p>
          <fieldset disabled={busy || !view.binding}>
            <legend>OpenTofu change review</legend>
            {canPropose && (
              <Button onClick={() => void run({ action: 'plan' })}>
                Preview infrastructure changes
              </Button>
            )}
            {view.plans.map((p) => (
              <article key={p.id}>
                <p>
                  {p.state} · revision {p.revision} · expires {new Date(p.expiresAt).toISOString()}
                </p>
                <p>
                  Author: {p.author} {p.reviewer && ' · reviewer: ' + p.reviewer}
                </p>
                <code>{p.digest}</code>
                <p>
                  Add {p.summary.add} · Change {p.summary.change} · Destroy {p.summary.destroy} ·
                  Replace {p.summary.replace}
                </p>
                {canOperate && p.state === 'proposed' && (
                  <Button
                    disabled={p.expiresAt <= Date.now()}
                    onClick={() =>
                      void run({
                        action: 'plan-approve',
                        id: p.id,
                        revision: p.revision,
                        digest: p.digest,
                      })
                    }
                  >
                    Approve exact plan
                  </Button>
                )}
                {canOperate && p.state === 'approved' && (
                  <Button
                    disabled={p.expiresAt <= Date.now()}
                    onClick={() => {
                      if (window.confirm('Apply the independently approved infrastructure plan?'))
                        void run({
                          action: 'plan-execute',
                          id: p.id,
                          revision: p.revision,
                          digest: p.digest,
                        });
                    }}
                  >
                    Execute approved plan
                  </Button>
                )}
                {p.state === 'uncertain' && (
                  <p role="status">Reconcile execution with host; do not retry.</p>
                )}
              </article>
            ))}
          </fieldset>
          <fieldset disabled={busy || !view.binding}>
            <legend>Infisical reference catalog (metadata only)</legend>
            {canPropose && (
              <>
                <label className="field">
                  Reference name
                  <input value={name} onChange={(e) => setName(e.target.value)} />
                </label>
                <label className="field">
                  Reference path
                  <input value={secretPath} onChange={(e) => setSecretPath(e.target.value)} />
                </label>
                <Button
                  disabled={!name || !secretPath}
                  onClick={() =>
                    void run({
                      action: 'reference-propose',
                      name,
                      path: secretPath,
                      revision: view.references.find((r) => r.name === name)?.revision ?? 0,
                    })
                  }
                >
                  Propose reference change
                </Button>
              </>
            )}
            <ul>
              {view.references.map((r) => (
                <li key={r.name}>
                  {r.name} · {r.path} · {r.state} · revision {r.revision}
                  {canOperate && r.state === 'proposed' && (
                    <Button
                      onClick={() =>
                        void run({
                          action: 'reference-approve',
                          name: r.name,
                          path: r.path,
                          revision: r.revision,
                        })
                      }
                    >
                      Approve reference revision
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </fieldset>
        </>
      )}
    </section>
  );
}
