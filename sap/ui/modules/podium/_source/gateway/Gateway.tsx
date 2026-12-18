import { FeatureOverview } from '../components/FeatureOverview.js';
import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { GatewayConfig } from '@saplings/sdk/harbor';
import { RouteEditor } from './RouteEditor.js';
import { RouteList } from './RouteList.js';
import type { RouteSelection } from './route-draft.js';

export function Gateway({
  config,
  save,
}: {
  config: GatewayConfig;
  save: (config: GatewayConfig) => Promise<void>;
}) {
  const [editing, setEditing] = useState<RouteSelection | 'new'>();
  const [destination, setDestination] = useState('');
  const selected = editing === 'new' ? undefined : editing;
  return (
    <>
      <FeatureOverview
        title="Harbor routing"
        scope="Shared native draft"
        description="Manage incoming paths, HTTP services and upstream targets. Live traffic and applied policies are separate."
        metrics={[
          {
            label: 'Routes',
            value: config.spec.services.reduce(
              (total, service) => total + service.routes.length,
              0,
            ),
          },
          { label: 'Services', value: config.spec.services.length },
          { label: 'Upstreams', value: config.spec.upstreams.length },
        ]}
      />
      <section className="panel feature-panel">
        <div className="section-head top">
          <h2>Route inventory</h2>
          <Button
            type="button"
            onClick={() => {
              setDestination('');
              setEditing('new');
            }}
          >
            Add route
          </Button>
        </div>
        <p>
          Connect incoming paths to an HTTP service and upstream. Use Configuration to edit advanced
          routing, TLS, plugins, and consumers.
        </p>

        <RouteList config={config} edit={setEditing} />
        {editing && (
          <RouteEditor
            key={selected?.route.name ?? 'new'}
            config={config}
            selected={selected}
            destination={destination}
            setDestination={setDestination}
            save={save}
            close={() => setEditing(undefined)}
          />
        )}
      </section>
    </>
  );
}
