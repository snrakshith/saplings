import { useEffect, useState } from 'react';
import { message, type consoleApi } from '../../api.js';
import { FormError } from '../../forms/FormError.js';
type Client = {
  clientId: string;
  revision: number;
  managed: boolean;
  enabled: boolean;
  redirectUris: string[];
};
type Org = {
  id: string;
  name: string;
  revision: number;
  members: { userId: string; role: string }[];
};
type Status =
  | { configured: false }
  | {
      configured: true;
      result: { clients: Client[]; organizations: Org[]; organizationsEnabled: boolean };
    };
type Op = Record<string, unknown>;
export function KingsmanRuntimeAdmin({
  api,
  path,
}: {
  api: ReturnType<typeof consoleApi>;
  path: string;
}) {
  const [status, setStatus] = useState<Status | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [refresh, setRefresh] = useState(0);
  const [clientId, setClientId] = useState(''),
    [redirects, setRedirects] = useState(''),
    [orgId, setOrgId] = useState(''),
    [userId, setUserId] = useState('');
  const [pending, setPending] = useState<{ operationId: string; operation: Op } | null>(null);
  useEffect(() => {
    const c = new AbortController();
    setStatus(null);
    api<Status>(path, 'GET', undefined, undefined, undefined, c.signal)
      .then((v) => {
        if (!c.signal.aborted) setStatus(v);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(message(e));
      });
    return () => c.abort();
  }, [api, path, refresh]);
  async function submit(op: Op, receipt?: typeof pending) {
    const body = receipt ?? { operationId: crypto.randomUUID(), operation: op };
    setPending(body);
    setBusy(true);
    setError('');
    try {
      await api(path, 'POST', body);
      setPending(null);
      setRefresh((v) => v + 1);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const clients = status?.configured ? status.result.clients : [],
    orgs = status?.configured ? status.result.organizations : [];
  const selected = clients.find((c) => c.clientId === clientId),
    org = orgs.find((o) => o.id === orgId);
  const locked = busy || !!pending;
  return (
    <section className="panel">
      <h2>Kingsman runtime administration</h2>
      <p>
        Manage public PKCE clients and ordinary organization members. Bootstrap clients and
        privileged memberships remain host-managed.
      </p>
      <button type="button" disabled={busy} onClick={() => setRefresh((n) => n + 1)}>
        Refresh
      </button>
      <FormError error={error} />
      {pending && (
        <>
          <p>
            Operation not confirmed. Retry the same ID or refresh and discard the pending request
            before creating another.
          </p>
          <button disabled={busy} onClick={() => void submit(pending.operation, pending)}>
            Retry same operation
          </button>
          <button
            disabled={busy}
            onClick={() => {
              setPending(null);
              setRefresh((n) => n + 1);
            }}
          >
            Discard and refresh
          </button>
        </>
      )}
      {status && !status.configured && <p>No trusted administration target configured.</p>}
      {status?.configured && (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit({
                action: selected ? 'client-update' : 'client-create',
                clientId,
                revision: selected?.revision ?? 0,
                redirectUris: redirects
                  .split('\n')
                  .map((s) => s.trim())
                  .filter(Boolean),
              });
            }}
          >
            <label className="field">
              Existing clients
              <select
                disabled={locked}
                value={selected?.clientId ?? ''}
                onChange={(e) => {
                  const c = clients.find((c) => c.clientId === e.target.value);
                  setClientId(c?.clientId ?? '');
                  setRedirects(c?.redirectUris.join('\n') ?? '');
                }}
              >
                <option value="">New public client</option>
                {clients.map((c) => (
                  <option key={c.clientId} value={c.clientId}>
                    {c.clientId} ({c.managed ? (c.enabled ? 'managed' : 'revoked') : 'host-managed'}
                    )
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Client ID
              <input
                required
                maxLength={128}
                disabled={locked || !!selected}
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
              />
            </label>
            <label className="field">
              Exact redirect URIs
              <textarea
                required
                maxLength={20000}
                disabled={locked || (!!selected && (!selected.managed || !selected.enabled))}
                value={redirects}
                onChange={(e) => setRedirects(e.target.value)}
              />
            </label>
            <button
              type="submit"
              disabled={locked || (!!selected && (!selected.managed || !selected.enabled))}
            >
              {selected ? 'Update public client' : 'Create public client'}
            </button>
            {selected?.managed && selected.enabled && (
              <button
                type="button"
                disabled={locked}
                onClick={() => {
                  if (window.confirm('Revoke this client and invalidate its existing grants?'))
                    void submit({
                      action: 'client-revoke',
                      clientId: selected.clientId,
                      revision: selected.revision,
                    });
                }}
              >
                Revoke client
              </button>
            )}
          </form>
          {status.result.organizationsEnabled ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (org)
                  void submit({
                    action: 'member-add',
                    organizationId: org.id,
                    userId,
                    revision: org.revision,
                  });
              }}
            >
              <h3>Organization membership</h3>
              <label className="field">
                Organization
                <select disabled={locked} value={orgId} onChange={(e) => setOrgId(e.target.value)}>
                  <option value="">Select organization</option>
                  {orgs.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </label>
              {org && (
                <>
                  <label className="field">
                    Existing realm user ID
                    <input
                      required
                      maxLength={128}
                      disabled={locked}
                      value={userId}
                      onChange={(e) => setUserId(e.target.value)}
                    />
                  </label>
                  <button disabled={locked} type="submit">
                    Add ordinary member
                  </button>
                  <ul>
                    {org.members.map((m) => (
                      <li key={m.userId}>
                        {m.userId} · {m.role}{' '}
                        {m.role === 'org-member' && (
                          <button
                            type="button"
                            disabled={locked}
                            onClick={() => {
                              if (
                                window.confirm(
                                  'Remove membership and revoke existing user sessions?',
                                )
                              )
                                void submit({
                                  action: 'member-remove',
                                  organizationId: org.id,
                                  userId: m.userId,
                                  revision: org.revision,
                                });
                            }}
                          >
                            Remove
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </form>
          ) : (
            <p>Organizations are not enabled in this realm.</p>
          )}
        </>
      )}
    </section>
  );
}
