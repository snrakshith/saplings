import { FeatureOverview } from '../components/FeatureOverview.js';
import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { RealmClient, RealmConfig } from '@saplings/sdk/kingsman';
import { FormError } from '../forms/FormError.js';
import { useForm } from '../forms/useForm.js';
import { ClientForm } from './ClientForm.js';
import { ClientList } from './ClientList.js';
import { IssuerForm } from './IssuerForm.js';

export function Identity({
  config,
  save,
}: {
  config: RealmConfig;
  save: (config: RealmConfig) => Promise<void>;
}) {
  const [editing, setEditing] = useState<{ client?: RealmClient }>();
  const removal = useForm();
  return (
    <>
      <FeatureOverview
        title="Kingsman identity"
        scope="Shared native draft"
        description="Manage application sign-in, issuer settings and OIDC clients. Runtime status is shown separately."
        metrics={[
          { label: 'Registered clients', value: config.spec.clients.length },
          {
            label: 'Enabled clients',
            value: config.spec.clients.filter((client) => client.enabled !== false).length,
          },
          { label: 'Realm', value: config.metadata.name },
        ]}
      />
      <section className="panel feature-panel">
        <h2>Issuer configuration</h2>
        <p>
          Set the HTTPS issuer. Use Configuration for advanced roles, organizations and confidential
          client credentials.
        </p>
        <IssuerForm config={config} save={save} />
      </section>
      <section className="panel feature-panel">
        <div className="section-head top">
          <h2>OIDC clients</h2>
          <Button type="button" onClick={() => setEditing({})}>
            Add client
          </Button>
        </div>
        <ClientList clients={config.spec.clients} edit={(client) => setEditing({ client })} />
        {editing && (
          <ClientForm
            key={editing.client?.clientId ?? 'new'}
            client={editing.client}
            close={() => setEditing(undefined)}
            save={async (client) => {
              const clients = editing.client
                ? config.spec.clients.map((item) =>
                    item.clientId === client.clientId ? client : item,
                  )
                : [...config.spec.clients, client];
              await save({ ...config, spec: { ...config.spec, clients } });
              setEditing(undefined);
            }}
          />
        )}
        {editing?.client && (
          <form
            onSubmit={removal.submit(async () => {
              const clients = config.spec.clients.filter(
                (item) => item.clientId !== editing.client?.clientId,
              );
              await save({ ...config, spec: { ...config.spec, clients } });
              setEditing(undefined);
            })}
          >
            <FormError error={removal.error} />
            <Button type="submit" variant="text" disabled={removal.busy}>
              Remove client from draft
            </Button>
          </form>
        )}
      </section>
    </>
  );
}
