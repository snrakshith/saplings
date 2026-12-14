import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { environments } from '../../../environments.js';
import type { ProjectSummary } from '../../../contracts.js';
import { message, type consoleApi } from '../../api.js';

type Account = {
  id: string;
  name: string;
  role: string;
  projects: string[];
  environments: string[];
  revision: number;
  expiresAt: number;
  revoked: boolean;
};
export function OrganizationServiceAccounts({
  api,
  organizationId,
  projects,
}: {
  api: ReturnType<typeof consoleApi>;
  organizationId: string;
  projects: ProjectSummary[];
}) {
  const path = '/platform-organizations/' + encodeURIComponent(organizationId) + '/admin';
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [role, setRole] = useState('viewer');
  const [project, setProject] = useState('');
  const [scopes, setScopes] = useState<string[]>(['staging']);
  const [ttlHours, setTtlHours] = useState(24);
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function load(after?: string) {
    const page = await api<{ items: Account[]; next: string | null }>(path, 'POST', {
      action: 'service-account-list',
      ...(after && { after }),
    });
    setAccounts(page.items);
    setNext(page.next);
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setToken('');
    try {
      await action();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  const change = (operation: Record<string, unknown>) =>
    run(async () => {
      const result = await api<{ token?: string }>(path, 'POST', operation);
      if (result.token) setToken(result.token);
      await load();
    });
  return (
    <section className="panel" aria-label="Organization service accounts">
      <h5>Organization service accounts</h5>
      <p>
        Machine tokens are organization-owned and expire automatically. Mutations require fresh MFA.
      </p>
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={busy}>
        <Button type="button" onClick={() => void run(() => load())}>
          Load service accounts
        </Button>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void change({
              action: 'service-account-create',
              name,
              role,
              projects: [project],
              environments: scopes,
              ttlHours,
            });
          }}
        >
          <label className="field">
            Account name{' '}
            <input
              required
              maxLength={100}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="field">
            Project{' '}
            <select required value={project} onChange={(event) => setProject(event.target.value)}>
              <option value="">Select project</option>
              {projects.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Role{' '}
            <select value={role} onChange={(event) => setRole(event.target.value)}>
              <option value="viewer">Viewer</option>
              <option value="editor">Editor</option>
              <option value="operator">Operator</option>
            </select>
          </label>
          <fieldset>
            <legend>Environments</legend>
            {[...environments, 'shared', 'default'].map((scope) => (
              <label key={scope}>
                <input
                  type="checkbox"
                  checked={scopes.includes(scope)}
                  onChange={(event) =>
                    setScopes((old) =>
                      event.target.checked ? [...old, scope] : old.filter((item) => item !== scope),
                    )
                  }
                />
                {scope}
              </label>
            ))}
          </fieldset>
          <label className="field">
            Lifetime (hours){' '}
            <input
              type="number"
              required
              min={1}
              max={2160}
              value={ttlHours}
              onChange={(event) => setTtlHours(Number(event.target.value))}
            />
          </label>
          <Button type="submit" disabled={!project || !name.trim() || !scopes.length}>
            Create service account
          </Button>
        </form>
        {token && (
          <div className="panel">
            <p role="status">Copy the credential now. It cannot be recovered later.</p>
            <input aria-label="One-time service credential" value={token} readOnly />
            <Button type="button" onClick={() => setToken('')}>
              Hide credential
            </Button>
          </div>
        )}
        {accounts.map((account) => (
          <section key={account.id}>
            <p>
              {account.name} · {account.role} · {account.projects.join(', ')} ·{' '}
              {account.environments.join(', ')}
            </p>
            <p>
              {account.revoked ? 'Revoked' : account.expiresAt <= Date.now() ? 'Expired' : 'Active'}{' '}
              · Expires {new Date(account.expiresAt).toLocaleString()}
            </p>
            {!account.revoked && account.expiresAt > Date.now() && (
              <Button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      'Rotate this service credential? The previous token stops working.',
                    )
                  )
                    void change({
                      action: 'service-account-rotate',
                      accountId: account.id,
                      revision: account.revision,
                    });
                }}
              >
                Rotate token
              </Button>
            )}
            {!account.revoked && (
              <Button
                type="button"
                onClick={() => {
                  if (window.confirm('Revoke this service account?'))
                    void change({
                      action: 'service-account-revoke',
                      accountId: account.id,
                      revision: account.revision,
                    });
                }}
              >
                Revoke account
              </Button>
            )}
          </section>
        ))}
        {next && (
          <Button type="button" onClick={() => void run(() => load(next))}>
            Next service accounts
          </Button>
        )}
      </fieldset>
    </section>
  );
}
