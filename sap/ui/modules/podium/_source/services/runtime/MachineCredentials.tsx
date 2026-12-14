import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../../api.js';
type Account = {
  id: string;
  name: string;
  scopes: string[];
  revision: number;
  keyId: string;
  revoked: boolean;
};
type Key = {
  id: string;
  name: string;
  scopes: string[];
  expiresAt: string;
  revoked: boolean;
  serviceAccountId?: string;
};
type Inventory = { accounts: Account[]; keys: Key[]; scopes: string[]; truncated: boolean };
export function MachineCredentials({
  request,
}: {
  request: <T>(path: string, body?: unknown) => Promise<T>;
}) {
  const path = '/operations/machine-credentials';
  const [data, setData] = useState<Inventory>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [secret, setSecret] = useState(''),
    [name, setName] = useState(''),
    [scopes, setScopes] = useState<string[]>([]),
    [ttl, setTtl] = useState('30'),
    [selected, setSelected] = useState('');
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    setSecret('');
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function reload() {
    setData(await request<Inventory>(path));
  }
  const account = data?.accounts.find((a) => a.id === selected);
  return (
    <section className="panel" aria-label="Application machine credentials">
      <h2>Application machine credentials</h2>
      <p>
        Connected application only. Service accounts are machine principals, not human operators.
        Credentials are displayed once; store them securely.
      </p>
      <Button type="button" disabled={busy} onClick={() => void run(reload)}>
        Load machine credentials
      </Button>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          {data.truncated && (
            <p>
              Inventory truncated to 200 entries. Use the application inventory for additional
              records.
            </p>
          )}
          <h3>Service accounts</h3>
          {!data.accounts.length ? (
            <p>No service accounts.</p>
          ) : (
            <table>
              <caption>Machine identities</caption>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Scopes</th>
                  <th>Revision</th>
                </tr>
              </thead>
              <tbody>
                {data.accounts.map((a) => (
                  <tr key={a.id}>
                    <td>{a.name}</td>
                    <td>{a.scopes.join(', ')}</td>
                    <td>{a.revision}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <h3>API keys</h3>
          {!data.keys.length ? (
            <p>No API keys.</p>
          ) : (
            <table>
              <caption>Redacted application credentials</caption>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Expires</th>
                  <th>Scopes</th>
                  <th>State</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.keys.map((k) => (
                  <tr key={k.id}>
                    <td>{k.name}</td>
                    <td>{k.expiresAt}</td>
                    <td>{k.scopes.join(', ')}</td>
                    <td>
                      {k.revoked
                        ? 'Revoked'
                        : Date.parse(k.expiresAt) <= Date.now()
                          ? 'Expired'
                          : 'Active'}
                    </td>
                    <td>
                      <Button
                        type="button"
                        disabled={busy || k.revoked}
                        onClick={() => {
                          if (window.confirm('Revoke this application API key?'))
                            void run(async () => {
                              await request(path, { action: 'revoke', id: k.id });
                              await reload();
                            });
                        }}
                      >
                        Revoke key
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (account && !window.confirm('Rotate scopes and revoke the old key atomically?'))
                return;
              void run(async () => {
                const response = await request<{ secret: string }>(
                  path,
                  account
                    ? {
                        action: 'rotate',
                        id: account.id,
                        revision: account.revision,
                        scopes,
                        ttlDays: Number(ttl),
                      }
                    : { action: 'create', name, scopes, ttlDays: Number(ttl) },
                );
                setSecret(response.secret);
                try {
                  await reload();
                } catch (e) {
                  setError('Credential issued; inventory refresh failed: ' + message(e));
                }
              });
            }}
          >
            <fieldset disabled={busy}>
              <legend>Create or rotate service account</legend>
              <label>
                Service account
                <select
                  value={selected}
                  onChange={(e) => {
                    setSelected(e.target.value);
                    setScopes(data.accounts.find((a) => a.id === e.target.value)?.scopes ?? []);
                    setSecret('');
                  }}
                >
                  <option value="">Create new service account</option>
                  {data.accounts
                    .filter((a) => !a.revoked)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </select>
              </label>
              {!account && (
                <label>
                  Name
                  <input
                    required
                    maxLength={100}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
              )}
              {data.scopes.map((scope) => (
                <label key={scope}>
                  <input
                    type="checkbox"
                    checked={scopes.includes(scope)}
                    onChange={(e) =>
                      setScopes((old) =>
                        e.target.checked ? [...old, scope] : old.filter((s) => s !== scope),
                      )
                    }
                  />
                  {scope}
                </label>
              ))}
              <label>
                Expiry in days
                <input
                  type="number"
                  required
                  min={1}
                  max={90}
                  value={ttl}
                  onChange={(e) => setTtl(e.target.value)}
                />
              </label>
              <Button type="submit" disabled={!scopes.length}>
                {account ? 'Rotate service account key' : 'Create service account'}
              </Button>
            </fieldset>
          </form>
        </>
      )}
      {secret && (
        <div role="status">
          <p>Copy this one-time secret now. It cannot be retrieved again.</p>
          <input aria-label="One-time service account credential" readOnly value={secret} />
          <Button type="button" onClick={() => setSecret('')}>
            Dismiss secret
          </Button>
        </div>
      )}
    </section>
  );
}
