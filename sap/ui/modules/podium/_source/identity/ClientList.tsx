import { useState } from 'react';
import { EmptyFeature } from '../components/FeatureOverview.js';
import { Button } from '@saplings/murphi-ui';
import type { RealmClient } from '@saplings/sdk/kingsman';

export function ClientList({
  clients,
  edit,
}: {
  clients: RealmClient[];
  edit: (client: RealmClient) => void;
}) {
  const [query, setQuery] = useState('');
  const filtered = clients.filter((client) =>
    [client.clientId, client.accessType, client.enabled === false ? 'disabled' : 'enabled']
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  if (!clients.length)
    return (
      <EmptyFeature title="No OIDC clients">
        Register a client when your application needs to sign users in.
      </EmptyFeature>
    );
  return (
    <>
      <label className="field">
        Search OIDC clients
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <p className="muted" role="status">
        {filtered.length} of {clients.length} clients
      </p>
      {!filtered.length && (
        <EmptyFeature title="No matching clients">
          Try a different client ID, type or status.
        </EmptyFeature>
      )}
      <ul className="rows feature-inventory">
        {filtered.map((client) => (
          <li key={client.clientId}>
            <div>
              <strong>{client.clientId}</strong>
              <p>
                {client.accessType} ·{' '}
                <span className="feature-tag">
                  {client.enabled === false ? 'disabled' : 'enabled'}
                </span>
              </p>
            </div>
            <Button type="button" variant="outlined" onClick={() => edit(client)}>
              Edit<span className="visually-hidden"> {client.clientId}</span>
            </Button>
          </li>
        ))}
      </ul>
    </>
  );
}
