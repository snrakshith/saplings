import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../../api.js';
type Row = Record<string, unknown>;
type Preview = {
  id: string;
  version: number;
  availability: string;
  activeSubscriptions: number;
  activeSchedules: number;
  mappingCount: number;
  entitlementMappings: number;
  providerMappings: number;
  providerReferenceStatus: 'local' | 'verified' | 'unverified';
  externalReferences: number | null;
  canArchive: boolean;
};
export function PlanLifecycle({
  rows,
  busy,
  request,
  onSaved,
}: {
  rows: Row[];
  busy: boolean;
  request: <T>(endpoint: string, body?: unknown) => Promise<T>;
  onSaved: () => void;
}) {
  const [selected, setSelected] = useState('');
  const [name, setName] = useState(''),
    [price, setPrice] = useState(''),
    [currency, setCurrency] = useState('USD'),
    [features, setFeatures] = useState('');
  const [preview, setPreview] = useState<Preview>(),
    [error, setError] = useState(''),
    [pending, setPending] = useState(false);
  const row = rows.find((r) => r.id === selected),
    version = Number(row?.version ?? 1);
  async function run(fn: () => Promise<void>) {
    setError('');
    setPending(true);
    try {
      await fn();
    } catch (e) {
      setError(message(e));
      setPreview(undefined);
    } finally {
      setPending(false);
    }
  }
  return (
    <section aria-label="Plan lifecycle">
      <h4>Version and archive plans</h4>
      <p>New terms receive a new plan ID. Existing subscriptions keep the prior plan terms.</p>
      <fieldset disabled={busy || pending}>
        <label className="field">
          Select plan revision
          <select
            value={selected}
            onChange={(e) => {
              const id = e.target.value,
                r = rows.find((x) => x.id === id);
              setSelected(id);
              setPreview(undefined);
              setName(String(r?.name ?? ''));
              setPrice(String(r?.priceMinor ?? ''));
              setCurrency(String(r?.currency ?? 'USD'));
              setFeatures(Array.isArray(r?.features) ? r.features.join(', ') : '');
            }}
          >
            <option value="">Select plan</option>
            {rows
              .filter((r) => typeof r.id === 'string')
              .map((r) => (
                <option key={String(r.id)} value={String(r.id)}>
                  {String(r.name ?? r.id)} · v{String(r.version ?? 1)} · {String(r.availability)}
                </option>
              ))}
          </select>
        </label>
        {row?.availability === 'active' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (
                window.confirm(
                  'Create a new plan version and retire the old version for new purchases?',
                )
              )
                void run(async () => {
                  await request('/operations/plans', {
                    action: 'version',
                    id: selected,
                    expectedVersion: version,
                    name,
                    priceMinor: Number(price),
                    currency,
                    features: features
                      .split(',')
                      .map((x) => x.trim())
                      .filter(Boolean),
                  });
                  onSaved();
                });
            }}
          >
            <label className="field">
              New plan name
              <input
                required
                maxLength={200}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="field">
              New price in minor units
              <input
                required
                min={0}
                type="number"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </label>
            <label className="field">
              Currency
              <input
                required
                pattern="[A-Z]{3}"
                maxLength={3}
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              />
            </label>
            <label className="field">
              Complete new feature list (comma separated)
              <input
                value={features}
                onChange={(e) => setFeatures(e.target.value)}
                maxLength={2000}
              />
            </label>
            <Button type="submit">Create plan version</Button>
          </form>
        )}
        {row && row.availability !== 'archived' && (
          <Button
            type="button"
            onClick={() =>
              void run(async () => {
                setPreview(
                  await request<Preview>('/operations/plans', {
                    action: 'archive-preflight',
                    id: selected,
                    expectedVersion: version,
                  }),
                );
              })
            }
          >
            Check archival dependencies
          </Button>
        )}
        {preview && preview.id === selected && preview.version === version && (
          <section>
            <p>
              Active subscriptions: {preview.activeSubscriptions} · active schedules:{' '}
              {preview.activeSchedules} · registered mappings: {preview.mappingCount}
            </p>
            <p>
              Entitlement mappings: {preview.entitlementMappings} · registered provider mappings:{' '}
              {preview.providerMappings}
            </p>
            <p>
              External reference check:{' '}
              {preview.providerReferenceStatus === 'local'
                ? 'SDK-owned plans (local authority)'
                : preview.providerReferenceStatus === 'verified'
                  ? String(preview.externalReferences) + ' references verified'
                  : 'Unverified — archival blocked'}
            </p>
            <p>
              {preview.canArchive
                ? 'Eligible for local soft archive'
                : 'Archive blocked; deactivate and clear dependencies first.'}
            </p>
            <Button
              type="button"
              disabled={!preview.canArchive}
              onClick={() => {
                if (window.confirm('Permanently archive this inactive plan revision?'))
                  void run(async () => {
                    await request('/operations/plans', {
                      action: 'archive',
                      id: selected,
                      expectedVersion: version,
                    });
                    setPreview(undefined);
                    onSaved();
                  });
              }}
            >
              Archive plan revision
            </Button>
          </section>
        )}
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
