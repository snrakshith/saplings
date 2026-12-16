import { useState } from 'react';
import { EmptyFeature } from '../components/FeatureOverview.js';
import { Button } from '@saplings/murphi-ui';
import type { GatewayConfig } from '@saplings/sdk/harbor';
import type { RouteSelection } from './route-draft.js';

export function RouteList({
  config,
  edit,
}: {
  config: GatewayConfig;
  edit: (selection: RouteSelection) => void;
}) {
  const { services, upstreams } = config.spec;
  const [query, setQuery] = useState('');
  const routes = services.flatMap((service) => service.routes.map((route) => ({ service, route })));
  const filtered = routes.filter(({ service, route }) =>
    [service.name, route.name, ...route.paths, ...(route.methods ?? []), service.upstream]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  if (!routes.length)
    return (
      <EmptyFeature title="No routes saved">
        Add a path such as /api and the upstream that serves it.
      </EmptyFeature>
    );
  return (
    <>
      <label className="field">
        Search routes
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <p className="muted" role="status">
        {filtered.length} of {routes.length} routes
      </p>
      {!filtered.length && (
        <EmptyFeature title="No matching routes">
          Try a route name, path, method or service.
        </EmptyFeature>
      )}
      <ul className="rows feature-inventory">
        {filtered.map(({ service, route }) => (
          <li key={JSON.stringify([service.name, route.name])}>
            <div>
              <strong>{route.name}</strong>
              <p>
                {route.paths.join(', ')} · {route.methods?.join(', ') || 'Any method'} ·{' '}
                {route.pathMatch ?? 'exact'}
              </p>
              <p>
                {service.name} →{' '}
                {upstreams
                  .find((upstream) => upstream.name === service.upstream)
                  ?.targets.map(({ target }) => target)
                  .join(', ')}
              </p>
            </div>
            <Button type="button" variant="outlined" onClick={() => edit({ service, route })}>
              Edit<span className="visually-hidden"> {route.name}</span>
            </Button>
          </li>
        ))}
      </ul>
    </>
  );
}
