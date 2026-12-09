import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ManagedConsoleGrant, ManagedConsoleGrantInput } from '@saplings/types/console';
import type { ProjectSummary } from '../../../contracts.js';
import { environments } from '../../../environments.js';
import { type consoleApi, message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

export function OperatorGrants({
  api,
  projects,
}: {
  api: ReturnType<typeof consoleApi>;
  projects: ProjectSummary[];
}) {
  const [grants, setGrants] = useState<ManagedConsoleGrant[]>([]);
  const [label, setLabel] = useState('');
  const [role, setRole] = useState<ManagedConsoleGrantInput['role']>('viewer');
  const [selected, setSelected] = useState<string[]>([]);
  const [scopes, setScopes] = useState<string[]>(['staging']);
  const [ttl, setTtl] = useState(24);
  const [issued, setIssued] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    api<ManagedConsoleGrant[]>('/operator-grants').then(
      (result) => {
        if (active) setGrants(result);
      },
      (cause) => {
        if (active) setError(message(cause));
      },
    );
    return () => {
      active = false;
    };
  }, [api]);

  async function refresh() {
    setGrants(await api<ManagedConsoleGrant[]>('/operator-grants'));
  }

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
      await refresh();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <h1>Managed operator grants</h1>
      <p>
        Issue local delegated console credentials with explicit scopes and expiry. These are not
        application API keys or identity-provider users. Existing host-configured grants are
        unchanged.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setIssued('');
          void run(async () => {
            const result = await api<{ token: string }>('/operator-grants', 'POST', {
              label,
              role,
              projects: selected,
              environments: scopes,
              ttlHours: ttl,
            });
            setIssued(result.token);
            setLabel('');
          });
        }}
      >
        <fieldset disabled={busy}>
          <label className="field">
            Grant label
            <input
              required
              maxLength={100}
              value={label}
              onChange={(event) => setLabel(event.target.value)}
            />
          </label>
          <label className="field">
            Delegated role
            <select
              value={role}
              onChange={(event) => {
                const value = event.target.value;
                if (value === 'viewer' || value === 'editor' || value === 'operator')
                  setRole(value);
              }}
            >
              <option value="viewer">Viewer</option>
              <option value="editor">Editor</option>
              <option value="operator">Operator</option>
            </select>
          </label>
          <label className="field">
            Granted projects
            <select
              multiple
              required
              value={selected}
              onChange={(event) =>
                setSelected(Array.from(event.target.selectedOptions, (option) => option.value))
              }
            >
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Granted environments
            <select
              multiple
              required
              value={scopes}
              onChange={(event) =>
                setScopes(Array.from(event.target.selectedOptions, (option) => option.value))
              }
            >
              {[...environments, 'shared', 'default'].map((scope) => (
                <option key={scope}>{scope}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Lifetime (hours)
            <input
              type="number"
              required
              min={1}
              max={2160}
              value={ttl}
              onChange={(event) => setTtl(Number(event.target.value))}
            />
          </label>
          <Button type="submit" disabled={!label.trim() || !selected.length || !scopes.length}>
            Issue grant
          </Button>
        </fieldset>
      </form>
      {issued && (
        <div className="panel">
          <p role="status">Copy this credential now; it cannot be recovered later.</p>
          <label className="field">
            One-time credential
            <input readOnly value={issued} />
          </label>
          <Button type="button" onClick={() => setIssued('')}>
            Hide credential
          </Button>
        </div>
      )}
      <FormError error={error} />
      <Button type="button" disabled={busy} onClick={() => void run(async () => {})}>
        Refresh grants
      </Button>
      {grants.map((grant) => (
        <section key={grant.id} className="panel">
          <h3>
            {grant.label} — {grant.role}
          </h3>
          <p>
            Projects: {grant.projects.join(', ')} · Environments: {grant.environments.join(', ')}
          </p>
          <p>
            Expires: {new Date(grant.expiresAt).toLocaleString()} ·{' '}
            {grant.revokedAt ? 'Revoked' : grant.expiresAt <= Date.now() ? 'Expired' : 'Active'}
          </p>
          {!grant.revokedAt && grant.expiresAt > Date.now() && (
            <Button
              type="button"
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    'Rotate this credential? The current token stops working immediately.',
                  )
                ) {
                  setIssued('');
                  void run(async () => {
                    const result = await api<{ token: string }>(
                      '/operator-grants/' + grant.id + '/rotate',
                      'POST',
                      { revision: grant.revision },
                    );
                    setIssued(result.token);
                  });
                }
              }}
            >
              Rotate credential
            </Button>
          )}
          {!grant.revokedAt && (
            <Button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm('Revoke this delegated credential?'))
                  void run(async () => {
                    await api('/operator-grants/' + grant.id + '/revoke', 'POST', {});
                  });
              }}
            >
              Revoke grant
            </Button>
          )}
        </section>
      ))}
    </section>
  );
}
