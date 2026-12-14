import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { domains, type DomainId } from '../../onboarding.js';
import { message, type consoleApi } from '../api.js';

type Binding = {
  binding: { adapter: string; adapterRevision: number; draftRevision: number } | null;
  options: { id: string; category: string }[];
  revision: number | null;
  current: boolean;
  health: string;
  mode: string | null;
  canBind: boolean;
};
export function OnboardingAdapterBinding({
  api,
  path,
}: {
  api: ReturnType<typeof consoleApi>;
  path: string;
}) {
  const [domain, setDomain] = useState<DomainId>('storage');
  const [state, setState] = useState<Binding>();
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endpoint = path + '/setup/bindings/' + domain;
  async function run(save = false) {
    setBusy(true);
    setError('');
    try {
      if (save && state?.revision && selected) {
        const detail = await api<{ active: number | null }>(
          path + '/adapters/' + encodeURIComponent(selected),
        );
        if (!detail.active) throw Error('Approve and activate the adapter before binding.');
        await api(endpoint, 'PUT', {
          adapter: selected,
          adapterRevision: detail.active,
          draftRevision: state.revision,
        });
      }
      setState(await api<Binding>(endpoint));
    } catch (cause) {
      setState(undefined);
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Domain adapter binding">
      <h3>Domain adapter binding</h3>
      <p>
        Bind a compatible managed adapter revision to a saved setup revision. This metadata does not
        install or activate a provider.
      </p>
      <label className="field">
        SDK area
        <select
          value={domain}
          disabled={busy}
          onChange={(event) => {
            setDomain(event.target.value as DomainId);
            setSelected('');
            setState(undefined);
          }}
        >
          {Object.entries(domains).map(([id, item]) => (
            <option key={id} value={id}>
              {item.title}
            </option>
          ))}
        </select>
      </label>
      <Button type="button" disabled={busy} onClick={() => void run()}>
        Load domain binding
      </Button>
      {state?.binding && (
        <p>
          {state.binding.adapter} revision {state.binding.adapterRevision} ·{' '}
          {state.current
            ? state.health + ' / ' + (state.mode ?? 'no observation')
            : 'Stale binding; rebind required'}
        </p>
      )}
      {state?.canBind && (
        <>
          <label className="field">
            Compatible adapter
            <select
              value={selected}
              disabled={busy}
              onChange={(event) => setSelected(event.target.value)}
            >
              <option value="">Select adapter</option>
              {state.options.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.id} ({item.category})
                </option>
              ))}
            </select>
          </label>
          <Button type="button" disabled={busy || !selected} onClick={() => void run(true)}>
            Bind active revision
          </Button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
